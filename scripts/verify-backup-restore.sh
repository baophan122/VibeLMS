#!/usr/bin/env bash
set -euo pipefail

umask 077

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

BACKUP_DIR="${BACKUP_DIR:-${APP_DIR}/backups}"
RCLONE_REMOTE="${RCLONE_REMOTE:-}"
BACKUP_ENCRYPT_PASSPHRASE_FILE="${BACKUP_ENCRYPT_PASSPHRASE_FILE:-}"

FROM_REMOTE=false
EXPLICIT_FILE=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --from-remote)
      FROM_REMOTE=true
      shift
      ;;
    -h|--help)
      cat <<'EOF'
Usage: verify-backup-restore.sh [--from-remote | /path/to/vibelms-*.db.gz[.gpg]]

Restores a VibeLMS SQLite backup into an isolated temporary directory and runs
PRAGMA integrity_check plus schema sanity verification.
EOF
      exit 0
      ;;
    --)
      shift
      if [ "$#" -gt 0 ]; then
        EXPLICIT_FILE="$1"
        shift
      fi
      ;;
    -*)
      echo "[verify-restore] ERROR: Unknown option: $1" >&2
      exit 1
      ;;
    *)
      if [ -n "$EXPLICIT_FILE" ]; then
        echo "[verify-restore] ERROR: Unexpected extra argument: $1" >&2
        exit 1
      fi
      EXPLICIT_FILE="$1"
      shift
      ;;
  esac
done

if [ "$FROM_REMOTE" = "true" ] && [ -n "$EXPLICIT_FILE" ]; then
  echo "[verify-restore] ERROR: --from-remote cannot be combined with an explicit backup path." >&2
  exit 1
fi

if ! command -v sqlite3 >/dev/null 2>&1; then
  echo "[verify-restore] ERROR: sqlite3 is not installed or not in PATH." >&2
  exit 1
fi

if ! command -v gzip >/dev/null 2>&1; then
  echo "[verify-restore] ERROR: gzip is not installed or not in PATH." >&2
  exit 1
fi

WORK_DIR=$(mktemp -d)
chmod 700 "$WORK_DIR"
cleanup() {
  if [ -n "${WORK_DIR:-}" ] && [ -d "$WORK_DIR" ]; then
    rm -rf "$WORK_DIR"
  fi
}
trap cleanup EXIT INT TERM

SOURCE_FILE=""

if [ "$FROM_REMOTE" = "true" ]; then
  if [ -z "$RCLONE_REMOTE" ]; then
    echo "[verify-restore] ERROR: --from-remote requires RCLONE_REMOTE to be set." >&2
    exit 1
  fi
  if ! command -v rclone >/dev/null 2>&1; then
    echo "[verify-restore] ERROR: rclone is not installed or not in PATH." >&2
    exit 1
  fi
  REMOTE_BASE="${RCLONE_REMOTE%/}"
  LATEST_REMOTE=$(rclone lsf "${REMOTE_BASE}/db/" --files-only | grep -E '^vibelms-.*\.db\.gz(\.gpg)?$' | LC_ALL=C sort | tail -n 1 || true)
  if [ -z "$LATEST_REMOTE" ]; then
    echo "[verify-restore] ERROR: No vibelms-*.db.gz[.gpg] snapshot found in ${REMOTE_BASE}/db/." >&2
    exit 1
  fi
  SOURCE_FILE="${WORK_DIR}/${LATEST_REMOTE}"
  rclone copyto "${REMOTE_BASE}/db/${LATEST_REMOTE}" "$SOURCE_FILE"
elif [ -n "$EXPLICIT_FILE" ]; then
  if [ ! -f "$EXPLICIT_FILE" ] || [ ! -s "$EXPLICIT_FILE" ]; then
    echo "[verify-restore] ERROR: Backup file not found or empty: $EXPLICIT_FILE" >&2
    exit 1
  fi
  SOURCE_FILE="$EXPLICIT_FILE"
else
  SOURCE_FILE=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'vibelms-*.db.gz' 2>/dev/null | LC_ALL=C sort | tail -n 1 || true)
  if [ -z "$SOURCE_FILE" ]; then
    SOURCE_FILE=$(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'vibelms-*.db.gz.gpg' 2>/dev/null | LC_ALL=C sort | tail -n 1 || true)
  fi
  if [ -z "$SOURCE_FILE" ] || [ ! -s "$SOURCE_FILE" ]; then
    echo "[verify-restore] ERROR: No vibelms-*.db.gz backup found in $BACKUP_DIR." >&2
    exit 1
  fi
fi

GZ_FILE="$SOURCE_FILE"
case "$SOURCE_FILE" in
  *.gpg)
    if [ -z "$BACKUP_ENCRYPT_PASSPHRASE_FILE" ] || [ ! -f "$BACKUP_ENCRYPT_PASSPHRASE_FILE" ] || [ ! -s "$BACKUP_ENCRYPT_PASSPHRASE_FILE" ]; then
      echo "[verify-restore] ERROR: Encrypted backup requires non-empty BACKUP_ENCRYPT_PASSPHRASE_FILE." >&2
      exit 1
    fi
    if ! command -v gpg >/dev/null 2>&1; then
      echo "[verify-restore] ERROR: gpg is required to decrypt $SOURCE_FILE." >&2
      exit 1
    fi
    GZ_FILE="${WORK_DIR}/restored.db.gz"
    gpg --batch --yes --pinentry-mode loopback --decrypt \
      --passphrase-file "$BACKUP_ENCRYPT_PASSPHRASE_FILE" \
      -o "$GZ_FILE" \
      "$SOURCE_FILE"
    ;;
esac

RESTORE_DB="${WORK_DIR}/restored.db"
gzip -dc "$GZ_FILE" > "$RESTORE_DB"
if [ ! -s "$RESTORE_DB" ]; then
  echo "[verify-restore] ERROR: Decompressed SQLite file is empty." >&2
  exit 1
fi

INTEGRITY=$(sqlite3 "$RESTORE_DB" "PRAGMA integrity_check;" | tr -d '\r')
if [ "$INTEGRITY" != "ok" ]; then
  echo "[verify-restore] ERROR: PRAGMA integrity_check failed: ${INTEGRITY}" >&2
  exit 1
fi

USER_TABLE=$(sqlite3 "$RESTORE_DB" "SELECT name FROM sqlite_master WHERE type='table' AND name='User';" | tr -d '\r')
if [ "$USER_TABLE" != "User" ]; then
  echo "[verify-restore] ERROR: Expected 'User' table missing from restored database." >&2
  exit 1
fi

echo "[verify-restore] OK: $(basename "$SOURCE_FILE") passed PRAGMA integrity_check and schema verification."
