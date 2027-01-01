#!/bin/sh
set -eu

# If started as root (e.g. upgrading an existing VPS with root-owned ./data or ./backups),
# ensure writable volume paths are owned by the non-root `node` user and drop privileges.
if [ "$(id -u)" = "0" ] && command -v gosu >/dev/null 2>&1; then
  mkdir -p /app/data/uploads /app/data/kokoro /app/backups /app/.next/cache
  find /app/data /app/backups /app/.next/cache \( ! -user node -o ! -group node \) -exec chown node:node {} +
  exec gosu node sh "$0" "$@"
fi

mkdir -p /app/data/uploads /app/data/kokoro /app/backups

# Take an atomic online backup before applying migrations when an existing DB is present.
# Fail fast if backup fails so migrations never proceed without a verified snapshot.
if [ -f /app/data/vibelms.db ]; then
  STAMP=$(date +%Y%m%d-%H%M%S)
  FINAL_BACKUP="/app/backups/pre-migrate-${STAMP}.db"
  TMP_BACKUP="${FINAL_BACKUP}.tmp"
  rm -f "$TMP_BACKUP"
  echo "[VibeLMS] Backing up SQLite DB to ${FINAL_BACKUP}..."
  if ! sqlite3 -cmd ".timeout 10000" /app/data/vibelms.db ".backup '${TMP_BACKUP}'"; then
    rm -f "$TMP_BACKUP"
    echo "[VibeLMS] ERROR: Pre-migrate SQLite backup failed. Aborting startup." >&2
    exit 1
  fi
  if [ ! -s "$TMP_BACKUP" ]; then
    rm -f "$TMP_BACKUP"
    echo "[VibeLMS] ERROR: Pre-migrate SQLite backup produced an empty file. Aborting startup." >&2
    exit 1
  fi
  mv "$TMP_BACKUP" "$FINAL_BACKUP"

  # Cap backup retention to the most recent pre-migrate snapshots to prevent disk exhaustion
  BACKUP_KEEP="${BACKUP_RETENTION_COUNT:-10}"
  (ls -1t /app/backups/pre-migrate-*.db 2>/dev/null || true) | tail -n "+$((BACKUP_KEEP + 1))" | while IFS= read -r old_backup; do
    [ -n "$old_backup" ] && rm -f "$old_backup"
  done
fi

echo "[VibeLMS] Running Prisma migrations..."
npx prisma migrate deploy

echo "[VibeLMS] Starting Next.js production server..."
exec node ./node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}"
