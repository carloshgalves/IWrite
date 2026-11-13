import json
import os
from pathlib import Path
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[2]


class BetaTopologyTest(unittest.TestCase):
    def test_only_application_joins_publication_network(self):
        env = {**os.environ, "IWRITE_BETA_INSTANCE": "synthetic", "IWRITE_BETA_DB_NAME": "beta",
               "IWRITE_BETA_DB_USER": "beta_test", "IWRITE_BETA_DB_PASSWORD": "synthetic-password",
               "IWRITE_BETA_IMAGE": "example.invalid/app@sha256:" + "a" * 64,
               "IWRITE_BETA_ORIGIN": "https://beta.example.test", "IWRITE_BETA_APP_PORT": "18080"}
        config = json.loads(subprocess.check_output(["docker", "compose", "-f", str(ROOT / "docker-compose.beta.yml"),
                                                     "config", "--format", "json"], env=env))
        self.assertEqual(set(config["services"]["db"]["networks"]), {"private"})
        self.assertEqual(set(config["services"]["app"]["networks"]), {"private", "edge"})
        self.assertTrue(config["networks"]["private"]["internal"])
        self.assertFalse(config["networks"]["edge"].get("internal", False))
        self.assertNotIn("ports", config["services"]["db"])
        self.assertEqual(config["services"]["app"]["environment"]["SERVER_ADDRESS"], "127.0.0.1")
        self.assertEqual(config["services"]["app"]["ports"][0]["host_ip"], "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
