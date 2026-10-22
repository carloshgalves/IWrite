import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock


SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "cloud-agent-freellmapi-236.py"


class CloudFreeApiProvisioningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        patch = mock.patch.dict(os.environ, {
            "RUNNER_TEMP": self.temp.name,
            "GROQ_API_KEY": "gsk_fake_unit_test_value",
            "GOOGLE_GENERATIVE_AI_API_KEY": "fake_google_unit_test_value",
        })
        patch.start()
        self.addCleanup(patch.stop)
        spec = importlib.util.spec_from_file_location("cloud_freeapi236_test_module", SCRIPT)
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)

    def test_bootstrap_creates_private_config_without_logging_credentials(self):
        with mock.patch("builtins.print") as output:
            self.module.build()
        base = Path(self.temp.name) / "iwrite-freeapi-236"
        config = base / "config.json"
        obj = json.loads(config.read_text())
        self.assertEqual({k["platform"] for k in obj["keys"]}, {"groq", "google"})
        self.assertEqual(obj["admin"]["email"], "issue236@localhost.test")
        self.assertEqual(len((base / "encryption.key").read_text()), 64)
        self.assertEqual(config.stat().st_mode & 0o777, 0o600)
        self.assertEqual(base.stat().st_mode & 0o777, 0o700)
        logged = repr(output.call_args_list)
        self.assertNotIn("gsk_fake_unit_test_value", logged)
        self.assertNotIn("fake_google_unit_test_value", logged)

    def test_refuses_to_start_without_provider_secrets(self):
        with mock.patch.dict(os.environ, {
            "GROQ_API_KEY": "", "GOOGLE_GENERATIVE_AI_API_KEY": ""
        }):
            with self.assertRaisesRegex(RuntimeError, "No GROQ_API_KEY"):
                self.module.build()

    def test_ready_gets_unified_key_from_authenticated_local_dashboard(self):
        self.module.build()
        def response(path, **kwargs):
            if path == "/api/ping":
                return {"status": "ok"}
            if path == "/api/auth/login":
                self.assertEqual(kwargs["payload"]["email"], "issue236@localhost.test")
                return {"token": "fake_session"}
            if path == "/api/settings/api-key":
                self.assertEqual(kwargs["token"], "fake_session")
                return {"apiKey": "freellmapi-fake-unified-test-key"}
            if path.startswith("/v1/models"):
                return {"data": [{"id": "auto"}, {"id": "gemini-3.8-flash"}]}
            raise AssertionError(path)
        with mock.patch.object(self.module, "request", side_effect=response):
            self.module.ready()
        path = Path(self.temp.name) / "iwrite-freeapi-236" / "unified.key"
        self.assertEqual(path.read_text(), "freellmapi-fake-unified-test-key")
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)


if __name__ == "__main__":
    unittest.main()
