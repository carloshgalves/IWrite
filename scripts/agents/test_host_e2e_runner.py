"""Static regression guards for isolated host browser E2E (never start Docker)."""
from pathlib import Path
import subprocess
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "testing" / "verify-owner-offline-e2e.sh"


class HostE2ERunnerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = SCRIPT.read_text(encoding="utf-8")

    def test_bash_syntax(self):
        result = subprocess.run(["bash", "-n", str(SCRIPT)],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_exact_issue_head_and_fresh_disposable_database(self):
        source = self.source
        self.assertIn('branch="$(git -C "$wt" branch --show-current)"', source)
        self.assertIn("git -C \"$wt\" fetch --quiet origin agent/orchestrate/issue-304", source)
        self.assertIn('expected="$(git -C "$wt" rev-parse origin/agent/orchestrate/issue-304)"', source)
        self.assertIn('[[ "$head" == "$expected" ]] ', source)
        self.assertNotIn("b5436a411a88ad032c84cad94ef0fdf43d8ed73c", source)
        self.assertIn("--pull=never", source)
        self.assertIn("--tmpfs /var/lib/postgresql/data:rw,size=512m", source)
        self.assertIn("-p 127.0.0.1::5432", source)
        self.assertIn("docker image inspect postgres:16", source)
        self.assertNotIn("docker compose up", source)
        self.assertNotIn("docker system prune", source)
        self.assertNotIn("docker volume prune", source)

    def test_cleanup_is_registered_before_resource_creation(self):
        source = self.source
        self.assertLess(source.index("trap cleanup EXIT"),
                        source.index('container_id="$(docker run'))
        self.assertIn("docker rm -fv $ids", source)
        self.assertIn('left="$(docker ps -aq --filter', source)
        self.assertIn('volumes="$(docker volume ls -q --filter', source)
        self.assertIn('networks="$(docker network ls -q --filter', source)
        self.assertIn('if [[ "$failed" != 0 ]]', source)
        self.assertIn('kill "$pid"', source)

    def test_local_build_and_browser_no_automatic_install(self):
        source = self.source
        self.assertIn("npm run build", source)
        self.assertIn('java "${java_args[@]}" -jar', source)
        self.assertIn("./node_modules/.bin/playwright test", source)
        self.assertIn("offline-consultation.e2e.ts", source)
        self.assertIn('specs=(e2e/offline-consultation.e2e.ts e2e/offline-isolation.e2e.ts e2e/offline-owner-authorization.e2e.ts)', source)
        self.assertIn('specs=(e2e/offline-installed.e2e.ts)', source)
        self.assertIn('[[ -n "${DISPLAY:-}" ]]', source)
        self.assertIn("System Google Chrome required for PWA installation test", source)
        self.assertIn('IWRITE_PWA_INSTALL_E2E="$([[ "$mode" == --pwa ]] && echo 1 || echo 0)"', source)
        self.assertIn('playwright test "${specs[@]}"', source)
        self.assertIn('--output="$log_dir/playwright-artifacts"', source)
        self.assertNotIn("playwright install", source)
        self.assertNotIn("npm ci", source)

    def test_integrated_and_telemetry_modes_capture_real_application(self):
        source = self.source
        self.assertIn('specs=(e2e/offline-integrated-security.e2e.ts)', source)
        self.assertIn('specs=(e2e/offline-authenticated-telemetry.e2e.ts)', source)
        self.assertIn('offline-telemetry-collector.py', source)
        self.assertIn('9d6bc2ad8dd8fb7f730984988e57b8ac0a82d81c7b3b8ae795378718733a509d', source)
        self.assertIn('java_args=("-javaagent:$IWRITE_TEST_OTEL_AGENT")', source)
        self.assertIn('export OTEL_TRACES_EXPORTER=otlp OTEL_LOGS_EXPORTER=otlp', source)
        self.assertIn('summary[\'negative_control_detected\']', source)
        self.assertIn('"$collector_pid"', source)
        self.assertIn('OTEL_EXPORTER_OTLP_TRACES_ENDPOINT="$IWRITE_TEST_OTLP_ENDPOINT/v1/traces"', source)
        self.assertIn('OTEL_EXPORTER_OTLP_LOGS_ENDPOINT="$IWRITE_TEST_OTLP_ENDPOINT/v1/logs"', source)
        self.assertIn('unset OTEL_EXPORTER_OTLP_HEADERS', source)

    def test_do_not_leave_or_overwrite_authenticated_browser_data(self):
        source = self.source
        self.assertIn("preexisting-auth-state.json", source)
        self.assertIn('mv -- "$auth_state"', source)
        self.assertIn('rm -f -- "$auth_state"', source)
        self.assertIn("umask 077", source)


if __name__ == "__main__":
    unittest.main()
