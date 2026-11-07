#!/usr/bin/env bash
# Fresh, test-owned Compose project. Requires npm ci, Chromium and Docker.
set -eu
script_dir="$(cd "$(dirname "$0")" && pwd)"
project="iwrite347-$(openssl rand -hex 8)"
compose_file="$script_dir/editorial-baseline-compose.yml"
export IWRITE_DEMO_AUTOR_A_PASSWORD IWRITE_DEMO_AUTOR_B_PASSWORD
IWRITE_DEMO_AUTOR_A_PASSWORD="$(openssl rand -hex 24)"
IWRITE_DEMO_AUTOR_B_PASSWORD="$(openssl rand -hex 24)"
cleanup() {
  docker compose -p "$project" -f "$compose_file" down -v --remove-orphans
  remaining_containers="$(docker ps -aq --filter "label=com.docker.compose.project=$project")"
  remaining_volumes="$(docker volume ls -q --filter "label=com.docker.compose.project=$project")"
  remaining_networks="$(docker network ls -q --filter "label=com.docker.compose.project=$project")"
  if [ -n "$remaining_containers$remaining_volumes$remaining_networks" ]; then
    echo 'Scoped cleanup incomplete' >&2
    return 1
  fi
  docker image rm "$project-backend:latest" "$project-frontend:latest" >/dev/null 2>&1 || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
docker compose -p "$project" -f "$compose_file" up -d --build --wait
for _ in $(seq 1 90); do
  if curl --silent --fail http://127.0.0.1:31848/api/ping >/dev/null; then break; fi
  sleep 2
done
curl --silent --fail http://127.0.0.1:31848/api/ping >/dev/null
cd "$script_dir/.."
node scripts/editorial-baseline-integrated.cjs
