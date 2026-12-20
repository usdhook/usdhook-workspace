#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "${SCRIPT_DIR}"

COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.tunnel.yml}"
if [ ! -f "${COMPOSE_FILE}" ]; then
  COMPOSE_FILE="docker-compose.yml"
fi

echo "[$(date -Is)] Resetting USDHook Live Demo (${COMPOSE_FILE})..."
docker compose -f "${COMPOSE_FILE}" pull -q || true
docker compose -f "${COMPOSE_FILE}" rm -sf usdhook faucet anvil anvil-init
# Remove only USDHook demo_data volumes (e.g. usdhook-demo_demo_data or demo_demo_data)
for vol in $(docker volume ls -q --filter "name=^usdhook-demo_demo_data$" --filter "name=^demo_demo_data$"); do
  docker volume rm -f "${vol}" || true
done

docker compose -f "${COMPOSE_FILE}" up -d anvil
docker compose -f "${COMPOSE_FILE}" up --exit-code-from anvil-init anvil-init
docker compose -f "${COMPOSE_FILE}" up -d faucet usdhook

echo "[$(date -Is)] Live Demo reset complete."
