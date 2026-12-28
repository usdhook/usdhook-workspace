#!/usr/bin/env sh
# Lightweight 5-minute SRE watchdog for USDHook (zero extra RAM overhead).
# Checks /healthz, /metrics (scanner lag, healthy RPC endpoints, webhook dead letters, reorgs),
# host disk usage, and optional SQLite WAL size, sending deduplicated Telegram alerts.
#
# Required env:
#   APP_BASE_URL       e.g. https://pay.yourdomain.com
#   METRICS_TOKEN      Bearer token for /metrics
# Optional env:
#   TG_BOT_TOKEN       Telegram bot token for alerts
#   TG_CHAT_ID         Telegram chat ID for alerts
#   STATE_DIR          State directory for alert cooldown & counter diffs (default: /tmp/usdhook-monitor)
#   COOLDOWN_SECONDS   Min seconds between repeated identical alerts (default: 1800)
#   DISK_THRESHOLD_PCT Disk alert threshold percentage (default: 85)
#   SQLITE_WAL_PATH    Optional path to usdhook.db-wal on host for WAL bloat check
#   WAL_MAX_BYTES      WAL alert threshold in bytes (default: 104857600 = 100 MiB)

set -eu

APP_BASE_URL="${APP_BASE_URL:?APP_BASE_URL is required}"
METRICS_TOKEN="${METRICS_TOKEN:?METRICS_TOKEN is required}"
STATE_DIR="${STATE_DIR:-/tmp/usdhook-monitor}"
COOLDOWN_SECONDS="${COOLDOWN_SECONDS:-1800}"
DISK_THRESHOLD_PCT="${DISK_THRESHOLD_PCT:-85}"
WAL_MAX_BYTES="${WAL_MAX_BYTES:-104857600}"

mkdir -p "$STATE_DIR"

send_alert() {
  key="$1"
  msg="$2"
  now="$(date +%s)"
  stamp_file="$STATE_DIR/alert_${key}.ts"
  if [ -f "$stamp_file" ]; then
    last="$(cat "$stamp_file" 2>/dev/null || echo 0)"
    if [ $((now - last)) -lt "$COOLDOWN_SECONDS" ]; then
      echo "[COOLDOWN] $msg"
      return 0
    fi
  fi
  echo "$now" > "$stamp_file"
  echo "[ALERT] $msg"
  if [ -n "${TG_BOT_TOKEN:-}" ] && [ -n "${TG_CHAT_ID:-}" ]; then
    curl -fsS -m 10 -X POST "https://api.telegram.org/bot${TG_BOT_TOKEN}/sendMessage" \
      -d "chat_id=${TG_CHAT_ID}" \
      --data-urlencode "text=🚨 USDHook Alert (${APP_BASE_URL})
${msg}" >/dev/null || true
  fi
}

# 1. Health check
if ! curl -fsS -m 8 "${APP_BASE_URL%/}/healthz" >/dev/null 2>&1; then
  send_alert "healthz_down" "/healthz is unreachable or unhealthy!"
  exit 1
fi

# 2. Fetch /metrics
metrics_file="$STATE_DIR/metrics.latest"
if ! curl -fsS -m 10 -H "Authorization: Bearer ${METRICS_TOKEN}" "${APP_BASE_URL%/}/metrics" > "$metrics_file"; then
  send_alert "metrics_unreachable" "Failed to scrape /metrics (check METRICS_TOKEN or service health)"
  exit 1
fi

# 3. Check per-chain lag & healthy RPC endpoints
awk '
/^usdhook_scanner_lag_blocks\{/ {
  chain = ""
  if (match($0, /chain="[^"]+"/)) chain = substr($0, RSTART+7, RLENGTH-8)
  lag = $NF + 0
  limit = (chain == "base") ? 250 : 50
  if (lag > limit) {
    printf "lag_%s|Scanner lag on %s is %d blocks (limit %d)\n", chain, chain, lag, limit
  }
}
/^usdhook_rpc_healthy_endpoints\{/ {
  chain = ""
  if (match($0, /chain="[^"]+"/)) chain = substr($0, RSTART+7, RLENGTH-8)
  healthy = $NF + 0
  if (healthy <= 0) {
    printf "rpc_zero_%s|All RPC endpoints on %s are circuit-broken (healthy=0)!\n", chain, chain
  }
}
' "$metrics_file" | while IFS='|' read -r key msg; do
  [ -n "$key" ] && send_alert "$key" "$msg"
done

# 4. Detect increases in webhook dead letters and reorgs
check_counter_increase() {
  metric_regex="$1"
  state_key="$2"
  label="$3"
  cur="$(awk -v re="$metric_regex" '$0 ~ re { sum += $NF } END { printf "%.0f", sum + 0 }' "$metrics_file")"
  prev_file="$STATE_DIR/counter_${state_key}"
  prev="$(cat "$prev_file" 2>/dev/null || echo "$cur")"
  echo "$cur" > "$prev_file"
  if [ "$cur" -gt "$prev" ]; then
    diff=$((cur - prev))
    send_alert "$state_key" "${label} increased by ${diff} (total=${cur})"
  fi
}

check_counter_increase '^usdhook_webhook_dead_letter_total ' "webhook_dlq" "Webhook dead-letter failures"
check_counter_increase '^usdhook_settlement_events_total\{.*result="reorg".*\}' "chain_reorg" "Chain reorg events"

# 5. Host disk usage check
disk_pct="$(df -P / | awk 'NR==2 { gsub(/%/, "", $5); print $5 }')"
if [ "${disk_pct:-0}" -ge "$DISK_THRESHOLD_PCT" ]; then
  send_alert "disk_full" "Host root disk usage is at ${disk_pct}% (threshold ${DISK_THRESHOLD_PCT}%)"
fi

# 6. Optional SQLite WAL bloat check
if [ -n "${SQLITE_WAL_PATH:-}" ] && [ -f "$SQLITE_WAL_PATH" ]; then
  wal_bytes="$(wc -c < "$SQLITE_WAL_PATH" | tr -d ' ')"
  if [ "${wal_bytes:-0}" -gt "$WAL_MAX_BYTES" ]; then
    send_alert "sqlite_wal_bloat" "SQLite WAL file ${SQLITE_WAL_PATH} grew to ${wal_bytes} bytes"
  fi
fi

echo "[OK] USDHook monitor check passed at $(date -u +%FT%TZ)"
