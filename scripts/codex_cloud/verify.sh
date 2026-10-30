#!/usr/bin/env bash
# Isolated Codex Cloud IWrite verification; never reuses developer databases or volumes.
set -Eeuo pipefail
cd "$(git rev-parse --show-toplevel)"
mode="${1:-preflight}"
case "$mode" in preflight|frontend|backend|full) ;; *)
  echo "Usage: bash scripts/codex_cloud/verify.sh [preflight|frontend|backend|full]" >&2; exit 64;;
esac
echo "[iwrite-cloud] mode=$mode HEAD=$(git rev-parse --short HEAD)"
# Reuse the JDK/proxy prepared by the published cloud environment when present.
maven_settings=".mvn/local-settings.xml"
if [ -f /workspace/iwrite-cloud/java-env.sh ]; then
  # shellcheck source=/dev/null
  source /workspace/iwrite-cloud/java-env.sh
  export PATH="${JAVA_HOME}/bin:$PATH"
fi
if [ -f /workspace/iwrite-cloud/settings.xml ]; then
  maven_settings="/workspace/iwrite-cloud/settings.xml"
fi
# The Codex managed Docker socket may be blocked by proxy/context variables.
# Do not use privileged escalation: use only the authorized local daemon.
if [ -S /var/run/docker.sock ]; then
  docker() {
    env -u DOCKER_HOST -u DOCKER_CONTEXT -u DOCKER_TLS -u DOCKER_TLS_VERIFY -u DOCKER_CERT_PATH \
      docker --host=unix:///var/run/docker.sock "$@"
  }
fi

python3 scripts/codex_autopilot_preflight.py
if [ "$mode" = preflight ]; then
  echo "[iwrite-cloud] PREFLIGHT_ONLY; Docker and PostgreSQL tests NOT_RUN"
  exit 0
fi
if [ "$mode" = frontend ] || [ "$mode" = full ]; then
  echo "[iwrite-cloud] frontend test / lint / build"
  (cd web && npm test && npm run lint && npm run build)
fi
if [ "$mode" = frontend ]; then exit 0; fi

command -v docker >/dev/null || { echo "BLOCKED_ENV: Docker CLI unavailable; PostgreSQL tests NOT_RUN" >&2; exit 2; }
docker info >/dev/null 2>&1 || { echo "BLOCKED_ENV: Docker daemon unavailable; PostgreSQL tests NOT_RUN" >&2; exit 2; }
name="iwrite-codex-test-$(date +%s)-$$"
cid=""
cleanup() {
  rc=$?
  if [ -n "$cid" ]; then
    if ! docker rm -f "$cid" >/dev/null 2>&1; then
      echo "CLEANUP_FAILED: cannot remove temporary test container $cid" >&2
      rc=2
    fi
    if docker inspect "$cid" >/dev/null 2>&1; then
      echo "CLEANUP_FAILED: temporary test container still exists: $cid" >&2
      rc=2
    fi
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "[iwrite-cloud] Starting fresh PostgreSQL 16 test container: $name"
cid="$(docker run -d --rm --name "$name" \
  --label "iwrite.codex.temporary=true" \
  -e POSTGRES_DB=iwrite -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=codex_test_only \
  -p 127.0.0.1::5432 postgres:16@sha256:e17e86066e5ef83e0952a9347f5c792b7ece00972e2aa787a6986f471b3dd3d5)"
port_line="$(docker port "$cid" 5432/tcp | head -n1)"
port="$(printf '%s\n' "$port_line" | awk -F: '{print $NF}')"
case "$port" in ''|*[!0-9]*) echo "BLOCKED_ENV: no temporary postgres host port" >&2; exit 2 ;; esac
ready=0
for _ in $(seq 1 45); do
  if docker exec "$cid" pg_isready -U postgres -d iwrite >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "BLOCKED_ENV: temporary PostgreSQL health check failed" >&2; exit 2
fi
echo "[iwrite-cloud] PostgreSQL ready; tests use ONLY the fresh container port"
# TestDatabaseInitializer executes DROP DATABASE ... WITH (FORCE) and reads
# TEST_DB_* (not DB_*). Explicitly bind BOTH the test and maintenance URLs
# to the fresh, test-owned container. Never fall back to localhost:5435.
test_db_url="jdbc:postgresql://127.0.0.1:${port}/iwrite_test"
maintenance_db_url="jdbc:postgresql://127.0.0.1:${port}/postgres"
DB_URL="jdbc:postgresql://127.0.0.1:${port}/iwrite" \
DB_USERNAME="postgres" DB_PASSWORD="codex_test_only" \
TEST_DB_URL="$test_db_url" \
TEST_DB_MAINTENANCE_URL="$maintenance_db_url" \
TEST_DB_USERNAME="postgres" TEST_DB_PASSWORD="codex_test_only" \
  ./mvnw -s "$maven_settings" -B test
echo "[iwrite-cloud] Backend test command passed; cleanup follows."
