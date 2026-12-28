#!/usr/bin/env sh
# Online SQLite WAL backup + integrity_check verification + optional rclone offsite sync (e.g. Cloudflare R2).
#
# Optional env:
#   DOCKER_VOLUME     Docker volume name (default: usdhook-live_live_data)
#   BACKUP_DIR        Host backup directory (default: /var/backups/usdhook-live)
#   RETENTION_DAYS    Local backup retention days (default: 14)
#   RCLONE_REMOTE     Optional rclone target, e.g. r2:usdhook-backups/live
#   TG_BOT_TOKEN      Optional Telegram bot token for failure alerts
#   TG_CHAT_ID        Optional Telegram chat ID for failure alerts

set -eu

DOCKER_VOLUME="${DOCKER_VOLUME:-usdhook-live_live_data}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/usdhook-live}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
BACKUP_FILE="usdhook-${STAMP}.db"

notify_fail() {
  msg="$1"
  echo "[ERROR] $msg" >&2
  if [ -n "${TG_BOT_TOKEN:-}" ] && [ -n "${TG_CHAT_ID:-}" ]; then
    curl -fsS -m 10 -X POST "https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage" \
      -d "chat_id=${TG_CHAT_ID}" \
      --data-urlencode "text=🚨 USDHook Backup FAILED: ${msg}" >/dev/null || true
  fi
  exit 1
}

mkdir -p "$BACKUP_DIR"
chown 65532:65532 "$BACKUP_DIR" 2>/dev/null || true

# 1. Consistent online SQLite backup (must mount /data read-write with UID 65532 for WAL -shm coordination)
docker run --rm --user 65532:65532 \
  -v "${DOCKER_VOLUME}:/data" \
  -v "${BACKUP_DIR}:/backup" \
  keinos/sqlite3:3.49.1 \
  sqlite3 /data/usdhook.db ".backup '/backup/${BACKUP_FILE}'" \
  || notify_fail "sqlite3 .backup failed for volume ${DOCKER_VOLUME}"

# 2. Verify backup integrity immediately
integrity="$(docker run --rm --user 65532:65532 \
  -v "${BACKUP_DIR}:/backup:ro" \
  keinos/sqlite3:3.49.1 \
  sqlite3 "/backup/${BACKUP_FILE}" "PRAGMA integrity_check;" 2>&1 || true)"

if [ "$integrity" != "ok" ]; then
  rm -f "${BACKUP_DIR}/${BACKUP_FILE}"
  notify_fail "integrity_check failed (${integrity})"
fi

chmod 600 "${BACKUP_DIR}/${BACKUP_FILE}" 2>/dev/null || true

# 3. Optional offsite upload via rclone (e.g., Cloudflare R2 / S3)
if [ -n "${RCLONE_REMOTE:-}" ]; then
  if ! command -v rclone >/dev/null 2>&1; then
    notify_fail "RCLONE_REMOTE is set but rclone is not installed"
  fi
  rclone copy "${BACKUP_DIR}/${BACKUP_FILE}" "${RCLONE_REMOTE}" \
    || notify_fail "rclone upload to ${RCLONE_REMOTE} failed"
fi

# 4. Prune old local backups
find "$BACKUP_DIR" -name 'usdhook-*.db' -mtime +"$RETENTION_DAYS" -delete

echo "[OK] Verified SQLite backup created: ${BACKUP_DIR}/${BACKUP_FILE}"
