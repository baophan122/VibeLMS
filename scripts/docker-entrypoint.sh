#!/bin/sh
set -eu

BACKUP_DIR="${BACKUP_DIR:-/app/backups}"
DB_RAW="${DATABASE_URL:-file:/app/data/vibelms.db}"
case "$DB_RAW" in
  file:*)
    DB_PATH="${DB_RAW#file:}"
    DB_PATH="${DB_PATH%%\?*}"
    ;;
  *)
    DB_PATH="/app/data/vibelms.db"
    ;;
esac
[ -n "$DB_PATH" ] || DB_PATH="/app/data/vibelms.db"
DB_DIR=$(dirname "$DB_PATH")

# If started as root (e.g. upgrading an existing VPS with root-owned ./data or ./backups),
# ensure writable volume paths are owned by the non-root `node` user and drop privileges.
# Fail closed if `gosu` is unavailable so Next.js never runs as root.
if [ "$(id -u)" = "0" ]; then
  if ! command -v gosu >/dev/null 2>&1; then
    echo "[VibeLMS] ERROR: Refusing to run as root because gosu is not installed." >&2
    exit 1
  fi
  mkdir -p /app/data/uploads /app/data/kokoro "$DB_DIR" "$BACKUP_DIR" /app/.next/cache
  find /app/data "$DB_DIR" "$BACKUP_DIR" /app/.next/cache \( ! -user node -o ! -group node \) -exec chown -h node:node {} +
  exec gosu node sh "$0" "$@"
fi

mkdir -p /app/data/uploads /app/data/kokoro "$DB_DIR" "$BACKUP_DIR"

# Sweep orphaned temp files left in container /tmp across restarts
rm -rf /tmp/vibelms-asr-downloads /tmp/vibelms-pdf-opt /tmp/vibelms-shadow-* /tmp/vibelms-asr-*.wav 2>/dev/null || true

# Take an atomic online backup before applying migrations when an existing DB is present.
# Fail fast if backup fails so migrations never proceed without a verified snapshot.
if [ -f "$DB_PATH" ]; then
  STAMP=$(date +%Y%m%d-%H%M%S)
  FINAL_BACKUP="${BACKUP_DIR}/pre-migrate-${STAMP}.db"
  TMP_BACKUP="${FINAL_BACKUP}.tmp"
  rm -f "$TMP_BACKUP"
  echo "[VibeLMS] Backing up SQLite DB to ${FINAL_BACKUP}..."
  if ! (umask 077 && sqlite3 -cmd ".timeout 10000" "$DB_PATH" ".backup '${TMP_BACKUP}'"); then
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
  case "$BACKUP_KEEP" in
    ''|*[!0-9]*|0*) BACKUP_KEEP=10 ;;
  esac
  (ls -1t "${BACKUP_DIR}"/pre-migrate-*.db 2>/dev/null || true) | tail -n "+$((BACKUP_KEEP + 1))" | while IFS= read -r old_backup; do
    [ -n "$old_backup" ] && rm -f "$old_backup"
  done
fi

echo "[VibeLMS] Running Prisma migrations..."
./node_modules/.bin/prisma migrate deploy

echo "[VibeLMS] Starting Next.js production server..."
exec node ./node_modules/next/dist/bin/next start -H 0.0.0.0 -p "${PORT:-3000}" --keepAliveTimeout 15000
