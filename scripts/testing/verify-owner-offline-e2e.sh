#!/usr/bin/env bash
# #307 WSL-host Playwright smoke. Only one disposable Docker container; no new
# Docker images, volumes or networks. Does not access any existing test database.
set -Eeuo pipefail
umask 077

[[ "$#" -ge 1 && "$#" -le 2 ]] || { echo "Usage: bash scripts/testing/verify-owner-offline-e2e.sh ISSUE304_WORKTREE [--security|--integrated|--telemetry|--pwa]" >&2; exit 2; }
mode="${2:---smoke}"
case "$mode" in
  --smoke) specs=(e2e/offline-consultation.e2e.ts);;
  --security) specs=(e2e/offline-consultation.e2e.ts e2e/offline-isolation.e2e.ts e2e/offline-owner-authorization.e2e.ts);;
  --integrated) specs=(e2e/offline-integrated-security.e2e.ts);;
  --telemetry) specs=(e2e/offline-authenticated-telemetry.e2e.ts);;
  --pwa)
    specs=(e2e/offline-installed.e2e.ts)
    [[ -n "${DISPLAY:-}" ]] || { echo "[preflight] PWA install requires an authorized graphical Chrome session (DISPLAY missing)." >&2; exit 2; }
    [[ -x "${IWRITE_TEST_CHROME_EXECUTABLE:-}" ]] || command -v google-chrome >/dev/null 2>&1 || command -v google-chrome-stable >/dev/null 2>&1 || {
      echo "[preflight] System Google Chrome required for PWA installation test; no automatic browser install." >&2; exit 2;
    };;
  *) echo "Unexpected mode $mode; valid: --security, --integrated, --telemetry or --pwa" >&2; exit 2;;
esac
wt="$(cd "$1" && pwd -P)"
branch="$(git -C "$wt" branch --show-current)"
[[ "$branch" == "agent/orchestrate/issue-304" ]] || {
  echo "Unexpected feature worktree branch $branch; require agent/orchestrate/issue-304." >&2; exit 2;
}
git -C "$wt" fetch --quiet origin agent/orchestrate/issue-304
expected="$(git -C "$wt" rev-parse origin/agent/orchestrate/issue-304)"
head="$(git -C "$wt" rev-parse HEAD)"
[[ "$head" == "$expected" ]] || { echo "Unexpected #304 HEAD $head (expected latest remote $expected)" >&2; exit 2; }
[[ -z "$(git -C "$wt" status --porcelain=v1 --untracked-files=all)" ]] || { echo "Worktree has source changes. Preserve them and verify separately." >&2; exit 2; }
for file in web/e2e/offline-consultation.e2e.ts web/server.mjs web/next.config.mjs pom.xml; do
  [[ -f "$wt/$file" ]] || { echo "Missing $file" >&2; exit 2; }
done
if [[ "$mode" == --telemetry ]]; then
  [[ -f "$wt/scripts/testing/offline-telemetry-collector.py" && -f "${IWRITE_TEST_OTEL_AGENT:-}" ]] || {
    echo "[preflight] VALIDATION_BLOCKED: isolated collector and pinned IWRITE_TEST_OTEL_AGENT required." >&2; exit 2;
  }
  actual_agent_hash="$(sha256sum "$IWRITE_TEST_OTEL_AGENT" | cut -d' ' -f1)"
  [[ "$actual_agent_hash" == 9d6bc2ad8dd8fb7f730984988e57b8ac0a82d81c7b3b8ae795378718733a509d ]] || {
    echo "[preflight] Unexpected Java agent hash; require Dockerfile-pinned 2.30.0." >&2; exit 2;
  }
fi
for executable in docker python3 java curl; do
  command -v "$executable" >/dev/null || { echo "Missing $executable" >&2; exit 2; }
done
[[ -x "$wt/web/node_modules/.bin/next" && -x "$wt/web/node_modules/.bin/playwright" ]] || {
  echo "Missing node_modules/Next or Playwright in #304 worktree; no auto-install or download." >&2
  exit 2
}
docker info >/dev/null || { echo "Docker is unavailable in WSL host" >&2; exit 2; }
docker image inspect postgres:16 >/dev/null 2>&1 || {
  echo "postgres:16 image is not cached; no automatic image pull." >&2; exit 2;
}

label="iwrite.test.owner-offline-e2e.run"
stale="$(docker ps -aq --filter "label=$label")"
[[ -z "$stale" ]] || {
  echo "Stale labeled E2E resource detected: $stale. Inspect before explicit cleanup; no prune." >&2
  exit 2
}
run_id="$(date -u +%Y%m%dT%H%M%SZ)-$BASHPID-$RANDOM"
container="iwrite-307-e2e-$run_id"
log_dir="$wt/target/host-e2e-$run_id"
mkdir -p "$log_dir"
db_created=0
backend_pid=""
frontend_pid=""
collector_pid=""
auth_state="$wt/web/e2e/.auth/autor-a.json"
auth_backed_up=0
auth_generated=0

cleanup() {
  local result=$?
  trap - EXIT INT TERM HUP
  set +e
  local failed=0 ids left volumes networks
  for pid in "$frontend_pid" "$backend_pid" "$collector_pid"; do
    if [[ -n "$pid" ]]; then
      kill "$pid" >/dev/null 2>&1 || true
      for attempt in 1 2 3 4 5; do
        kill -0 "$pid" >/dev/null 2>&1 || break
        sleep 1
      done
      if kill -0 "$pid" >/dev/null 2>&1; then
        kill -9 "$pid" >/dev/null 2>&1 || true
      fi
      wait "$pid" >/dev/null 2>&1 || true
    fi
  done
  # Preserve the pre-existing local auth state, if any; do not keep cookies
  # created for this synthetic run.
  if [[ "$auth_generated" == 1 ]]; then rm -f -- "$auth_state" || failed=1; fi
  if [[ "$auth_backed_up" == 1 ]]; then
    mv -- "$log_dir/preexisting-auth-state.json" "$auth_state" || failed=1
  fi
  ids="$(docker ps -aq --filter "label=$label=$run_id" 2>/dev/null)" || failed=1
  if [[ -n "$ids" ]]; then docker rm -fv $ids >/dev/null 2>&1 || failed=1; fi
  left="$(docker ps -aq --filter "label=$label=$run_id" 2>/dev/null)" || failed=1
  volumes="$(docker volume ls -q --filter "label=$label=$run_id" 2>/dev/null)" || failed=1
  networks="$(docker network ls -q --filter "label=$label=$run_id" 2>/dev/null)" || failed=1
  [[ -z "$left" && -z "$volumes" && -z "$networks" ]] || failed=1
  if [[ "$failed" != 0 ]]; then
    echo "[cleanup] FAILED/UNKNOWN: inspect ONLY resources with label $label=$run_id" >&2
    exit 1
  fi
  echo "[cleanup] PASS: backend/frontend stopped; test Docker containers=0, volumes=0, networks=0, images-created=0."
  echo "[evidence] Logs retained locally: $log_dir"
  exit "$result"
}
# Register teardown before any resources are created.
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# Pick two distinct unused localhost ports without touching any existing app.
ports="$(python3 - <<'PY'
import socket
ss = [socket.socket(), socket.socket()]
try:
    for s in ss: s.bind(("127.0.0.1", 0))
    print(ss[0].getsockname()[1], ss[1].getsockname()[1])
finally:
    for s in ss: s.close()
PY
)"
read -r backend_port frontend_port <<<"$ports"
[[ "$backend_port" =~ ^[0-9]+$ && "$frontend_port" =~ ^[0-9]+$ ]] || exit 2

echo "[build] Packaging backend & frontend from #304 HEAD $head."
(
  cd "$wt"
  ./mvnw -s .mvn/local-settings.xml -DskipTests package
) >"$log_dir/backend-build.log" 2>&1 || {
  echo "[build] Backend failed; see $log_dir/backend-build.log" >&2
  exit 1
}
(
  cd "$wt/web"
  BACKEND_ORIGIN="http://127.0.0.1:$backend_port" npm run build
) >"$log_dir/frontend-build.log" 2>&1 || {
  echo "[build] Frontend failed; see $log_dir/frontend-build.log" >&2
  exit 1
}

# A fresh, transient PostgreSQL data directory; no Docker persistent volume.
db_password="$(python3 -c 'import secrets;print(secrets.token_urlsafe(24))')"
container_id="$(docker run -d --rm --pull=never --name "$container" \
  --label "$label=$run_id" \
  --tmpfs /var/lib/postgresql/data:rw,size=512m \
  -e POSTGRES_DB=iwrite -e POSTGRES_USER=postgres -e "POSTGRES_PASSWORD=$db_password" \
  -p 127.0.0.1::5432 postgres:16)"
db_created=1
configured="$(docker inspect "$container_id" --format '{{with index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}yes{{end}}')"
mounts="$(docker inspect "$container_id" --format '{{range .Mounts}}{{.Type}}:{{.Destination}} {{end}}')"
[[ "$configured" == yes && "$mounts" != *volume:* && "$mounts" != *bind:* ]] || {
  echo "[safety] Unsafe Docker mount; aborting before any tests" >&2; exit 1;
}
mapping="$(docker port "$container_id" 5432/tcp)"
[[ "$mapping" == 127.0.0.1:* ]] || { echo "Unexpected Docker port binding" >&2; exit 1; }
db_port="$(printf '%s\n' "$mapping" | awk -F: '{print $NF}')"
[[ "$db_port" =~ ^[0-9]+$ ]] || exit 1
ready=0
for attempt in $(seq 1 60); do
  if docker exec "$container_id" pg_isready -U postgres -d iwrite >/dev/null 2>&1; then
    ready=1; break
  fi
  sleep 1
done
[[ "$ready" == 1 ]] || { echo "Temporary PostgreSQL not ready" >&2; exit 1; }

# These synthetic credentials exist only in the ephemeral DB and process env.
export SPRING_PROFILES_ACTIVE=demo IWRITE_DEMO_SEED_ENABLED=true
export IWRITE_DEVELOPMENT_CURRENT_USER_ENABLED=false
export IWRITE_DEMO_AUTOR_A_PASSWORD="$(python3 -c 'import secrets;print(secrets.token_urlsafe(24))')"
export IWRITE_DEMO_AUTOR_B_PASSWORD="$(python3 -c 'import secrets;print(secrets.token_urlsafe(24))')"
export DB_URL="jdbc:postgresql://127.0.0.1:$db_port/iwrite"
export DB_USERNAME=postgres DB_PASSWORD="$db_password"
export SERVER_PORT="$backend_port"
export APP_CORS_ALLOWED_ORIGINS="http://127.0.0.1:$frontend_port"
export IWRITE_AUTH_TRUSTED_PROXIES="127.0.0.1"
export IWRITE_OTEL_ENABLED=false
java_args=()
if [[ "$mode" == --telemetry ]]; then
  collector_port="$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1]);s.close()')"
  export IWRITE_TEST_SHA="$head"
  export IWRITE_TEST_OTLP_ENDPOINT="http://127.0.0.1:$collector_port"
  python3 "$wt/scripts/testing/offline-telemetry-collector.py" "$collector_port" "$log_dir/telemetry-summary.json" >"$log_dir/collector.log" 2>&1 &
  collector_pid="$!"
  for attempt in $(seq 1 30); do
    curl --silent --fail "$IWRITE_TEST_OTLP_ENDPOINT" -o /dev/null && break
    sleep 1
  done
  curl --silent --fail "$IWRITE_TEST_OTLP_ENDPOINT" -o /dev/null || exit 2
  export IWRITE_OTEL_ENABLED=true IWRITE_TELEMETRY_E2E=1
  export OTEL_SERVICE_NAME=iwrite-isolated-offline-test
  export OTEL_RESOURCE_ATTRIBUTES="iwrite.test.sha=$head"
  export OTEL_EXPORTER_OTLP_ENDPOINT="$IWRITE_TEST_OTLP_ENDPOINT" OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf
  export OTEL_EXPORTER_OTLP_TRACES_ENDPOINT="$IWRITE_TEST_OTLP_ENDPOINT/v1/traces"
  export OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="$IWRITE_TEST_OTLP_ENDPOINT/v1/logs"
  export OTEL_EXPORTER_OTLP_TRACES_PROTOCOL=http/protobuf OTEL_EXPORTER_OTLP_LOGS_PROTOCOL=http/protobuf
  unset OTEL_EXPORTER_OTLP_HEADERS OTEL_EXPORTER_OTLP_TRACES_HEADERS OTEL_EXPORTER_OTLP_LOGS_HEADERS
  export OTEL_TRACES_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp OTEL_METRICS_EXPORTER=none
  export OTEL_BSP_SCHEDULE_DELAY=200 OTEL_BLRP_SCHEDULE_DELAY=200
  export OTEL_INSTRUMENTATION_HTTP_CLIENT_CAPTURE_REQUEST_HEADERS=""
  export OTEL_INSTRUMENTATION_HTTP_SERVER_CAPTURE_REQUEST_HEADERS=""
  export OTEL_INSTRUMENTATION_HTTP_CLIENT_CAPTURE_RESPONSE_HEADERS=""
  export OTEL_INSTRUMENTATION_HTTP_SERVER_CAPTURE_RESPONSE_HEADERS=""
  export OTEL_INSTRUMENTATION_LOGBACK_APPENDER_EXPERIMENTAL_CAPTURE_MDC_ATTRIBUTES=""
  java_args=("-javaagent:$IWRITE_TEST_OTEL_AGENT")
fi
java "${java_args[@]}" -jar "$wt/target/iwrite-backend-0.0.1-SNAPSHOT.jar" >"$log_dir/backend.log" 2>&1 &
backend_pid="$!"

wait_url() {
  local url="$1" pid="$2" name="$3" status
  for attempt in $(seq 1 120); do
    if ! kill -0 "$pid" >/dev/null 2>&1; then
      echo "[$name] exited during startup; inspect $log_dir/$name.log" >&2; return 1;
    fi
    status="$(curl --silent --max-time 2 -o /dev/null -w '%{http_code}' "$url" || true)"
    if [[ "$status" == 200 ]]; then return 0; fi
    sleep 1
  done
  echo "[$name] not ready; inspect $log_dir/$name.log" >&2
  return 1
}
wait_url "http://127.0.0.1:$backend_port/ping" "$backend_pid" backend

(
  cd "$wt/web"
  exec env PORT="$frontend_port" NODE_ENV=production \
    BACKEND_ORIGIN="http://127.0.0.1:$backend_port" node server.mjs
) >"$log_dir/frontend.log" 2>&1 &
frontend_pid="$!"
wait_url "http://127.0.0.1:$frontend_port/api/ping" "$frontend_pid" frontend

if [[ -f "$auth_state" ]]; then
  mv -- "$auth_state" "$log_dir/preexisting-auth-state.json"
  auth_backed_up=1
fi
auth_generated=1

echo "[e2e] Synthetic isolated application at http://127.0.0.1:$frontend_port"
echo "[e2e] Mode=$mode; selected: ${specs[*]}"
(
  cd "$wt/web"
  E2E_BASE_URL="http://127.0.0.1:$frontend_port" \
    IWRITE_PWA_INSTALL_E2E="$([[ "$mode" == --pwa ]] && echo 1 || echo 0)" \
    ./node_modules/.bin/playwright test "${specs[@]}" \
      --project=chromium --workers=1 --reporter=line \
      --output="$log_dir/playwright-artifacts"
) 2>&1 | tee "$log_dir/playwright.log" || {
  echo "[e2e] FAILED/NOT_RUN; inspect $log_dir/playwright.log" >&2
  exit 1
}
echo "[e2e] PASS: selected Playwright $mode tests on isolated application (see $log_dir/playwright.log)."
if [[ "$mode" == --telemetry ]]; then
  # Check process logs too, without echoing a canary or logging a leaked line.
  python3 - "$log_dir" <<'PY'
import json, os, pathlib, sys
root = pathlib.Path(sys.argv[1])
canaries = ['SYNTHETIC_OFFLINE_MANUSCRIPT_CANARY_304', 'SYNTHETIC_PRIVATE_TITLE_304', 'synthetic offline passphrase']
canaries += [os.environ[k] for k in ['IWRITE_DEMO_AUTOR_A_PASSWORD', 'IWRITE_DEMO_AUTOR_B_PASSWORD']]
leaks = sum(value in (root / name).read_text(errors='replace') for name in ['backend.log', 'frontend.log', 'collector.log'] for value in canaries)
summary = json.loads((root / 'telemetry-summary.json').read_text())
assert leaks == 0 and summary['leaks'] == 0 and summary['negative_control_detected'], 'Telemetry/privacy validation failed (payload suppressed)'
assert summary['signals'].get('traces') and summary['signals'].get('logs') and summary['auth_login_span'] and summary['offline_preparation_span']
print('[telemetry] PASS: authenticated preparation spans, traces/logs captured; canaries absent; negative control detected; process logs clean.')
PY
fi
