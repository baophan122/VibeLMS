#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/vibelms}"
DATA_DIR="${DATA_DIR:-${APP_DIR}/data}"
BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/backups}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/docker-compose.yml}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP=$(date +%Y%m%d-%H%M%S)

mkdir -p "$BACKUP_DIR"

TMP_DB=""
cleanup_tmp() {
  if [ -n "${TMP_DB:-}" ] && [ -f "$TMP_DB" ]; then
    rm -f "$TMP_DB"
  fi
}
trap cleanup_tmp EXIT

APP_RUNNING=false
if command -v docker >/dev/null 2>&1 && [ -f "$COMPOSE_FILE" ]; then
  if docker compose -f "$COMPOSE_FILE" ps --status running --services 2>/dev/null | grep -qx "app"; then
    APP_RUNNING=true
  fi
fi

if [ -f "$DATA_DIR/vibelms.db" ]; then
  FINAL_DB="$BACKUP_DIR/vibelms-$STAMP.db"
  TMP_DB="$BACKUP_DIR/vibelms-$STAMP.db.tmp"
  rm -f "$TMP_DB"

  if [ "$APP_RUNNING" = "true" ]; then
    # Run sqlite3 inside the app container as `node` so WAL/SHM permissions always match the running DB process
    docker compose -f "$COMPOSE_FILE" exec -T -u node app \
      sqlite3 -cmd ".timeout 10000" /app/data/vibelms.db ".backup '/app/backups/vibelms-${STAMP}.db.tmp'"
  else
    sqlite3 -cmd ".timeout 10000" "$DATA_DIR/vibelms.db" ".backup '$TMP_DB'"
  fi

  if [ ! -s "$TMP_DB" ]; then
    echo "[backup] ERROR: Backup produced an empty file." >&2
    exit 1
  fi

  mv "$TMP_DB" "$FINAL_DB"
  TMP_DB=""
  gzip -f "$FINAL_DB"
  echo "[backup] Created ${FINAL_DB}.gz"
fi

# Clean up old backups and any stale temporary files to protect the 60 GB NVMe disk
find "$BACKUP_DIR" -name "*.db.gz" -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -name "pre-migrate-*.db" -mtime +"$RETENTION_DAYS" -delete
find "$BACKUP_DIR" -name "*.tmp" -mtime +1 -delete

# Prune expired login sessions and auth tokens via Prisma if the app container is running
if [ "$APP_RUNNING" = "true" ]; then
  docker compose -f "$COMPOSE_FILE" exec -T -u node app \
    ./node_modules/.bin/tsx /app/scripts/cleanup-sessions.ts || true
fi

# Optional off-VPS sync (uncomment once rclone remote is configured):
# IMPORTANT: Also back up "$DATA_DIR/.secret-key" securely (or set DRIVE_ENCRYPTION_KEY in .env)
# so stored Google Drive OAuth credentials remain decryptable after disaster recovery.
# rclone copy "$BACKUP_DIR" r2:vibelms-backups/db/ --fast-list
# rclone copy "$DATA_DIR/.secret-key" r2:vibelms-backups/secrets/
# rclone sync "$DATA_DIR/uploads" r2:vibelms-backups/uploads/ --exclude "tts/**" --exclude "previews/**" --fast-list
