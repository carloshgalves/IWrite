import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import importlib.util

SPEC = importlib.util.spec_from_file_location(
    "orchestrate", Path(__file__).with_name("orchestrate.py"))
mod = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mod)

def issue(n, *labels, title="Narrow task"):
    return {"number": n, "title": title, "body": "", "labels": [{"name": x} for x in labels]}

class RoutingTests(unittest.TestCase):
    def test_model_routing_and_budgets(self):
        self.assertEqual(mod.ROUTES["implement"][:2], ("gpt-6.1-sol", "high"))
        self.assertEqual(mod.ROUTES["remediate"][:2], ("gpt-6.1-sol", "high"))
        self.assertEqual(mod.ROUTES["tests"][:2], ("gpt-6.1-sol", "medium"))
        self.assertEqual(mod.ROUTES["closure"][:2], ("gpt-6.1-sol", "medium"))
        self.assertEqual(mod.ROUTES["report"][:2], ("gpt-6-luna", "medium"))
        self.assertEqual(mod.ROUTES["escalate"][:2], ("gpt-6-astra", "high"))
        self.assertEqual(mod.MAX_REVIEW_CYCLES, 2)
        self.assertLessEqual(mod.ROUTES["escalate"][2], 480)

    def test_resumable_pr_first_and_priority(self):
        issues = [issue(10, "status:ready", "priority:P0"),
                  issue(20, "status:in-progress", "priority:P0")]
        prs = [{"number": 32, "headRefName": "feat/20-current", "body": "",
                "isDraft": True}]
        picked, pr = mod.pick_issue(issues, prs)
        self.assertEqual((picked["number"], pr["number"]), (20, 32))

    def test_does_not_take_epics_or_blocked(self):
        ready = issue(5, "status:ready", "priority:P1")
        picked, _ = mod.pick_issue([
            issue(3, "status:ready", "priority:P0", "type:epic"),
            issue(4, "status:ready", "priority:P0", "status:blocked"), ready], [])
        self.assertEqual(picked, ready)

    def test_no_ready_ticket_fails_closed(self):
        with self.assertRaisesRegex(RuntimeError, "No ready"):
            mod.pick_issue([issue(10, "priority:P0")], [])

    def test_dependency_parses_only_declared_blocker_line(self):
        self.assertEqual(mod.blocked_dependencies(
            "Parent: #274\nBlocked by: #275, #278\nSee also #292"), [275, 278])

    def test_scope_cannot_overwrite_other_identity(self):
        prs = [{"number": 294, "headRefName": "feat/278-draft-recovery",
                "body": "Part of #274", "isDraft": True}]
        self.assertEqual(mod.linked_pr(278, prs)["number"], 294)
        self.assertIsNone(mod.linked_pr(274, prs))

    def test_sensitive_paths_refused_before_stage(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            with patch.object(mod.subprocess, "run") as run:
                run.return_value.stdout = b"?? .env\0"
                with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                    mod.safe_changes(root)
                run.return_value.stdout = b"?? .github/workflows/evil.yml\0"
                with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                    mod.safe_changes(root)
                run.return_value.stdout = b" M AGENTS.md\0"
                with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                    mod.safe_changes(root)

    def test_tests_must_report_real_evidence(self):
        self.assertEqual(mod.TESTS_SCHEMA["properties"]["result"]["enum"],
                         ["PASS", "FAIL", "NOT_RUN"])

    def test_closure_uses_known_findings_not_a_reinvented_spec(self):
        msg = mod.prompt("closure", issue(278), None, Path("/tmp/log"),
                         ["HIGH: stale 401 wipes account B drafts"])
        self.assertIn("stale 401 wipes account B drafts", msg)

    def test_ticket_and_review_contracts(self):
        self.assertEqual(mod.TICKET_SCHEMA["properties"]["decision"]["enum"],
                         ["READY", "SPLIT", "BLOCKED"])
        self.assertIn("BLOCKED", mod.REVIEW_SCHEMA["properties"]["verdict"]["enum"])

    def test_prompts_prohibit_merging_and_recursive_calls(self):
        sample = issue(278, "status:ready")
        message = mod.prompt("implement", sample, None, Path("/tmp/evidence"))
        self.assertIn("Never merge", message)
        self.assertIn("Do not invoke the orchestrator recursively", message)
        self.assertIn("Do not run git commit/push", message)

if __name__ == "__main__":
    unittest.main()
