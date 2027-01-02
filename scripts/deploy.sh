#!/usr/bin/env bash
set -euo pipefail

main() {
  # Serialize concurrent deploys to avoid overlapping git pull / compose recreation races
  exec 9>/tmp/vibelms-deploy.lock
  if ! flock -n 9; then
    echo "[deploy] Another deploy is already running." >&2
    exit 1
  fi

  local app_dir="${APP_DIR:-/opt/vibelms}"
  cd "$app_dir"

  if [ -d .git ]; then
    echo "[deploy] Syncing compose/Caddyfile/scripts from git..."
    git pull --ff-only || echo "[deploy] Warning: skipped git pull (local changes or detached HEAD)."
  fi

  echo "[deploy] Pulling latest container images..."
  docker compose pull app gotenberg caddy

  echo "[deploy] Restarting VibeLMS stack..."
  docker compose up -d app gotenberg caddy

  echo "[deploy] Waiting for /api/health..."
  local i app_state
  for i in $(seq 1 45); do
    if docker compose exec -T app curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
      echo "[deploy] VibeLMS is healthy!"
      echo "[deploy] Validating and reloading Caddyfile..."
      docker compose exec -T caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
      docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile
      docker image prune -f --filter "until=168h" >/dev/null || true
      return 0
    fi
    app_state=$(docker inspect -f '{{.State.Status}}' vibelms-app 2>/dev/null || true)
    if [ "$app_state" = "exited" ] || [ "$app_state" = "dead" ]; then
      echo "[deploy] Container vibelms-app stopped unexpectedly (state: ${app_state})." >&2
      break
    fi
    sleep 2
  done

  echo "[deploy] Health check failed! Showing last 60 log lines:" >&2
  docker compose logs --tail=60 app >&2
  exit 1
}

main "$@"
