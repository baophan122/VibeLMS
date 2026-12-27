#!/bin/sh
set -eu

mkdir -p /app/data/uploads /app/data/piper /app/backups

# Take an online backup before applying migrations when an existing DB is present
if [ -f /app/data/vibelms.db ]; then
  STAMP=$(date +%Y%m%d-%H%M%S)
  echo "[VibeLMS] Backing up SQLite DB to /app/backups/pre-migrate-${STAMP}.db..."
  sqlite3 /app/data/vibelms.db ".backup '/app/backups/pre-migrate-${STAMP}.db'" || true
fi

echo "[VibeLMS] Running Prisma migrations..."
npx prisma migrate deploy

echo "[VibeLMS] Starting Next.js production server..."
exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
