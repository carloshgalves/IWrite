"""Synthetic guard for the cloud test-DB launcher.

The test invokes the REAL shell script with fake Docker and fake Maven binaries.
It never starts a container or connects to PostgreSQL. Real DB-backed validation
is separately required on the published Codex Cloud environment.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import textwrap
import unittest


SCRIPT = Path(__file__).resolve().parent / "codex_cloud" / "verify.sh"

FAKE_DOCKER = r"""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
args = sys.argv[1:]
if args and args[0].startswith("--host="):
    args = args[1:]
Path(os.environ["FAKE_DOCKER_LOG"]).open("a", encoding="utf-8").write(json.dumps(args) + "\n")
if not args:
    sys.exit(91)
cmd = args[0]
if cmd == "info":
    sys.exit(0)
if cmd == "run":
    assert "--rm" in args
    assert "-p" in args and "127.0.0.1::5432" in args
    assert not any(arg.startswith("--volume") for arg in args)
    assert not any(arg == "-v" for arg in args)
    assert any(arg.startswith("postgres:16@sha256:") for arg in args)
    print("owned-synthetic-container")
    sys.exit(0)
if cmd == "port":
    print("127.0.0.1:45781")
    sys.exit(0)
if cmd in ("exec", "rm"):
    assert "owned-synthetic-container" in args
    sys.exit(0)
if cmd == "inspect":
    # docker inspect failing means the test-owned container has been removed.
    sys.exit(1)
sys.exit(92)
"""

FAKE_MAVEN = r"""#!/usr/bin/env python3
import os, sys
required = {
    "TEST_DB_URL": "jdbc:postgresql://127.0.0.1:45781/iwrite_test",
    "TEST_DB_MAINTENANCE_URL": "jdbc:postgresql://127.0.0.1:45781/postgres",
    "TEST_DB_USERNAME": "postgres",
    "TEST_DB_PASSWORD": "codex_test_only",
    "DB_URL": "jdbc:postgresql://127.0.0.1:45781/iwrite",
}
for key, expected in required.items():
    if os.environ.get(key) != expected:
        print("UNSAFE_TEST_DB_ENV: " + key, file=sys.stderr)
        sys.exit(63)
print("SYNTHETIC_MAVEN_ENV_VERIFIED")
"""


class CloudTestDatabaseIsolation(unittest.TestCase):
    def invoke(self, script: str):
        if not shutil.which("git") or not shutil.which("bash"):
            self.skipTest("git and bash required for this synthetic shell test")
        with tempfile.TemporaryDirectory(prefix="iwrite-isolation-") as tmp:
            root = Path(tmp)
            (root / "scripts" / "codex_cloud").mkdir(parents=True)
            (root / "scripts" / "codex_cloud" / "verify.sh").write_text(
                script, encoding="utf-8"
            )
            (root / "scripts" / "codex_autopilot_preflight.py").write_text(
                'print("SYNTHETIC_PREFLIGHT")\n', encoding="utf-8"
            )
            (root / "bin").mkdir()
            docker = root / "bin" / "docker"
            docker.write_text(FAKE_DOCKER, encoding="utf-8")
            docker.chmod(0o755)
            maven = root / "mvnw"
            maven.write_text(FAKE_MAVEN, encoding="utf-8")
            maven.chmod(0o755)
            subprocess.run(
                ["git", "init", "-q", str(root)],
                check=True, capture_output=True, text=True,
            )
            log = root / "docker-invocations.jsonl"
            env = dict(os.environ)
            env["PATH"] = str(root / "bin") + os.pathsep + env.get("PATH", "")
            env["FAKE_DOCKER_LOG"] = str(log)
            # Never inherit a developer/runner database destination in the test.
            for key in ("TEST_DB_URL", "TEST_DB_MAINTENANCE_URL",
                        "TEST_DB_USERNAME", "TEST_DB_PASSWORD",
                        "DB_URL", "DB_USERNAME", "DB_PASSWORD"):
                env.pop(key, None)
            result = subprocess.run(
                ["bash", "scripts/codex_cloud/verify.sh", "backend"],
                cwd=root, env=env, capture_output=True, text=True, timeout=30,
            )
            invocations = [json.loads(line) for line in log.read_text().splitlines()]
            return result, invocations

    def test_backend_uses_exclusively_test_owned_database(self):
        result, calls = self.invoke(SCRIPT.read_text(encoding="utf-8"))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("SYNTHETIC_MAVEN_ENV_VERIFIED", result.stdout)
        self.assertIn("run", [args[0] for args in calls])
        self.assertIn("rm", [args[0] for args in calls])
        self.assertLess(
            [args[0] for args in calls].index("run"),
            [args[0] for args in calls].index("rm"),
        )

    def test_removing_test_db_url_is_detected_and_still_cleans_up(self):
        original = SCRIPT.read_text(encoding="utf-8")
        needle = 'TEST_DB_URL="$test_db_url" ' + chr(92)
        self.assertIn(needle, original)
        mutated = original.replace(needle, "", 1)
        result, calls = self.invoke(mutated)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("UNSAFE_TEST_DB_ENV: TEST_DB_URL", result.stderr)
        self.assertIn("rm", [args[0] for args in calls])


if __name__ == "__main__":
    unittest.main()
