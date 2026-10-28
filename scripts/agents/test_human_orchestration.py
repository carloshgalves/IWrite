"""End-to-end synthetic policy-decision flow without live GitHub or Codex."""
import json
from argparse import Namespace
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import orchestrate as mod


class HumanDecisionFlowTests(unittest.TestCase):
    def _run(self, answer, *, pending_from_previous_run=False):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            if pending_from_previous_run:
                saved = root / "target/model-orchestration/issue-111/state.json"
                saved.parent.mkdir(parents=True, exist_ok=True)
                saved.write_text(json.dumps({
                    "parent": 111, "issue": 111, "completed": [],
                    "cycles": 0, "escalated": False,
                    "pending_human_decision": {
                        "issue": 111,
                        "question": "Por quanto tempo o usuário pode editar offline?",
                        "reason": "Authorization policy",
                    },
                }))
            item = {"number": 111, "title": "Offline Working Set", "body": "Spec",
                    "labels": [{"name": "status:ready"}, {"name": "priority:P1"}]}
            pr = {"number": 900, "title": "Draft", "body": "Fixes #111",
                  "headRefName": "agent/orchestrate/issue-111", "isDraft": True}
            events = []
            decisions_seen = []
            call_count = 0

            def fake_gh(argv):
                if argv[:2] == ["issue", "list"]:
                    return [item]
                if argv[:2] == ["pr", "list"]:
                    return []
                raise AssertionError(argv)

            def fake_codex(phase, instructions, *_args, **_kwargs):
                nonlocal call_count
                events.append(phase)
                if phase == "tickets":
                    call_count += 1
                    if call_count == 1 and not pending_from_previous_run:
                        return {"decision": "BLOCKED", "reason": "Authorization policy",
                                "question": "Por quanto tempo o usuário pode editar offline?",
                                "tickets": []}
                    decisions_seen.append(instructions)
                    return {"decision": "READY", "reason": "", "question": "",
                            "tickets": []}
                if phase == "preflight":
                    return {"result": "READY", "evidence": ["no mandatory Docker"],
                            "blocked_capabilities": []}
                if phase == "tests":
                    directory_line = instructions.split(
                        "VALIDATION_EVIDENCE_DIR=", 1)[1].splitlines()[0]
                    proof = Path(directory_line)
                    proof.mkdir(parents=True, exist_ok=True)
                    (proof / "unit.log").write_text("1 passed, exit 0")
                    return {"result": "PASS", "evidence": ["unit test exit 0"],
                            "executions": [{
                                "command": "python -m unittest",
                                "exit_code": 0,
                                "head": "exact111",
                                "scope": "unit",
                                "artifact": str((proof / "unit.log").relative_to(root)),
                            }]}
                if phase == "review":
                    return {"verdict": "PASS", "findings": [],
                            "escalation_reason": "", "affected_areas": []}
                return None

            args = Namespace(issue=111, execute=True, allow_astra_xhigh=False,
                             retry_blocked=False)
            with patch.object(mod, "repo_root", return_value=root), \
                 patch.object(mod, "gh_json", side_effect=fake_gh), \
                 patch.object(mod, "prepare_worktree",
                              return_value=(root, "agent/orchestrate/issue-111")), \
                 patch.object(mod, "safe_changes", return_value=[]), \
                 patch.object(mod, "git", return_value="exact111"), \
                 patch.object(mod, "checkpoint", return_value=False), \
                 patch.object(mod, "persist_review"), \
                 patch.object(mod, "command", return_value=""), \
                 patch.object(mod, "ensure_draft_pr", return_value=pr), \
                 patch.object(mod.shutil, "which", return_value="/usr/bin/codex"), \
                 patch.object(mod, "codex_run", side_effect=fake_codex), \
                 patch.object(mod, "prompt_human_decision", return_value=answer):
                if answer is None:
                    with self.assertRaisesRegex(RuntimeError, "decision remains pending"):
                        mod.run(args)
                    result = 2
                else:
                    result = mod.run(args)
            state = json.loads(
                (root / "target/model-orchestration/issue-111/state.json").read_text())
            return result, events, decisions_seen, state

    def test_operator_answer_is_bound_to_issue_and_work_continues(self):
        result, events, seen, state = self._run(
            "24 horas após login, somente edição local, sem IA ou colaboração")
        self.assertEqual(result, 0)
        self.assertEqual(events, [
            "tickets", "tickets", "implement", "preflight",
            "tests", "review", "report"])
        self.assertIn("24 horas após login", seen[0])
        self.assertEqual(state["human_decisions"][0]["issue"], 111)
        self.assertNotIn("pending_human_decision", state)
        self.assertEqual(state["result"], "READY_FOR_HUMAN_REVIEW")

    def test_saved_pending_question_is_asked_before_any_new_agent_call(self):
        result, events, seen, state = self._run(
            "Somente edição offline por 24 horas", pending_from_previous_run=True)
        self.assertEqual(result, 0)
        self.assertEqual(events, [
            "tickets", "implement", "preflight", "tests", "review", "report"])
        self.assertIn("Somente edição offline por 24 horas", seen[0])
        self.assertNotIn("pending_human_decision", state)

    def test_cancellation_preserves_question_and_stops_before_implementation(self):
        result, events, seen, state = self._run(None)
        self.assertEqual(result, 2)
        self.assertEqual(events, ["tickets"])
        self.assertEqual(seen, [])
        self.assertEqual(state["pending_human_decision"]["issue"], 111)
        self.assertEqual(state["completed"], [])


if __name__ == "__main__":
    unittest.main()
