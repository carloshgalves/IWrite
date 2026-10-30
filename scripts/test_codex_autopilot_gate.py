"""Synthetic, offline gate contract tests: not provider/scheduler integration tests."""
import unittest
from scripts.codex_autopilot_gate import evaluate


def state():
    sha = "a" * 40
    return {
        "repository": "carloshgalves/IWrite", "expected_repository": "carloshgalves/IWrite",
        "pr": {"number": 1, "base": "master", "head_sha": sha,
               "mergeable": True, "dependencies_satisfied": True,
               "scope_approved": True},
        "review": {"independent": True, "approved": True, "head_sha": sha,
                   "inventory_complete": True, "unresolved_threads": 0,
                   "findings": [], "evidence_url": "https://github.com/carloshgalves/IWrite/pull/1"},
        "tests": {"head_sha": sha, "executions": [{"cmd": "python -m unittest", "exit": 0}],
                  "scope_coverage_proven": True, "diff_check": True},
        "ci": {"required_checks_known": True, "required_checks_passed": True,
               "required_ci": False, "status": "CI_NOT_RUN"},
        "security": {"no_secrets_or_private_data": True,
                     "no_unauthorized_prod_actions": True,
                     "tenant_and_migration_invariants": True},
        "branch_protection_ok": True, "one_writer_lock_verified": True,
        "merge_method": "merge",
    }


class Gate(unittest.TestCase):
    def test_good_evidence_allows(self):
        self.assertTrue(evaluate(state())["allow_merge"])

    def test_low_finding_still_blocks(self):
        v = state()
        v["review"]["findings"] = [{"severity": "LOW", "status": "OPEN"}]
        self.assertIn("OPEN_FINDINGS_ANY_SEVERITY", evaluate(v)["reasons"])

    def test_unknown_disposition_blocks(self):
        v = state()
        v["review"]["findings"] = [{"severity": "HIGH", "status": "UNKNOWN"}]
        self.assertIn("OPEN_FINDINGS_ANY_SEVERITY", evaluate(v)["reasons"])

    def test_review_on_older_head_blocks(self):
        v = state()
        v["review"]["head_sha"] = "b" * 40
        self.assertIn("REVIEW_WRONG_HEAD", evaluate(v)["reasons"])

    def test_no_review_session_blocks(self):
        v = state()
        v["review"]["independent"] = False
        self.assertIn("INDEPENDENT_REVIEW_MISSING", evaluate(v)["reasons"])

    def test_no_complete_findings_inventory_blocks(self):
        v = state()
        v["review"]["inventory_complete"] = False
        self.assertIn("FINDINGS_UNVERIFIED", evaluate(v)["reasons"])

    def test_required_ci_not_run_blocks(self):
        v = state()
        v["ci"].update({"required_ci": True, "status": "CI_NOT_RUN"})
        self.assertIn("REQUIRED_CI_NOT_RUN_OR_FAILED", evaluate(v)["reasons"])

    def test_unknown_github_check_blocks(self):
        v = state()
        v["ci"]["required_checks_known"] = False
        self.assertIn("REQUIRED_CHECKS_NOT_SATISFIED", evaluate(v)["reasons"])

    def test_docker_check_not_executed_blocks_when_required(self):
        v = state()
        v["tests"]["scope_coverage_proven"] = False
        self.assertIn("TEST_COVERAGE_UNPROVEN", evaluate(v)["reasons"])

    def test_stale_tests_block(self):
        v = state()
        v["tests"]["head_sha"] = "b" * 40
        self.assertIn("TESTS_WRONG_HEAD", evaluate(v)["reasons"])

    def test_squash_not_allowed(self):
        v = state()
        v["merge_method"] = "squash"
        self.assertIn("MERGE_COMMIT_REQUIRED", evaluate(v)["reasons"])

    def test_unapproved_tenant_or_migration_change_blocks(self):
        v = state()
        v["security"]["tenant_and_migration_invariants"] = False
        self.assertIn("DOMAIN_SECURITY_NOT_VERIFIED", evaluate(v)["reasons"])

    def test_wrong_repository_blocks(self):
        v = state()
        v["repository"] = "other/owner"
        self.assertIn("WRONG_REPOSITORY", evaluate(v)["reasons"])

    def test_open_review_threads_block(self):
        v = state()
        v["review"]["unresolved_threads"] = 1
        self.assertIn("OPEN_REVIEW_THREADS", evaluate(v)["reasons"])


    def test_wrong_review_pr_10_not_pr_1(self):
        v = state()
        v["review"]["evidence_url"] = "https://github.com/carloshgalves/IWrite/pull/10"
        self.assertIn("REVIEW_EVIDENCE_UNLINKED", evaluate(v)["reasons"])

    def test_fake_pr_path_suffix(self):
        v = state()
        v["review"]["evidence_url"] = "https://github.com/carloshgalves/IWrite/pull/1-fake"
        self.assertIn("REVIEW_EVIDENCE_UNLINKED", evaluate(v)["reasons"])

    def test_wrong_owner_and_untrusted_host(self):
        for url in ("https://github.com/carloshgalves/IWrite/pull/1x",
                    "https://github.com.evil.test/carloshgalves/IWrite/pull/1",
                    "https://user@github.com/carloshgalves/IWrite/pull/1",
                    "http://github.com/carloshgalves/IWrite/pull/1",
                    "https://github.com:443/carloshgalves/IWrite/pull/1"):
            with self.subTest(url=url):
                v = state()
                v["review"]["evidence_url"] = url
                self.assertIn("REVIEW_EVIDENCE_UNLINKED", evaluate(v)["reasons"])

    def test_real_review_permalink_accepted(self):
        v = state()
        v["review"]["evidence_url"] = (
            "https://github.com/carloshgalves/IWrite/pull/1#pullrequestreview-5718522423"
        )
        self.assertTrue(evaluate(v)["allow_merge"])

    def test_bad_sha_not_valid(self):
        for field in ("pr", "review", "tests"):
            with self.subTest(field=field):
                v = state()
                v[field]["head_sha"] = "z" * 40
                self.assertFalse(evaluate(v)["allow_merge"])
                self.assertTrue(any("HEAD" in x for x in evaluate(v)["reasons"]))

    def test_boolean_exit_is_not_numeric_zero(self):
        v = state()
        v["tests"]["executions"][0]["exit"] = False
        self.assertIn("TESTS_MISSING_OR_FAILED", evaluate(v)["reasons"])

    def test_boolean_threads_not_integer_zero(self):
        v = state()
        v["review"]["unresolved_threads"] = False
        self.assertIn("OPEN_REVIEW_THREADS", evaluate(v)["reasons"])

    def test_boolean_pr_number_is_not_one(self):
        v = state()
        v["pr"]["number"] = True
        self.assertIn("INVALID_BASE_OR_PR", evaluate(v)["reasons"])

    def test_nonpositive_or_noninteger_number_rejected(self):
        for number in (0, -1, 1.0, "1", None):
            with self.subTest(number=number):
                v = state()
                v["pr"]["number"] = number
                self.assertIn("INVALID_BASE_OR_PR", evaluate(v)["reasons"])

    def test_malformed_structural_snapshots_fail_closed(self):
        for part in ("pr", "review", "tests", "ci", "security"):
            with self.subTest(part=part):
                v = state()
                v[part] = []
                self.assertFalse(evaluate(v)["allow_merge"])


if __name__ == "__main__":
    unittest.main()
