"""Regression checks for disposable PostgreSQL validation guard (no Docker required)."""
from pathlib import Path
import os
import subprocess
import unittest


SCRIPT = Path(__file__).resolve().parents[1] / "testing" / "verify-owner-offline-db.sh"


class DisposablePostgresSafetyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = SCRIPT.read_text(encoding="utf-8")

    def test_bash_syntax(self):
        result = subprocess.run(["bash", "-n", str(SCRIPT)],
                                text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def check_mounts(self, *, tmpfs="yes", mounts="", inspect_error=False):
        # Only extract the safety function: never execute the actual test
        # runner, call a real Docker daemon or create host resources.
        start = self.source.index("verify_temporary_postgres_mounts() {")
        stop = self.source.index("\n}\n", start) + 2
        function = self.source[start:stop]
        script = (
            "set -euo pipefail\n"
            "docker() {\n"
            "  if [[ \"$*\" == *HostConfig.Tmpfs* ]]; then\n"
            "    [[ \"$FAKE_INSPECT_ERROR\" != 1 ]] || return 17\n"
            "    printf '%s' \"$FAKE_TMPFS\"\n"
            "  elif [[ \"$*\" == *.Mounts* ]]; then\n"
            "    [[ \"$FAKE_INSPECT_ERROR\" != 1 ]] || return 17\n"
            "    printf '%s' \"$FAKE_MOUNTS\"\n"
            "  else return 99; fi\n"
            "}\n"
            + function
            + "\nverify_temporary_postgres_mounts synthetic-id\n"
        )
        env = dict(os.environ, FAKE_TMPFS=tmpfs, FAKE_MOUNTS=mounts,
                   FAKE_INSPECT_ERROR="1" if inspect_error else "0")
        return subprocess.run(["bash", "-c", script], env=env,
                              text=True, capture_output=True)

    def test_accepts_real_tmpfs_config_even_when_mounts_is_empty(self):
        self.assertEqual(self.check_mounts(tmpfs="yes", mounts="").returncode, 0)

    def test_accepts_tmpfs_entry_if_docker_lists_it(self):
        self.assertEqual(self.check_mounts(
            tmpfs="yes", mounts="tmpfs:/var/lib/postgresql/data ").returncode, 0)

    def test_rejects_missing_tmpfs_config(self):
        self.assertNotEqual(self.check_mounts(tmpfs="", mounts="").returncode, 0)

    def test_rejects_persistent_or_bind_mount(self):
        for mount in ("volume:/var/lib/postgresql/data ",
                      "bind:/var/lib/postgresql/data ",
                      "tmpfs:/var/lib/postgresql/data volume:/extra "):
            with self.subTest(mount=mount):
                self.assertNotEqual(self.check_mounts(
                    tmpfs="yes", mounts=mount).returncode, 0)

    def test_inspect_failure_is_not_mistaken_for_pass(self):
        self.assertNotEqual(self.check_mounts(inspect_error=True).returncode, 0)

    def test_run_is_nonpersistent_and_has_trap_before_resource_creation(self):
        source = self.source
        self.assertLess(source.index("trap cleanup EXIT"),
                        source.index('container_id="$(docker run'))
        self.assertIn("--pull=never", source)
        self.assertIn("--tmpfs /var/lib/postgresql/data:rw,size=512m", source)
        self.assertIn("-p 127.0.0.1::5432", source)
        self.assertIn("docker rm -fv $ids", source)
        self.assertIn("cleanup_failed=1", source)
        self.assertIn('run_id="$(date -u +%Y%m%dT%H%M%SZ)-$BASHPID-$RANDOM"', source)
        self.assertIn('export TEST_DB_MAINTENANCE_URL=', source)
        self.assertNotIn("docker system prune", source)

    def test_full_backend_suite_requires_explicit_scope(self):
        self.assertIn('${IWRITE_TEST_BACKEND_SCOPE:-owner-matrix}', self.source)
        self.assertIn('all) ./mvnw -s .mvn/local-settings.xml test', self.source)


if __name__ == "__main__":
    unittest.main()
