"""Synthetic executable contract for test-owned Docker and Maven isolation.

Exercises the REAL verify.sh with fake Docker/Maven in a temporary Git repo.
No actual daemon, PostgreSQL, Docker volumes or application databases accessed.
Real cloud integration verification remains required.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).resolve().parent / "codex_cloud" / "verify.sh"

FAKE_DOCKER = r"""#!/usr/bin/env python3
import json, os, sys
from pathlib import Path
args = sys.argv[1:]
if args and args[0].startswith("--host="):
    args = args[1:]
log = Path(os.environ["FAKE_DOCKER_LOG"])
log.open("a", encoding="utf-8").write(json.dumps(args) + "\n")
state_path = Path(os.environ["FAKE_DOCKER_STATE"])
state = json.loads(state_path.read_text()) if state_path.exists() else {"exists": False}
def save():
    state_path.write_text(json.dumps(state))
if not args:
    sys.exit(91)
cmd = args[0]
if cmd == "info":
    sys.exit(0)
if cmd == "inspect":
    if not state["exists"]:
        sys.exit(1)
    if "--format" in args:
        fmt = args[args.index("--format") + 1]
        if "iwrite.codex.run" in fmt:
            print(state["owner"])
        elif "Mounts" in fmt:
            print("volume" if os.environ.get("FAKE_MOUNT") == "volume" else "tmpfs")
        else:
            sys.exit(92)
    sys.exit(0)
if cmd == "run":
    assert "--name" in args and "--mount" in args
    assert "type=tmpfs,destination=/var/lib/postgresql/data,tmpfs-size=1073741824" in args
    assert "--label" in args
    assert "127.0.0.1::5432" in args
    assert any(arg.startswith("postgres:16@sha256:") for arg in args)
    assert not any(arg in ("-v", "--volume") for arg in args)
    label = next(x for x in args if x.startswith("iwrite.codex.run="))
    state["exists"] = True
    state["owner"] = label.split("=", 1)[1]
    save()
    if os.environ.get("FAKE_RUN_FAIL") == "1":
        # A daemon can create the resource and lose its success response.
        sys.exit(42)
    print("owned-synthetic-container")
    sys.exit(0)
if cmd == "port":
    assert state["exists"]
    print("127.0.0.1:45781")
    sys.exit(0)
if cmd == "exec":
    assert state["exists"]
    sys.exit(0)
if cmd == "rm":
    assert "-fv" in args
    assert state["exists"]
    if os.environ.get("FAKE_RM_FAIL") == "1":
        sys.exit(9)
    state["exists"] = False
    save()
    sys.exit(0)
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
if os.environ.get("FAKE_MAVEN_FAIL") == "1":
    print("SYNTHETIC_MAVEN_FAILURE", file=sys.stderr)
    sys.exit(19)
print("SYNTHETIC_MAVEN_ENV_VERIFIED")
"""


class CloudTestDatabaseIsolation(unittest.TestCase):
    def invoke(self, script: str, flags: dict | None = None):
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
            subprocess.run(["git", "init", "-q", str(root)],
                           check=True, capture_output=True, text=True)
            log = root / "docker-invocations.jsonl"
            state_file = root / "fake-docker-state.json"
            env = dict(os.environ)
            env["PATH"] = str(root / "bin") + os.pathsep + env.get("PATH", "")
            env["FAKE_DOCKER_LOG"] = str(log)
            env["FAKE_DOCKER_STATE"] = str(state_file)
            for key in ("TEST_DB_URL", "TEST_DB_MAINTENANCE_URL",
                        "TEST_DB_USERNAME", "TEST_DB_PASSWORD",
                        "DB_URL", "DB_USERNAME", "DB_PASSWORD"):
                env.pop(key, None)
            env.update(flags or {})
            result = subprocess.run(
                ["bash", "scripts/codex_cloud/verify.sh", "backend"],
                cwd=root, env=env, capture_output=True, text=True, timeout=30,
            )
            calls = [json.loads(line) for line in log.read_text().splitlines()]
            state = json.loads(state_file.read_text()) if state_file.exists() else {}
            return result, calls, state

    def test_success_uses_tmpfs_and_removes_owned_container(self):
        result, calls, state = self.invoke(SCRIPT.read_text(encoding="utf-8"))
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("SYNTHETIC_MAVEN_ENV_VERIFIED", result.stdout)
        self.assertIn("run", [x[0] for x in calls])
        self.assertIn("rm", [x[0] for x in calls])
        self.assertFalse(state["exists"])

    def test_maven_failure_still_removes_owned_container(self):
        result, calls, state = self.invoke(
            SCRIPT.read_text(encoding="utf-8"), {"FAKE_MAVEN_FAIL": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("SYNTHETIC_MAVEN_FAILURE", result.stderr)
        self.assertIn("rm", [x[0] for x in calls])
        self.assertFalse(state["exists"])

    def test_run_failed_after_resource_creation_is_recovered_by_label(self):
        result, calls, state = self.invoke(
            SCRIPT.read_text(encoding="utf-8"), {"FAKE_RUN_FAIL": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("rm", [x[0] for x in calls])
        self.assertFalse(state["exists"])

    def test_wrong_mount_is_rejected_and_cleaned(self):
        result, calls, state = self.invoke(
            SCRIPT.read_text(encoding="utf-8"), {"FAKE_MOUNT": "volume"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("not tmpfs", result.stderr)
        self.assertFalse(state["exists"])

    def test_rm_error_fails_closed(self):
        result, calls, state = self.invoke(
            SCRIPT.read_text(encoding="utf-8"), {"FAKE_RM_FAIL": "1"})
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("CLEANUP_FAILED", result.stderr)
        self.assertTrue(state["exists"])

    def test_mutation_removing_test_url_fails_and_cleans(self):
        original = SCRIPT.read_text(encoding="utf-8")
        needle = 'TEST_DB_URL="$test_db_url" ' + chr(92)
        self.assertIn(needle, original)
        result, calls, state = self.invoke(original.replace(needle, "", 1))
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("UNSAFE_TEST_DB_ENV: TEST_DB_URL", result.stderr)
        self.assertIn("rm", [x[0] for x in calls])
        self.assertFalse(state["exists"])


if __name__ == "__main__":
    unittest.main()
