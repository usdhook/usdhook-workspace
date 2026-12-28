#!/usr/bin/env sh
# Safe VPS deployment gate:
# 1. Records currently running image ID for rollback
# 2. Runs verified SQLite online backup before touching containers
# 3. Pulls & starts the new image
# 4. Runs live post-start verification (/readyz, /robots.txt, /metrics auth gate)
# 5. Automatically rolls back to the previous image if any check fails
#
# Usage:
#   cd deploy/live
#   USDHOOK_IMAGE=ghcr.io/usdhook/usdhook-workspace:v0.x.y ./scripts/deploy-safe.sh

set -eu

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.tunnel.yml}"
APP_BASE_URL="${APP_BASE_URL:-}"
METRICS_TOKEN="${METRICS_TOKEN:-}"

# Load .env if present (for APP_DOMAIN / METRICS_TOKEN)
if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

if [ -z "$APP_BASE_URL" ] && [ -n "${APP_DOMAIN:-}" ]; then
  APP_BASE_URL="https://${APP_DOMAIN}"
fi

# 1. Capture previous image ID for rollback
CID="$(docker compose -f "$COMPOSE_FILE" ps -q usdhook || true)"
PREV_IMAGE_ID=""
if [ -n "$CID" ]; then
  PREV_IMAGE_ID="$(docker inspect --format='{{.Image}}' "$CID" 2>/dev/null || true)"
  echo "[INFO] Current running image ID: ${PREV_IMAGE_ID}"
fi

# 2. Pre-deploy SQLite backup (if backup script exists)
if [ -x ./scripts/backup-sqlite.sh ]; then
  echo "[INFO] Running pre-deploy SQLite backup..."
  ./scripts/backup-sqlite.sh
fi

# 3. Pull & deploy new image
echo "[INFO] Pulling and starting new usdhook container..."
docker compose -f "$COMPOSE_FILE" pull usdhook
docker compose -f "$COMPOSE_FILE" up -d usdhook

rollback() {
  reason="$1"
  echo "[ROLLBACK] Deployment gate failed: ${reason}" >&2
  if [ -n "$PREV_IMAGE_ID" ]; then
    echo "[ROLLBACK] Restoring previous image ${PREV_IMAGE_ID}..." >&2
    USDHOOK_IMAGE="$PREV_IMAGE_ID" docker compose -f "$COMPOSE_FILE" up -d usdhook
  fi
  if [ -n "${TG_BOT_TOKEN:-}" ] && [ -n "${TG_CHAT_ID:-}" ]; then
    curl -fsS -m 10 -X POST "https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage" \
      -d "chat_id=${TG_CHAT_ID}" \
      --data-urlencode "text=⚠️ USDHook deploy ROLLED BACK: ${reason}" >/dev/null || true
  fi
  exit 1
}

# 4. Wait for container healthcheck & run verification gate
NEW_CID="$(docker compose -f "$COMPOSE_FILE" ps -q usdhook)"
if [ -z "$NEW_CID" ]; then
  rollback "usdhook container failed to start"
fi

echo "[INFO] Waiting for /readyz inside container..."
ready=0
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  if docker exec "$NEW_CID" /usdhook healthcheck >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 2
done
[ "$ready" -eq 1 ] || rollback "container healthcheck did not pass within 24s"

if [ -n "$APP_BASE_URL" ]; then
  echo "[INFO] Verifying public endpoints at ${APP_BASE_URL}..."
  curl -fsS -m 10 "${APP_BASE_URL%/}/readyz" >/dev/null \
    || rollback "public /readyz failed"
  curl -fsS -m 10 "${APP_BASE_URL%/}/robots.txt" | grep -q "Disallow: /" \
    || rollback "/robots.txt anti-indexing check failed"

  if [ -n "${METRICS_TOKEN:-}" ]; then
    unauth_code="$(curl -s -o /dev/null -w '%{http_code}' -m 10 "${APP_BASE_URL%/}/metrics")"
    if [ "$unauth_code" = "200" ]; then
      rollback "/metrics is publicly accessible without token!"
    fi
    curl -fsS -m 10 -H "Authorization: Bearer ${METRICS_TOKEN}" "${APP_BASE_URL%/}/metrics" \
      | grep -q 'usdhook_' || rollback "authenticated /metrics missing usdhook_ metrics"
  fi
fi

echo "[OK] Safe deployment gate passed!"
