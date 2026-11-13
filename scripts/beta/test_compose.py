import os
from pathlib import Path
import subprocess
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("compose.sh")


class ComposeGuardTest(unittest.TestCase):
    def run_guard(self, instance="pilot", action="up", mode="empty"):
        with tempfile.TemporaryDirectory() as directory:
            docker = Path(directory) / "docker"
            docker.write_text('''#!/bin/sh
printf '%s\\n' "$*" >> "$CALLS"
case "$1 $2" in
  "container ls") [ "$MODE" = foreign_container ] && echo foreign; exit 0 ;;
  "network ls") [ "$MODE" = list_error ] && exit 1; [ "$MODE" = foreign_network ] && echo foreign; case "$*" in *--format*) [ "$MODE" = foreign_edge ] && echo iwrite-beta-pilot_edge;; esac; exit 0 ;;
  "volume ls") case "$*" in *--format*) case "$MODE" in foreign_volume|inspect_error|owned) echo iwrite-beta-pilot_beta_data;; esac;; esac; exit 0 ;;
  "container inspect"|"network inspect") echo foreign; exit 0 ;;
  "volume inspect") [ "$MODE" = inspect_error ] && exit 1; [ "$MODE" = owned ] && echo iwrite-beta-pilot || echo foreign; exit 0 ;;
  "compose --project-name") exit 0 ;;
  *) exit 1 ;;
esac
''')
            docker.chmod(0o755)
            calls = Path(directory) / "calls"
            env = {**os.environ, "PATH": f"{directory}:{os.environ['PATH']}", "CALLS": str(calls),
                   "IWRITE_BETA_INSTANCE": instance, "MODE": mode, "COMPOSE_PROJECT_NAME": "iwrite"}
            result = subprocess.run([str(SCRIPT), action], env=env, capture_output=True, text=True)
            return result, calls.read_text() if calls.exists() else ""

    def test_invalid_instance_never_calls_docker(self):
        result, calls = self.run_guard("../iwrite")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(calls, "")

    def test_foreign_resources_and_inspection_failures_block_up(self):
        for mode in ("foreign_container", "foreign_network", "foreign_edge", "foreign_volume", "inspect_error", "list_error"):
            with self.subTest(mode=mode):
                result, calls = self.run_guard(mode=mode)
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn("compose --project-name", calls)

    def test_owned_or_empty_project_can_continue(self):
        for mode in ("owned", "empty"):
            with self.subTest(mode=mode):
                result, calls = self.run_guard(mode=mode)
                self.assertEqual(result.returncode, 0)
                self.assertIn("compose --project-name iwrite-beta-pilot", calls)

    def test_environment_cannot_replace_project_name(self):
        result, calls = self.run_guard(action="config")
        self.assertEqual(result.returncode, 0)
        self.assertIn("compose --project-name iwrite-beta-pilot", calls)


if __name__ == "__main__":
    unittest.main()
