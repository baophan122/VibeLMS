#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/vibelms}"
cd "$APP_DIR"

if [ -d .git ]; then
  echo "[deploy] Syncing compose/Caddyfile/scripts from git..."
  git pull --ff-only || echo "[deploy] Warning: skipped git pull (local changes or detached HEAD)."
fi

echo "[deploy] Pulling latest container images..."
docker compose pull app gotenberg caddy

echo "[deploy] Restarting VibeLMS stack..."
docker compose up -d app gotenberg caddy

echo "[deploy] Waiting for /api/health..."
for i in $(seq 1 20); do
  if docker compose exec -T app curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1; then
    echo "[deploy] VibeLMS is healthy!"
    docker image prune -f >/dev/null || true
    exit 0
  fi
  sleep 2
done

echo "[deploy] Health check failed! Showing last 60 log lines:" >&2
docker compose logs --tail=60 app >&2
exit 1
