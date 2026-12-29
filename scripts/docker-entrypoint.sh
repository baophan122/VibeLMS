#!/bin/sh
set -eu

mkdir -p /app/data/uploads /app/data/kokoro /app/data/piper /app/backups

# Take an online backup before applying migrations when an existing DB is present
if [ -f /app/data/vibelms.db ]; then
  STAMP=$(date +%Y%m%d-%H%M%S)
  echo "[VibeLMS] Backing up SQLite DB to /app/backups/pre-migrate-${STAMP}.db..."
  sqlite3 /app/data/vibelms.db ".backup '/app/backups/pre-migrate-${STAMP}.db'" || true
  # Cap backup retention to the 10 most recent pre-migrate snapshots to prevent disk exhaustion
  BACKUP_KEEP="${BACKUP_RETENTION_COUNT:-10}"
  (ls -1t /app/backups/pre-migrate-*.db 2>/dev/null || true) | tail -n "+$((BACKUP_KEEP + 1))" | while IFS= read -r old_backup; do
    [ -n "$old_backup" ] && rm -f "$old_backup"
  done
fi

echo "[VibeLMS] Running Prisma migrations..."
npx prisma migrate deploy

echo "[VibeLMS] Starting Next.js production server..."
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
