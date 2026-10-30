"""Fake GitHub provider verifies conditional merge semantics without network."""
import unittest

from scripts.codex_autopilot_merge import MergeBlocked, merge_verified
from scripts.test_codex_autopilot_gate import state


class FakeGitHub:
    def __init__(self):
        self.head = "a" * 40
        self.draft = False
        self.calls = []
        self.move_just_before_merge = False

    def get_pr_info(self, **kwargs):
        self.calls.append(("get", kwargs))
        return {"head_sha": self.head, "base": "master", "merged": False,
                "draft": self.draft, "mergeable": True}

    def merge_pull_request(self, **kwargs):
        self.calls.append(("merge", kwargs))
        if self.move_just_before_merge:
            self.head = "b" * 40
        if kwargs.get("expected_head_sha") != self.head:
            raise MergeBlocked("GitHub rejected stale expected_head_sha")
        if kwargs.get("merge_method") != "merge":
            raise MergeBlocked("Only merge commit allowed")
        return {"merged": True, "sha": self.head}


class AtomicMergeContract(unittest.TestCase):
    def test_calls_merge_with_exact_validated_head(self):
        api = FakeGitHub()
        result = merge_verified(state(), api)
        self.assertTrue(result["merged"])
        self.assertEqual(api.calls[-1][1]["expected_head_sha"], "a" * 40)
        self.assertEqual(api.calls[-1][1]["merge_method"], "merge")

    def test_pr_head_changed_before_last_fetch(self):
        api = FakeGitHub()
        api.head = "b" * 40
        with self.assertRaises(MergeBlocked):
            merge_verified(state(), api)
        self.assertFalse(any(x[0] == "merge" for x in api.calls))

    def test_pr_head_changes_after_fetch_before_mutation(self):
        api = FakeGitHub()
        api.move_just_before_merge = True
        with self.assertRaisesRegex(MergeBlocked, "stale expected_head_sha"):
            merge_verified(state(), api)
        self.assertEqual(api.calls[-1][1]["expected_head_sha"], "a" * 40)

    def test_draft_pr_blocks_without_merge(self):
        api = FakeGitHub()
        api.draft = True
        with self.assertRaises(MergeBlocked):
            merge_verified(state(), api)
        self.assertFalse(any(x[0] == "merge" for x in api.calls))

    def test_open_finding_never_calls_provider(self):
        api = FakeGitHub()
        snapshot = state()
        snapshot["review"]["findings"] = [{"status": "OPEN", "severity": "LOW"}]
        with self.assertRaises(MergeBlocked):
            merge_verified(snapshot, api)
        self.assertEqual(api.calls, [])

    def test_no_protection_proof_never_calls_provider(self):
        api = FakeGitHub()
        snapshot = state()
        snapshot["branch_protection_ok"] = False
        with self.assertRaises(MergeBlocked):
            merge_verified(snapshot, api)
        self.assertEqual(api.calls, [])


if __name__ == "__main__":
    unittest.main()
