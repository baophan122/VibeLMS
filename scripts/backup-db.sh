#!/usr/bin/env bash
set -euo pipefail

DATA_DIR="${DATA_DIR:-/opt/vibelms/data}"
BACKUP_DIR="${BACKUP_DIR:-/opt/vibelms/backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP=$(date +%Y%m%d-%H%M%S)

mkdir -p "$BACKUP_DIR"

if [ -f "$DATA_DIR/vibelms.db" ]; then
  sqlite3 "$DATA_DIR/vibelms.db" ".backup '$BACKUP_DIR/vibelms-$STAMP.db'"
  gzip -f "$BACKUP_DIR/vibelms-$STAMP.db"
  echo "[backup] Created $BACKUP_DIR/vibelms-$STAMP.db.gz"
fi

# Clean up old backups to protect the 50 GB SSD
find "$BACKUP_DIR" -name "*.db.gz" -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -name "pre-migrate-*.db" -mtime +"$RETENTION_DAYS" -delete

# Prune expired login sessions via Prisma if the app container is running
if command -v docker >/dev/null 2>&1 && [ -f "/opt/vibelms/docker-compose.yml" ]; then
  docker compose -f /opt/vibelms/docker-compose.yml exec -T app \
    npx tsx /app/scripts/cleanup-sessions.ts || true
fi

# Optional off-VPS sync (uncomment once rclone remote is configured):
# rclone copy "$BACKUP_DIR" r2:vibelms-backups/db/ --fast-list
# rclone sync "$DATA_DIR/uploads" r2:vibelms-backups/uploads/ --exclude "tts/**" --fast-list
