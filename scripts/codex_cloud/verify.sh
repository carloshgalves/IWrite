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
# All test resources have a unique name and ownership label. Do not reuse
# /workspace/iwrite-cloud/compose.yml, developer volumes, or existing containers.
run_id="$(date +%s)-$$"
name="iwrite-codex-test-$run_id"
creation_started=0
if docker inspect "$name" >/dev/null 2>&1; then
  echo "BLOCKED_ENV: name already in use; refusing to touch $name" >&2
  exit 2
fi

cleanup() {
  result=$?
  trap - EXIT
  # A docker run can fail *after* creating the container, without returning
  # its CID. Recover using the unique name, but ONLY with our matching label.
  if [ "$creation_started" -eq 1 ]; then
    if docker inspect "$name" >/dev/null 2>&1; then
      owner="$(docker inspect --format '{{index .Config.Labels "iwrite.codex.run"}}' "$name" 2>/dev/null)" || owner=""
      if [ "$owner" != "$run_id" ]; then
        echo "CLEANUP_FAILED: $name ownership mismatch; no deletion attempted" >&2
        result=2
      else
        if ! docker rm -fv "$name" >/dev/null 2>&1; then
          echo "CLEANUP_FAILED: cannot remove test-owned container and anonymous volumes: $name" >&2
          result=2
        fi
      fi
    fi
    # If daemon is unavailable, an inspect error alone is not proof of cleanup.
    if ! docker info >/dev/null 2>&1; then
      echo "CLEANUP_UNVERIFIED: Docker unavailable after test" >&2
      result=2
    elif docker inspect "$name" >/dev/null 2>&1; then
      echo "CLEANUP_FAILED: test-owned container still exists: $name" >&2
      result=2
    fi
  fi
  exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "[iwrite-cloud] Starting fresh PostgreSQL 16 test container: $name"
# Explicit tmpfs overrides PostgreSQL image's VOLUME /var/lib/postgresql/data,
# preventing the anonymous Docker volume leak observed in review R310-02.
# No persistent volume is created in this test mode.
creation_started=1
if ! cid="$(docker run -d --name "$name" \
  --label "iwrite.codex.temporary=true" \
  --label "iwrite.codex.run=$run_id" \
  --mount type=tmpfs,destination=/var/lib/postgresql/data,tmpfs-size=1073741824 \
  -e POSTGRES_DB=iwrite -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=codex_test_only \
  -p 127.0.0.1::5432 postgres:16@sha256:e17e86066e5ef83e0952a9347f5c792b7ece00972e2aa787a6986f471b3dd3d5)"; then
  echo "BLOCKED_ENV: Docker failed to start test DB; verifying cleanup by name and label" >&2
  exit 2
fi
# Verify storage destination is *actually* tmpfs (not an anonymous volume).
mount_type="$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/var/lib/postgresql/data"}}{{.Type}}{{end}}{{end}}' "$name")" || {
  echo "BLOCKED_ENV: cannot verify PostgreSQL test storage" >&2
  exit 2
}
if [ "$mount_type" != "tmpfs" ]; then
  echo "BLOCKED_ENV: test PostgreSQL storage is not tmpfs (got $mount_type)" >&2
  exit 2
fi
port_line="$(docker port "$name" 5432/tcp | head -n1)"
port="$(printf '%s\n' "$port_line" | awk -F: '{print $NF}')"
case "$port" in ''|*[!0-9]*) echo "BLOCKED_ENV: no temporary postgres host port" >&2; exit 2 ;; esac
ready=0
for _ in $(seq 1 45); do
  if docker exec "$name" pg_isready -U postgres -d iwrite >/dev/null 2>&1; then ready=1; break; fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "BLOCKED_ENV: temporary PostgreSQL health check failed" >&2; exit 2
fi
echo "[iwrite-cloud] PostgreSQL ready; tests use ONLY the fresh container port"
# TestDatabaseInitializer executes DROP DATABASE ... WITH (FORCE) and reads
# TEST_DB_* (not DB_*); both URLs must use this same fresh container.
test_db_url="jdbc:postgresql://127.0.0.1:$port/iwrite_test"
maintenance_db_url="jdbc:postgresql://127.0.0.1:$port/postgres"
DB_URL="jdbc:postgresql://127.0.0.1:$port/iwrite" \
DB_USERNAME="postgres" DB_PASSWORD="codex_test_only" \
TEST_DB_URL="$test_db_url" \
TEST_DB_MAINTENANCE_URL="$maintenance_db_url" \
TEST_DB_USERNAME="postgres" TEST_DB_PASSWORD="codex_test_only" \
  ./mvnw -s "$maven_settings" -B test
echo "[iwrite-cloud] Backend test command passed; verified cleanup follows."
