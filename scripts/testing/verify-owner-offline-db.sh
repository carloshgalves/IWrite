#!/usr/bin/env bash
# Validate #304 with fresh disposable PostgreSQL on the authorized WSL HOST.
set -Eeuo pipefail

usage() {
  echo "Usage: bash scripts/testing/verify-owner-offline-db.sh ISSUE304_WORKTREE" >&2
  exit 2
}
[[ "$#" == 1 ]] || usage
worktree="$(cd "$1" && pwd -P)"
[[ -f "$worktree/src/test/java/com/iwrite/api/ManuscriptContractRoleMatrixIntegrationTest.java" ]] || usage
[[ -f "$worktree/src/test/java/com/iwrite/support/TestDatabaseInitializer.java" ]] || usage
docker info >/dev/null || { echo "WSL host cannot access Docker" >&2; exit 2; }
head="$(git -C "$worktree" rev-parse HEAD)"
expected="$(printenv EXPECTED_TEST_HEAD || true)"
[[ -n "$expected" ]] || expected="7b1d16242faa45a6f9a1c0bf192b40984075633b"
[[ "$head" == "$expected" ]] || {
  echo "Unexpected HEAD $head, expected $expected; refusing unsafe validation" >&2
  exit 2
}
[[ -z "$(git -C "$worktree" status --porcelain=v1 --untracked-files=all)" ]] || {
  echo "Worktree has source changes; refusing to misattribute validation" >&2
  exit 2
}

image_ref="postgres:16"
docker image inspect "$image_ref" >/dev/null 2>&1 || {
  echo "Image postgres:16 not cached. No auto-pull: tests must not leave new images." >&2
  exit 2
}

label="iwrite.test.owner-offline.run"
# Never accumulate resources from a crashed/killed previous run. Stop and
# require ownership-verified manual recovery rather than pruning blindly.
stale="$(docker ps -aq --filter "label=$label")"
[[ -z "$stale" ]] || {
  echo "Previous test-labeled container(s) still exist: $stale" >&2
  echo "Inspect their labels/ownership before removing only those exact IDs." >&2
  exit 2
}
run_id="$(date -u +%Y%m%dT%H%M%SZ)-$BASHPID-$RANDOM"
db="iwrite-304-verify-$run_id"
created=0
cleanup() {
  local exit_code=$?
  trap - EXIT HUP INT TERM
  set +e
  local cleanup_failed=0
  local ids remaining volumes networks
  ids="$(docker ps -aq --filter "label=$label=$run_id" 2>/dev/null)" || cleanup_failed=1
  if [[ -n "$ids" ]]; then
    docker rm -fv $ids >/dev/null 2>&1 || cleanup_failed=1
  fi
  remaining="$(docker ps -aq --filter "label=$label=$run_id" 2>/dev/null)" || cleanup_failed=1
  volumes="$(docker volume ls -q --filter "label=$label=$run_id" 2>/dev/null)" || cleanup_failed=1
  networks="$(docker network ls -q --filter "label=$label=$run_id" 2>/dev/null)" || cleanup_failed=1
  [[ -z "$remaining" && -z "$volumes" && -z "$networks" ]] || cleanup_failed=1
  if [[ "$cleanup_failed" -ne 0 ]]; then
    echo "[cleanup] FAILED. Inspect exclusively label $label=$run_id" >&2
    exit 1
  fi
  if [[ "$created" == 1 ]]; then
    echo "[cleanup] PASS: owned container gone; created volumes=0, networks=0, images=0."
  fi
  exit "$exit_code"
}
# Teardown is registered before ANY test resource can exist.
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# Docker records --tmpfs configuration under HostConfig.Tmpfs, while
# .Mounts can omit tmpfs entirely. Never infer missing tmpfs from .Mounts.
# Independently refuse any actual bind mount or Docker persistent volume.
verify_temporary_postgres_mounts() {
  local id="$1"
  local configured mounts
  configured="$(docker inspect "$id" --format '{{with index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}yes{{end}}')" || return 1
  mounts="$(docker inspect "$id" --format '{{range .Mounts}}{{.Type}}:{{.Destination}} {{end}}')" || return 1
  if [[ "$configured" != yes || "$mounts" == *"volume:"* || "$mounts" == *"bind:"* ]]; then
    echo "Unsafe PostgreSQL mounts: expected --tmpfs data directory and no persistent volumes/binds." >&2
    return 1
  fi
}

container_id="$(docker run -d --rm --pull=never \
  --name "$db" --label "$label=$run_id" \
  --tmpfs /var/lib/postgresql/data:rw,size=512m \
  -e POSTGRES_DB=postgres -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=iwrite304temporary \
  -p 127.0.0.1::5432 "$image_ref")"
created=1
verify_temporary_postgres_mounts "$container_id" || exit 1
mapping="$(docker port "$container_id" 5432/tcp)"
[[ "$mapping" == "127.0.0.1:"* ]] || { echo "Unexpected published address" >&2; exit 1; }
port="$(printf '%s\n' "$mapping" | awk -F: '{print $NF}')"
[[ "$port" =~ ^[0-9]+$ ]] || { echo "Invalid Docker-mapped port" >&2; exit 1; }

ready=0
for _ in $(seq 1 60); do
  if docker exec "$container_id" pg_isready -U postgres -d postgres >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "Fresh database did not become ready" >&2; exit 1; }

log_dir="$worktree/target/host-validation"
mkdir -p "$log_dir"
log_file="$log_dir/owner-offline-postgres-$run_id.log"
echo "[test] HEAD=$head; disposable PostgreSQL on 127.0.0.1:$port"
(
  cd "$worktree"
  export TEST_DB_URL="jdbc:postgresql://127.0.0.1:$port/iwrite_304_test"
  export TEST_DB_MAINTENANCE_URL="jdbc:postgresql://127.0.0.1:$port/postgres"
  export TEST_DB_USERNAME=postgres TEST_DB_PASSWORD=iwrite304temporary
  case "${IWRITE_TEST_BACKEND_SCOPE:-owner-matrix}" in
    all) ./mvnw -s .mvn/local-settings.xml test;;
    owner-matrix) ./mvnw -s .mvn/local-settings.xml -Dtest=ManuscriptContractRoleMatrixIntegrationTest test;;
    *) echo "Unknown IWRITE_TEST_BACKEND_SCOPE; use all or owner-matrix" >&2; exit 2;;
  esac
) 2>&1 | tee "$log_file"
echo "[test] PASS: isolated PostgreSQL HTTP matrix. Log: $log_file"
