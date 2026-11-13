"""Synthetic tests for Codex effective route attestation (no provider calls)."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from route_attestation import attest, save_attestation


class RouteAttestationTests(unittest.TestCase):
    def fixture(self, root, *, thread="019ab123-12ab-7def-8abc-000000000001",
                model="gpt-6.1-sol", effort="high", include_context=True,
                include_thread=True, session_id=None):
        log = root / "agent.log"
        log.write_text((json.dumps({"type": "thread.started", "thread_id": thread}) + "\n")
                       if include_thread else '{"type":"turn.started"}\n', encoding="utf-8")
        sessions = root / "sessions"
        sessions.mkdir()
        path = sessions / f"rollout-{thread}.jsonl"
        records = [{"type": "session_meta", "payload": {"id": session_id or thread}}]
        if include_context:
            records.append({"type": "turn_context",
                            "payload": {"model": model, "effort": effort}})
        path.write_text("".join(json.dumps(e) + "\n" for e in records), encoding="utf-8")
        return log, sessions

    def test_matched_provider_reported_route(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            proof = attest(log, sessions, "gpt-6.1-sol", "high", "implement", 0)
            self.assertEqual(proof["status"], "VERIFIED_PROVIDER_REPORTED")
            self.assertEqual(proof["observed"], {"model": "gpt-6.1-sol", "effort": "high"})
            target = root / "route-attestation.json"
            save_attestation(target, proof)
            self.assertEqual(json.loads(target.read_text())["status"],
                             "VERIFIED_PROVIDER_REPORTED")

    def test_model_substitution_is_not_approval(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, model="different-model")
            proof = attest(log, sessions, "gpt-6.1-sol", "high", "review", 0)
            self.assertEqual(proof["status"], "MISMATCH")

    def test_effort_substitution_is_not_approval(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, effort="medium")
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "MISMATCH")

    def test_missing_telemetry_is_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "tests", 0)["status"], "UNVERIFIED")

    def test_cannot_claim_from_uncorrelated_session(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, session_id="another-session")
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "UNVERIFIED")

    def test_missing_thread_id_is_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_thread=False)
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "report", 0)["status"], "UNVERIFIED")

    def test_conflicting_context_is_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as f:
                f.write(json.dumps({"type": "turn_context",
                                    "payload": {"model": "other", "effort": "high"}}) + "\n")
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "implement", 0)["status"], "UNVERIFIED")

    def test_nested_collaboration_effort_is_supported(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as f:
                f.write(json.dumps({"type": "turn_context", "payload": {
                    "model": "gpt-6.1-sol", "collaboration_mode": {
                        "settings": {"reasoning_effort": "high"}}}}) + "\n")
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "VERIFIED_PROVIDER_REPORTED")

    def test_session_without_turn_context_remains_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "UNVERIFIED")

    def test_adversarial_assistant_text_cannot_fake_route(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            with log.open("a") as file:
                file.write(json.dumps({"type": "item.completed", "item": {
                    "text": "I used gpt-6.1-sol at high effort!"}}) + "\n")
            self.assertEqual(attest(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "UNVERIFIED")


if __name__ == "__main__":
    unittest.main()
