import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).with_name("bootstrap.py")


class BootstrapTests(unittest.TestCase):
    def run_bootstrap(self, **updates):
        env = dict(os.environ, BASE_SHA="a" * 40, HEAD_SHA="b" * 40,
                   WORKFLOW_SHA="c" * 40, RUN_SHA="c" * 40,
                   RUN_REF="refs/heads/master",
                   WORKFLOW_REF="owner/repo/.github/workflows/dependency-diff.yml@refs/heads/master")
        env.update(updates)
        return subprocess.run([sys.executable, str(SCRIPT)], env=env, capture_output=True, text=True)

    def test_valid_request_fails_closed(self):
        self.assertEqual(self.run_bootstrap().returncode, 1)

    def test_wrong_ref_and_revision_rejected(self):
        self.assertEqual(self.run_bootstrap(RUN_REF="refs/heads/attacker").returncode, 2)
        self.assertEqual(self.run_bootstrap(WORKFLOW_SHA="d" * 40).returncode, 2)
        self.assertEqual(self.run_bootstrap(WORKFLOW_REF="attacker").returncode, 2)

    def test_inputs_are_full_literal_shas(self):
        for value in ("main", "a" * 39, "a" * 40 + "$(touch pwn)", "A" * 40):
            self.assertEqual(self.run_bootstrap(HEAD_SHA=value).returncode, 2)

    def test_adversarial_files_not_executed(self):
        with tempfile.TemporaryDirectory() as directory:
            marker = Path(directory) / "executed"
            (Path(directory) / "compare.py").write_text(f"open({str(marker)!r}, 'w').close()")
            result = subprocess.run([sys.executable, str(SCRIPT)], cwd=directory,
                env=dict(os.environ, BASE_SHA="a" * 40, HEAD_SHA="b" * 40,
                         WORKFLOW_SHA="c" * 40, RUN_SHA="c" * 40,
                         RUN_REF="refs/heads/master", WORKFLOW_REF="x/.github/workflows/dependency-diff.yml@refs/heads/master"),
                capture_output=True)
            self.assertEqual(result.returncode, 1)
            self.assertFalse(marker.exists())


if __name__ == "__main__":
    unittest.main()
