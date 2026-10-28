"""Safety regression tests for the review-only orchestrator path."""
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
import unittest

import orchestrate_review as review


def details(root, *, sha="a" * 40):
    return (
        {"number": 304, "title": "Owner offline", "body": "Parent: #111", "state": "OPEN"},
        {"number": 307, "headRefName": "agent/orchestrate/issue-304",
         "headRefOid": sha, "state": "OPEN", "isDraft": True, "baseRefName": "master"},
        root / ".worktrees" / "orchestrate-304", sha,
    )


class ReviewOnlyTests(unittest.TestCase):
    def test_target_must_match_existing_draft_and_head(self):
        with TemporaryDirectory() as td:
            root = Path(td)
            original_issue, original_pr, wt, sha = details(root)
            def gh(_root, args):
                return original_issue if args[0] == "issue" else original_pr
            with patch.object(review, "gh_json_at", side_effect=gh), \
                 patch.object(review.engine, "find_worktree", return_value=wt), \
                 patch.object(review.engine, "safe_changes", return_value=[]), \
                 patch.object(review.engine, "git", return_value=sha):
                issue, pr, worktree, got = review.validate_review_target(root, 304, 307)
                self.assertEqual((issue, pr, worktree, got), (original_issue, original_pr, wt, sha))
                for update in [
                    {"isDraft": False}, {"headRefOid": "not-a-sha"}, {"baseRefName": "other"},
                    {"headRefName": "ci/304"}, {"state": "CLOSED"},
                ]:
                    with self.subTest(update=update):
                        with patch.object(review, "gh_json_at", side_effect=lambda _r, a: (
                            original_issue if a[0] == "issue" else original_pr | update)):
                            with self.assertRaises(RuntimeError):
                                review.validate_review_target(root, 304, 307)

    def test_dirty_or_outdated_review_worktree_is_refused(self):
        with TemporaryDirectory() as td:
            root = Path(td)
            issue, pr, wt, sha = details(root)
            with patch.object(review, "gh_json_at", side_effect=lambda _r, a: issue if a[0] == "issue" else pr), \
                 patch.object(review.engine, "find_worktree", return_value=wt), \
                 patch.object(review.engine, "safe_changes", return_value=["unsafe"]) :
                with self.assertRaisesRegex(RuntimeError, "source changes"):
                    review.validate_review_target(root, 304, 307)
            with patch.object(review, "gh_json_at", side_effect=lambda _r, a: issue if a[0] == "issue" else pr), \
                 patch.object(review.engine, "find_worktree", return_value=wt), \
                 patch.object(review.engine, "safe_changes", return_value=[]), \
                 patch.object(review.engine, "git", return_value="b" * 40):
                with self.assertRaisesRegex(RuntimeError, "HEAD differs"):
                    review.validate_review_target(root, 304, 307)

    def test_dry_run_does_not_invoke_any_codex_or_comment(self):
        with TemporaryDirectory() as td:
            root = Path(td)
            target = details(root)
            with patch.object(review.engine, "repo_root", return_value=root), \
                 patch.object(review, "validate_review_target", return_value=target), \
                 patch.object(review.engine, "codex_run") as codex, \
                 patch.object(review.engine, "persist_review") as comment:
                status = review.run_review(SimpleNamespace(issue=304, pr=307, execute=False, retry_review=False))
                self.assertEqual(status, 0)
                codex.assert_not_called()
                comment.assert_not_called()
                self.assertFalse((root / "target").exists())

    def test_blocked_or_findings_not_a_release_pass(self):
        with TemporaryDirectory() as td:
            root = Path(td)
            issue, pr, wt, sha = details(root)
            args = SimpleNamespace(issue=304, pr=307, execute=True, retry_review=False)
            for verdict, findings in (("BLOCKED", []), ("FINDINGS", ["HIGH: no revalidation"])):
                with self.subTest(verdict=verdict), \
                     patch.object(review.engine, "repo_root", return_value=root), \
                     patch.object(review, "validate_review_target", return_value=(issue, pr, wt, sha)), \
                     patch.object(review.shutil, "which", return_value="/usr/bin/codex"), \
                     patch.object(review.engine, "codex_run", return_value={"verdict": verdict, "findings": findings}), \
                     patch.object(review.engine, "git", return_value=sha), \
                     patch.object(review.engine, "safe_changes", return_value=[]), \
                     patch.object(review, "gh_json_at", return_value={"headRefOid": sha, "isDraft": True}), \
                     patch.object(review.engine, "persist_review") as comment:
                    status = review.run_review(args)
                    self.assertEqual(status, 2)
                    comment.assert_called_once()
                    file = root / "target/model-orchestration/issue-304/adversarial" / sha / "review-result.json"
                    data = __import__("json").loads(file.read_text())
                    self.assertEqual(data["tests_gate"], "NOT_EVALUATED_IN_REVIEW_ONLY")
                    self.assertEqual(data["release_gate"], "HUMAN_APPROVAL_REQUIRED")
                    self.assertFalse((root / "target/model-orchestration/issue-111/state.json").exists())
                    file.unlink()

    def test_existing_findings_republish_without_repeating_codex_or_returning_pass(self):
        import json
        with TemporaryDirectory() as td:
            root = Path(td)
            issue, pr, wt, sha = details(root)
            saved = root / "target/model-orchestration/issue-304/adversarial" / sha / "review-result.json"
            saved.parent.mkdir(parents=True)
            saved.write_text(json.dumps({
                "kind": "READ_ONLY_ADVISORY", "head": sha,
                "verdict": "FINDINGS",
                "review": {"verdict": "FINDINGS", "findings": ["HIGH: case"]},
            }))
            with patch.object(review.engine, "repo_root", return_value=root), \
                 patch.object(review, "validate_review_target", return_value=(issue, pr, wt, sha)), \
                 patch.object(review.engine, "codex_run") as codex, \
                 patch.object(review.engine, "persist_review") as comment:
                status = review.run_review(
                    SimpleNamespace(issue=304, pr=307, execute=True, retry_review=False))
                self.assertEqual(status, 2)
                codex.assert_not_called()
                comment.assert_called_once()

    def test_no_automatic_remediation_tests_or_merge(self):
        source = Path(review.__file__).read_text()
        self.assertIn('engine.codex_run("review"', source)
        self.assertNotIn('engine.codex_run("remediate"', source)
        self.assertNotIn('engine.codex_run("tests"', source)
        self.assertNotIn('merge_pull_request', source)
        self.assertNotIn('docker run', source)
        self.assertIn('"review-only"', source)
        self.assertIn('release_gate": "HUMAN_APPROVAL_REQUIRED"', source)


if __name__ == "__main__":
    unittest.main()
