"""Regression guards for Issue #304 bounded remediation and fresh reviews."""
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
import unittest

import orchestrate_remediate as rem

HEAD = "a" * 40
ISSUE = {"number": 304, "title": "Owner offline", "body": "Parent: #111", "state": "OPEN"}
PR = {"number": 307, "headRefName": "agent/orchestrate/issue-304",
      "headRefOid": HEAD, "isDraft": True, "state": "OPEN", "baseRefName": "master"}
EXTERNAL = ("[High] src/main/java/com/iwrite/export/service/BookExportService.java:217 "
            "requireBookReadAccess allows EXPORT_MANUSCRIPT")
SCOPED = "[Medium] web/public/offline/vault.js:70 old tab overwrites new record"


def write_proof(root: Path, *, findings=None, verdict="FINDINGS"):
    if findings is None:
        findings = [EXTERNAL, SCOPED]
    path = root / "target/model-orchestration/issue-304/adversarial" / HEAD / "review-result.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({
        "kind": "READ_ONLY_ADVISORY", "issue": 304, "pr": 307,
        "head": HEAD, "verdict": verdict, "findings": findings,
        "review": {"verdict": verdict, "findings": findings},
    }))
    return path


class RemediationTests(unittest.TestCase):
    def test_precise_external_finding_cannot_hide_other_export_regressions(self):
        scoped, external = rem.partition_findings([
            EXTERNAL, SCOPED, "New offline export endpoint leaks scenes",
        ])
        self.assertEqual(external, [EXTERNAL])
        self.assertEqual(scoped, [SCOPED, "New offline export endpoint leaks scenes"])

    def test_export_authority_changes_forbidden_in_307(self):
        for file in ("src/main/java/com/iwrite/export/service/BookExportService.java",
                     "src/test/java/com/iwrite/export/BookExportTest.java",
                     "web/src/features/export/index.ts"):
            with self.subTest(file=file), self.assertRaisesRegex(RuntimeError, "208"):
                rem.ensure_no_export_changes([file])
        rem.ensure_no_export_changes(["web/public/offline/vault.js"])

    def test_review_proof_requires_exact_head_and_identity(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            file = write_proof(root)
            self.assertEqual(rem.read_advisory(root, 304, 307, HEAD)["verdict"], "FINDINGS")
            with self.assertRaisesRegex(RuntimeError, "Missing independent"):
                rem.read_advisory(root, 304, 307, "b" * 40)
            value = json.loads(file.read_text())
            value["head"] = "b" * 40
            file.write_text(json.dumps(value))
            with self.assertRaisesRegex(RuntimeError, "identity"):
                rem.read_advisory(root, 304, 307, HEAD)

    def test_dry_run_no_agent_or_write(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_proof(root)
            wt = root / ".worktrees/orchestrate-304"
            args = SimpleNamespace(issue=304, pr=307, max_cycles=3, execute=False)
            with patch.object(rem.engine, "repo_root", return_value=root), \
                 patch.object(rem.advisory, "validate_review_target",
                              return_value=(ISSUE, PR, wt, HEAD)), \
                 patch.object(rem, "validate_issue208"), \
                 patch.object(rem.engine, "codex_run") as model, \
                 patch.object(rem, "run_checked_tests") as checks:
                self.assertEqual(rem.run(args), 0)
                model.assert_not_called()
                checks.assert_not_called()
                self.assertFalse((root / "target/model-orchestration/issue-304/remediation").exists())

    def test_external_only_is_owner_scope_clean_not_global_release(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_proof(root, findings=[EXTERNAL])
            wt = root / ".worktrees/orchestrate-304"
            args = SimpleNamespace(issue=304, pr=307, max_cycles=3, execute=True)
            with patch.object(rem.engine, "repo_root", return_value=root), \
                 patch.object(rem.advisory, "validate_review_target",
                              return_value=(ISSUE, PR, wt, HEAD)), \
                 patch.object(rem, "validate_issue208"), \
                 patch.object(rem.shutil, "which", return_value="/usr/bin/codex"), \
                 patch.object(rem.engine, "codex_run") as model:
                self.assertEqual(rem.run(args), 0)
                model.assert_not_called()
            file = root / "target/model-orchestration/issue-304/remediation/pr-307-state.json"
            state = json.loads(file.read_text())
            self.assertEqual(state["phase"], "OWNER_SCOPE_CLEAN")
            self.assertEqual(state["release_gate"], "HUMAN_APPROVAL_REQUIRED")
            self.assertEqual(state["external_issue"], 208)
            self.assertFalse((root / "target/model-orchestration/issue-111/state.json").exists())
            self.assertFalse((file.parent / "pr-307.lock").exists())

    def test_blocked_review_fails_closed(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_proof(root, findings=[], verdict="BLOCKED")
            wt = root / ".worktrees/orchestrate-304"
            args = SimpleNamespace(issue=304, pr=307, max_cycles=3, execute=True)
            with patch.object(rem.engine, "repo_root", return_value=root), \
                 patch.object(rem.advisory, "validate_review_target",
                              return_value=(ISSUE, PR, wt, HEAD)), \
                 patch.object(rem, "validate_issue208"), \
                 patch.object(rem.shutil, "which", return_value="/usr/bin/codex"), \
                 patch.object(rem.engine, "codex_run") as model:
                self.assertEqual(rem.run(args), 2)
                model.assert_not_called()
            state = json.loads((root / "target/model-orchestration/issue-304/remediation/pr-307-state.json").read_text())
            self.assertEqual(state["phase"], "BLOCKED_REVIEW")

    def test_global_bounded_cycle_budget(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_proof(root)
            wt = root / ".worktrees/orchestrate-304"
            folder = root / "target/model-orchestration/issue-304/remediation"
            folder.mkdir(parents=True)
            file = folder / "pr-307-state.json"
            file.write_text(json.dumps({"kind": "REMEDIATION_ONLY",
                "issue": 304, "pr": 307, "head": HEAD, "phase": "READY", "rounds": 6}))
            args = SimpleNamespace(issue=304, pr=307, max_cycles=3, execute=True)
            with patch.object(rem.engine, "repo_root", return_value=root), \
                 patch.object(rem.advisory, "validate_review_target",
                              return_value=(ISSUE, PR, wt, HEAD)), \
                 patch.object(rem, "validate_issue208"), \
                 patch.object(rem.shutil, "which", return_value="/usr/bin/codex"), \
                 patch.object(rem.engine, "codex_run") as model:
                self.assertEqual(rem.run(args), 2)
                model.assert_not_called()
            self.assertEqual(json.loads(file.read_text())["phase"], "BLOCKED_MAX_CYCLES")
            args.max_cycles = 7
            with self.assertRaisesRegex(RuntimeError, "max-cycles"):
                rem.run(args)

    def test_wrong_issue_or_pr_is_refused_before_git(self):
        args = SimpleNamespace(issue=111, pr=307, max_cycles=1, execute=False)
        with patch.object(rem.engine, "repo_root") as git:
            with self.assertRaisesRegex(RuntimeError, "only to Issue #304"):
                rem.run(args)
            git.assert_not_called()

    def test_approved_option_b_is_binding_for_remediator_and_second_reviewer(self):
        instruction = rem.prompt_remediation(ISSUE, PR, Path("/tmp/evidence"),
                                             [SCOPED], [EXTERNAL])
        self.assertIn("OPTION B (Owner ONLY)", instruction)
        self.assertIn("browser/Service Worker restart", instruction)
        self.assertIn("best-effort persisted high-water clock", instruction)
        self.assertIn("Normal 73h expiry", instruction)
        self.assertIn("known 401/404 revocation", instruction)
        self.assertIn("#208", instruction)
        self.assertNotIn("Fail closed on an unresolved product/security choice", instruction)
        source = Path(rem.__file__).read_text()
        self.assertIn("PRODUCT DECISION APPROVED", source)
        self.assertIn("Issue #304 comment 6479041541", source)

    def test_no_docker_merge_deploy_or_parent_state_bypass(self):
        source = Path(rem.__file__).read_text()
        self.assertIn('engine.codex_run("remediate"', source)
        self.assertIn('engine.codex_run("review"', source)
        self.assertIn("engine.checkpoint(", source)
        self.assertNotIn("docker run", source)
        self.assertNotIn("merge_pull_request", source)
        self.assertNotIn("enable_auto_merge", source)
        self.assertIn("HUMAN_APPROVAL_REQUIRED", source)


if __name__ == "__main__":
    unittest.main()
