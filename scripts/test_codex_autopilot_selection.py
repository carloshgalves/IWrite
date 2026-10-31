"""Synthetic, network-free release selection regressions."""
import unittest
from scripts.codex_autopilot_selection import classify, rank


def candidate(n, klass="BETA_REQUIRED", **changes):
    data = {
        "number": n, "release_class": klass, "phase": "IMPLEMENT",
        "beta_urgency_score": 60, "risk_score": 30,
        "release_authority_url": "https://github.com/carloshgalves/IWrite/issues/274",
        "release_rationale": "Evidence referenced by issue #274",
        "has_existing_pr": False, "blocked": False, "writer_locked": False,
    }
    data.update(changes)
    return data


def proof():
    return {
        "reachable_by_beta_accounts": True,
        "reproduced_on_current_master": True,
        "master_sha": "a" * 40,
        "finding_issue_url": "https://github.com/carloshgalves/IWrite/issues/208",
        "affected_surface": "Authenticated export HTTP endpoint",
        "reproduction_summary": "Authorized beta account received 200 when 404 expected",
        "impact_on_beta": "Confirmed accessible manuscript from another beta user",
        "mitigation_status": "No active mitigation",
    }


class ReleaseSelection(unittest.TestCase):
    def test_high_post_beta_does_not_beat_beta_required(self):
        beta = candidate(85, "BETA_REQUIRED", beta_urgency_score=80)
        post = candidate(208, "POST_BETA", risk_score=100,
                         has_existing_pr=True, phase="MERGE_GATE")
        self.assertEqual(rank([post, beta])["selected"]["number"], 85)

    def test_unverified_high_cannot_promote_post_beta_epic(self):
        bad = candidate(208, "BETA_SECURITY_BLOCKER", parent_post_beta=True,
                        security_evidence={"severity": "HIGH"}, risk_score=100)
        result = classify(bad)
        self.assertEqual(result["release_class"], "POST_BETA")
        self.assertEqual(result["release_reason"], "SECURITY_OVERRIDE_NOT_PROVEN")

    def test_current_reproducible_security_risk_can_override_beta_required(self):
        security = candidate(208, "BETA_SECURITY_BLOCKER", parent_post_beta=True,
                             security_evidence=proof(), risk_score=95)
        beta = candidate(85, "BETA_REQUIRED", beta_urgency_score=100)
        self.assertEqual(rank([beta, security])["selected"]["number"], 208)

    def test_post_beta_parent_needs_beta_dependency(self):
        candidate_data = candidate(209, "BETA_ENABLER", parent_post_beta=True)
        self.assertEqual(classify(candidate_data)["release_class"], "POST_BETA")
        candidate_data["beta_dependency_url"] = "https://github.com/carloshgalves/IWrite/issues/274"
        self.assertEqual(classify(candidate_data)["release_class"], "BETA_ENABLER")

    def test_high_risk_and_beta_urgency_remain_distinct(self):
        result = classify(candidate(254, "BETA_REQUIRED",
                                    beta_urgency_score=35, risk_score=95))
        self.assertEqual(result["beta_urgency_score"], 35)
        self.assertEqual(result["risk_score"], 95)

    def test_existing_pr_outranks_new_issue_within_same_release_class(self):
        old = candidate(317, "BETA_REQUIRED", has_existing_pr=True, phase="TEST")
        new = candidate(85, "BETA_REQUIRED", beta_urgency_score=90)
        self.assertEqual(rank([new, old])["selected"]["number"], 317)

    def test_no_rank_without_release_class(self):
        x = candidate(208)
        del x["release_class"]
        self.assertEqual(classify(x)["reason"], "MISSING_RELEASE_CLASS")

    def test_malformed_stage_is_rejected_without_exception(self):
        x = candidate(85)
        x["phase"] = []
        self.assertEqual(classify(x)["reason"], "NOT_EXECUTABLE_STAGE")

    def test_malformed_release_class_is_rejected_without_exception(self):
        x = candidate(85)
        x["release_class"] = {}
        self.assertEqual(classify(x)["reason"], "MISSING_RELEASE_CLASS")

    def test_boolean_score_rejected(self):
        self.assertEqual(classify(candidate(85, risk_score=True))["reason"],
                         "INVALID_SEPARATE_SCORES")

    def test_bad_security_sha_rejected(self):
        p = proof()
        p["master_sha"] = "z" * 40
        x = candidate(208, "BETA_SECURITY_BLOCKER", security_evidence=p)
        self.assertEqual(classify(x)["release_class"], "POST_BETA")

    def test_blocked_work_cannot_win(self):
        x = candidate(85, blocked=True)
        self.assertEqual(rank([x])["status"], "NO_ELIGIBLE_WORK")

    def test_deterministic_tie_breaker(self):
        a, b = candidate(31), candidate(26)
        self.assertEqual(rank([a, b])["selected"]["number"], 26)

    def test_empty_is_not_failure_and_no_guess(self):
        self.assertEqual(rank([])["status"], "NO_ELIGIBLE_WORK")

    def test_invalid_inventory_is_rejected(self):
        self.assertEqual(rank({})["status"], "INVALID_INVENTORY")

    def test_bad_reference_rejected(self):
        x = candidate(85, release_authority_url="https://github.com.evil.test/issue/274")
        self.assertEqual(classify(x)["reason"], "RELEASE_AUTHORITY_UNVERIFIED")


if __name__ == "__main__":
    unittest.main()
