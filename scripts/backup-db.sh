#!/usr/bin/env bash
set -euo pipefail

umask 077

# Serialize overlapping backup runs (e.g. slow disk + cron overlap)
exec 9>/tmp/vibelms-backup.lock
if ! flock -n 9; then
  echo "[backup] Another backup is already running." >&2
  exit 1
fi

APP_DIR="${APP_DIR:-/opt/vibelms}"
DATA_DIR="${DATA_DIR:-${APP_DIR}/data}"
BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/backups}"
COMPOSE_FILE="${COMPOSE_FILE:-${APP_DIR}/docker-compose.yml}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP=$(date +%Y%m%d-%H%M%S)

case "$RETENTION_DAYS" in
  ''|*[!0-9]*|0*)
    echo "[backup] Invalid RETENTION_DAYS='${RETENTION_DAYS}', defaulting to 14." >&2
    RETENTION_DAYS=14
    ;;
esac

if [ ! -f "$DATA_DIR/vibelms.db" ]; then
  echo "[backup] ERROR: Database file not found at $DATA_DIR/vibelms.db (refusing to prune backups)." >&2
  exit 1
fi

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

DEFAULT_BACKUP_DIR="${APP_DIR}/backups"
CANON_BACKUP_DIR=$(cd "$BACKUP_DIR" && pwd -P)
CANON_DEFAULT_BACKUP_DIR=$(cd "$DEFAULT_BACKUP_DIR" 2>/dev/null && pwd -P || echo "$DEFAULT_BACKUP_DIR")

FINAL_GZ="${BACKUP_DIR}/vibelms-${STAMP}.db.gz"

if [ "$APP_RUNNING" = "true" ] && [ "$CANON_BACKUP_DIR" = "$CANON_DEFAULT_BACKUP_DIR" ]; then
  # Run backup, integrity verification, atomic move, and gzip inside the app container as `node`
  # so WAL/SHM permissions and final backup file ownership always match the running DB process.
  TMP_DB="${BACKUP_DIR}/vibelms-${STAMP}.db.tmp"
  rm -f "$TMP_DB"
  docker compose -f "$COMPOSE_FILE" exec -T -u node app sh -eu -c '
    umask 077
    tmp="$1"
    final="$2"
    sqlite3 -cmd ".timeout 10000" /app/data/vibelms.db ".backup '\''$tmp'\''"
    if [ ! -s "$tmp" ]; then
      echo "[backup] ERROR: Backup produced an empty file." >&2
      rm -f "$tmp"
      exit 1
    fi
    qc=$(sqlite3 "$tmp" "PRAGMA quick_check;")
    if [ "$qc" != "ok" ]; then
      echo "[backup] ERROR: Backup integrity check failed: $qc" >&2
      rm -f "$tmp"
      exit 1
    fi
    mv "$tmp" "$final"
    gzip -f "$final"
  ' _ "/app/backups/vibelms-${STAMP}.db.tmp" "/app/backups/vibelms-${STAMP}.db"
  TMP_DB=""
elif [ "$APP_RUNNING" = "true" ]; then
  # Custom host BACKUP_DIR outside ./backups: take & verify snapshot as `node` inside container,
  # then stream gzipped output atomically into the custom host BACKUP_DIR.
  TMP_DB="${FINAL_GZ}.tmp"
  rm -f "$TMP_DB"
  docker compose -f "$COMPOSE_FILE" exec -T -u node app sh -eu -c '
    umask 077
    tmp="/tmp/vibelms-backup-$1.db.tmp"
    trap "rm -f \"$tmp\"" EXIT
    sqlite3 -cmd ".timeout 10000" /app/data/vibelms.db ".backup '\''$tmp'\''"
    if [ ! -s "$tmp" ]; then
      echo "[backup] ERROR: Backup produced an empty file." >&2
      exit 1
    fi
    qc=$(sqlite3 "$tmp" "PRAGMA quick_check;")
    if [ "$qc" != "ok" ]; then
      echo "[backup] ERROR: Backup integrity check failed: $qc" >&2
      exit 1
    fi
    gzip -c "$tmp"
  ' _ "$STAMP" > "$TMP_DB"
  if [ ! -s "$TMP_DB" ]; then
    echo "[backup] ERROR: Backup produced an empty archive." >&2
    exit 1
  fi
  mv "$TMP_DB" "$FINAL_GZ"
  TMP_DB=""
else
  FINAL_DB="${BACKUP_DIR}/vibelms-${STAMP}.db"
  TMP_DB="${FINAL_DB}.tmp"
  rm -f "$TMP_DB"
  sqlite3 -cmd ".timeout 10000" "$DATA_DIR/vibelms.db" ".backup '$TMP_DB'"
  if [ ! -s "$TMP_DB" ]; then
    echo "[backup] ERROR: Backup produced an empty file." >&2
    exit 1
  fi
  QC=$(sqlite3 "$TMP_DB" "PRAGMA quick_check;")
  if [ "$QC" != "ok" ]; then
    echo "[backup] ERROR: Backup integrity check failed: $QC" >&2
    exit 1
  fi
  mv "$TMP_DB" "$FINAL_DB"
  TMP_DB=""
  gzip -f "$FINAL_DB"
fi

echo "[backup] Created ${FINAL_GZ}"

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
