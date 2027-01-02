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

load_backup_env() {
  local env_file="${APP_DIR}/.env"
  [ -f "$env_file" ] || return 0
  local line key val
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    case "$line" in
      ''|'#'*) continue ;;
      export[[:space:]]*)
        line="${line#export}"
        line="${line#"${line%%[![:space:]]*}"}"
        ;;
    esac
    case "$line" in
      *=*) ;;
      *) continue ;;
    esac
    key="${line%%=*}"
    key="${key%"${key##*[![:space:]]}"}"
    val="${line#*=}"
    val="${val#"${val%%[![:space:]]*}"}"
    val="${val%"${val##*[![:space:]]}"}"

    case "$key" in
      BACKUP_OFFHOST_ENABLED|RCLONE_REMOTE|BACKUP_ENCRYPT_PASSPHRASE_FILE|BACKUP_DIR|DATA_DIR|DB_PATH|DRIVE_ENCRYPTION_KEY|RETENTION_DAYS)
        ;;
      *)
        continue
        ;;
    esac

    case "$val" in
      \"*\")
        if [ "${#val}" -ge 2 ]; then
          val="${val#\"}"
          val="${val%\"}"
        fi
        ;;
      \'*\')
        if [ "${#val}" -ge 2 ]; then
          val="${val#\'}"
          val="${val%\'}"
        fi
        ;;
      *)
        val="${val%%[[:space:]]#*}"
        val="${val%"${val##*[![:space:]]}"}"
        ;;
    esac

    if [ -z "${!key+x}" ]; then
      printf -v "$key" '%s' "$val"
      export "$key"
    fi
  done < "$env_file"
}

load_backup_env

DATA_DIR="${DATA_DIR:-${APP_DIR}/data}"
DB_PATH="${DB_PATH:-${DATA_DIR}/vibelms.db}"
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

if [ ! -f "$DB_PATH" ]; then
  echo "[backup] ERROR: Database file not found at $DB_PATH (refusing to prune backups)." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

TMP_DB=""
OFFHOST_TMP_DIR=""
cleanup_tmp() {
  if [ -n "${TMP_DB:-}" ] && [ -f "$TMP_DB" ]; then
    rm -f "$TMP_DB"
  fi
  if [ -n "${OFFHOST_TMP_DIR:-}" ] && [ -d "$OFFHOST_TMP_DIR" ]; then
    rm -rf "$OFFHOST_TMP_DIR"
  fi
}
trap cleanup_tmp EXIT INT TERM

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
  sqlite3 -cmd ".timeout 10000" "$DB_PATH" ".backup '$TMP_DB'"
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

# Optional off-host encrypted sync via rclone (configure in .env or cron environment)
BACKUP_OFFHOST_ENABLED="${BACKUP_OFFHOST_ENABLED:-false}"
case "$BACKUP_OFFHOST_ENABLED" in
  true|TRUE|1|yes|YES)
    if [ -z "${RCLONE_REMOTE:-}" ]; then
      echo "[backup] ERROR: BACKUP_OFFHOST_ENABLED=true requires RCLONE_REMOTE to be set." >&2
      exit 1
    fi
    if ! command -v rclone >/dev/null 2>&1; then
      echo "[backup] ERROR: rclone is not installed or not in PATH." >&2
      exit 1
    fi

    REMOTE_BASE="${RCLONE_REMOTE%/}"
    PASSPHRASE_FILE="${BACKUP_ENCRYPT_PASSPHRASE_FILE:-}"

    if [ -n "$PASSPHRASE_FILE" ]; then
      if [ ! -f "$PASSPHRASE_FILE" ] || [ ! -s "$PASSPHRASE_FILE" ]; then
        echo "[backup] ERROR: BACKUP_ENCRYPT_PASSPHRASE_FILE not found or empty: $PASSPHRASE_FILE" >&2
        exit 1
      fi
      if ! command -v gpg >/dev/null 2>&1; then
        echo "[backup] ERROR: gpg is required when BACKUP_ENCRYPT_PASSPHRASE_FILE is set." >&2
        exit 1
      fi
      OFFHOST_TMP_DIR=$(mktemp -d)
      chmod 700 "$OFFHOST_TMP_DIR"
      mkdir -p "$OFFHOST_TMP_DIR/db" "$OFFHOST_TMP_DIR/secrets"

      for gz_file in "$BACKUP_DIR"/*.db.gz; do
        [ -e "$gz_file" ] || continue
        gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 \
          --passphrase-file "$PASSPHRASE_FILE" \
          -o "$OFFHOST_TMP_DIR/db/$(basename "$gz_file").gpg" \
          "$gz_file"
      done

      rclone copy "$OFFHOST_TMP_DIR/db" "${REMOTE_BASE}/db/" --include "*.gpg" --fast-list

      if [ -f "$DATA_DIR/.secret-key" ]; then
        gpg --batch --yes --pinentry-mode loopback --symmetric --cipher-algo AES256 \
          --passphrase-file "$PASSPHRASE_FILE" \
          -o "$OFFHOST_TMP_DIR/secrets/.secret-key.gpg" \
          "$DATA_DIR/.secret-key"
        rclone copy "$OFFHOST_TMP_DIR/secrets" "${REMOTE_BASE}/secrets/" --include ".secret-key.gpg"
      elif [ -n "${DRIVE_ENCRYPTION_KEY:-}" ]; then
        echo "[backup] Skipping $DATA_DIR/.secret-key (missing; DRIVE_ENCRYPTION_KEY is externalized)."
      else
        echo "[backup] Note: $DATA_DIR/.secret-key not present; skipping secrets sync."
      fi
    else
      rclone copy "$BACKUP_DIR" "${REMOTE_BASE}/db/" --include "*.db.gz" --fast-list

      if [ -f "$DATA_DIR/.secret-key" ]; then
        rclone copy "$DATA_DIR/.secret-key" "${REMOTE_BASE}/secrets/"
      elif [ -n "${DRIVE_ENCRYPTION_KEY:-}" ]; then
        echo "[backup] Skipping $DATA_DIR/.secret-key (missing; DRIVE_ENCRYPTION_KEY is externalized)."
      else
        echo "[backup] Note: $DATA_DIR/.secret-key not present; skipping secrets sync."
      fi
    fi

    if [ -d "$DATA_DIR/uploads" ]; then
      rclone sync "$DATA_DIR/uploads" "${REMOTE_BASE}/uploads/" \
        --exclude "tts/**" \
        --exclude "previews/**" \
        --exclude ".tmp/**" \
        --exclude ".drive-sessions/**" \
        --fast-list
    fi

    echo "[backup] Off-host sync completed to ${REMOTE_BASE}"
    ;;
esac
