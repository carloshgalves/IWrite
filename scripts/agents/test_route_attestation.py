"""Synthetic tests for Codex effective route attestation (no provider calls)."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from route_attestation import MAX_EVIDENCE_BYTES, attest, save_attestation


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
        records = [{"type": "session_meta", "payload": {
            "id": session_id or thread, "cwd": str(root)}}]
        if include_context:
            records.append({"type": "turn_context",
                            "payload": {"model": model, "effort": effort}})
        path.write_text("".join(json.dumps(e) + "\n" for e in records), encoding="utf-8")
        return log, sessions

    def check(self, log, sessions, model, effort, phase, exit_code=0):
        return attest(log, sessions, model, effort, phase, exit_code,
                      started_ns=0, cwd=log.parent)

    def test_matched_provider_reported_route(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            proof = self.check(log, sessions, "gpt-6.1-sol", "high", "implement", 0)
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
            proof = self.check(log, sessions, "gpt-6.1-sol", "high", "review", 0)
            self.assertEqual(proof["status"], "MISMATCH")

    def test_effort_substitution_is_not_approval(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, effort="medium")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "MISMATCH")

    def test_missing_telemetry_is_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "tests", 0)["status"], "UNVERIFIED")

    def test_cannot_claim_from_uncorrelated_session(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, session_id="another-session")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "UNVERIFIED")

    def test_missing_thread_id_is_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_thread=False)
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "report", 0)["status"], "UNVERIFIED")

    def test_conflicting_context_is_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as f:
                f.write(json.dumps({"type": "turn_context",
                                    "payload": {"model": "other", "effort": "high"}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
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
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "VERIFIED_PROVIDER_REPORTED")

    def test_session_without_turn_context_remains_unverified(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "UNVERIFIED")

    def test_corrupt_session_tail_cannot_hide_after_a_valid_context(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            with next(sessions.glob("*.jsonl")).open("a") as file:
                file.write('BROKEN_JSON\n')
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_incomplete_conflicting_context_invalidates_prior_match(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            with next(sessions.glob("*.jsonl")).open("a") as file:
                file.write(json.dumps({"type": "turn_context", "payload": {
                    "model": "unexpected-model"}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_session_with_wrong_worktree_is_not_accepted(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            entry = next(sessions.glob("*.jsonl"))
            records = [json.loads(line) for line in entry.read_text().splitlines()]
            records[0]["payload"]["cwd"] = str(root / "somewhere-else")
            entry.write_text("".join(json.dumps(row) + "\n" for row in records))
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_old_session_cannot_attest_new_attempt(self):
        import os
        import time
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            past = time.time() - 60
            session = next(sessions.glob("*.jsonl"))
            os.utime(session, (past, past))
            proof = attest(log, sessions, "gpt-6.1-sol", "high", "report", 0,
                           started_ns=time.time_ns(), cwd=root)
            self.assertEqual(proof["status"], "UNVERIFIED")

    def test_duplicate_session_rollouts_are_ambiguous(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            old = next(sessions.glob("*.jsonl"))
            duplicate = sessions / ("extra-" + old.name)
            duplicate.write_text(old.read_text())
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_corrupt_stdout_is_not_mistaken_for_authentic_codex_events(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            with log.open("a") as file:
                file.write("not-a-JSON-event\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "report")["status"], "UNVERIFIED")

    def test_non_uuid_thread_id_is_not_trusted(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, thread="----------------------------")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "report")["status"], "UNVERIFIED")

    def test_missing_cwd_is_not_a_fresh_correlated_session(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            session = next(sessions.glob("*.jsonl"))
            rows = [json.loads(line) for line in session.read_text().splitlines()]
            rows[0]["payload"].pop("cwd")
            session.write_text("".join(json.dumps(row) + "\n" for row in rows))
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "report")["status"], "UNVERIFIED")

    def test_conflicting_effort_sources_do_not_claim_a_route(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as file:
                file.write(json.dumps({"type": "turn_context", "payload": {
                    "model": "gpt-6.1-sol", "effort": "high",
                    "collaboration_mode": {"settings": {
                        "reasoning_effort": "low"}}}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_second_session_header_invalidates_provenance(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as file:
                file.write(json.dumps({"type": "session_meta", "payload": {
                    "id": "019ab123-12ab-7def-8abc-000000000002",
                    "cwd": str(root)}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_oversize_session_fails_closed_without_parsing_it(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            path = next(sessions.glob("*.jsonl"))
            with path.open("ab") as stream:
                stream.truncate(MAX_EVIDENCE_BYTES + 1)
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_oversize_json_stdout_fails_closed_without_parsing_it(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            with log.open("ab") as stream:
                stream.truncate(MAX_EVIDENCE_BYTES + 1)
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_malformed_collaboration_metadata_is_not_ignored(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as file:
                file.write(json.dumps({"type": "turn_context", "payload": {
                    "model": "gpt-6.1-sol", "effort": "high",
                    "collaboration_mode": "not-a-dict"}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_malformed_nested_settings_is_not_ignored(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            session = next(sessions.glob("*.jsonl"))
            with session.open("a") as file:
                file.write(json.dumps({"type": "turn_context", "payload": {
                    "model": "gpt-6.1-sol", "effort": "high",
                    "collaboration_mode": {"settings": ["invalid"]}}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "review")["status"], "UNVERIFIED")

    def test_recursive_cwd_symlink_cannot_crash_receipt_generation(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root)
            loop = root / "loop"
            loop.symlink_to("loop")
            session = next(sessions.glob("*.jsonl"))
            rows = [json.loads(line) for line in session.read_text().splitlines()]
            rows[0]["payload"]["cwd"] = str(loop)
            session.write_text("".join(json.dumps(row) + "\n" for row in rows))
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                        "report")["status"], "UNVERIFIED")

    def test_adversarial_assistant_text_cannot_fake_route(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            log, sessions = self.fixture(root, include_context=False)
            with log.open("a") as file:
                file.write(json.dumps({"type": "item.completed", "item": {
                    "text": "I used gpt-6.1-sol at high effort!"}}) + "\n")
            self.assertEqual(self.check(log, sessions, "gpt-6.1-sol", "high",
                                    "review", 0)["status"], "UNVERIFIED")


if __name__ == "__main__":
    unittest.main()
