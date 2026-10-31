"""Synthetic receipts: audit constraints, not proof of Codex subscription usage."""
from copy import deepcopy
import unittest

from scripts.codex_autopilot_telemetry import audit, can_dispatch


def session():
    return {
        "session_id": "run-1-implement",
        "phase": "IMPLEMENT",
        "agent_role": "implementer",
        "requested_model": "available-code-model",
        "requested_effort": "medium",
        "effective_model": None,
        "effective_effort": None,
        "effective_source": None, "effective_receipt_ref": None,
        "usage": None,
        "usage_source": None, "usage_receipt_ref": None,
        "started_at": "2026-10-30T19:33:00-03:00",
        "ended_at": "2026-10-30T19:35:00-03:00",
    }


def evidence():
    return {"sessions": [session()], "validations": []}


def full(reason="FIRST_FINAL", diagnosis=None, exit_code=0):
    return {"kind": "FULL", "suite": "web/vitest",
            "head_sha": "a" * 40, "reason": reason,
            "diagnosis": diagnosis, "exit_code": exit_code}


class ModelRoutingAndUsage(unittest.TestCase):
    def test_missing_actual_model_is_explicitly_unverified(self):
        r = audit(evidence())
        self.assertEqual(r["status"], "VALID")
        self.assertEqual(r["model_routing"], "MODEL_ROUTING_UNVERIFIED")
        self.assertEqual(r["usage_telemetry"], "USAGE_TELEMETRY_UNAVAILABLE")

    def test_parent_requested_model_is_not_effective_model(self):
        x = evidence()
        x["sessions"][0]["effective_model"] = "available-code-model"
        x["sessions"][0]["effective_effort"] = "medium"
        self.assertIn("UNPROVEN_EFFECTIVE_MODEL", audit(x)["violations"])

    def test_proven_model_and_usage_only_when_receipts_provided(self):
        x = evidence()
        s = x["sessions"][0]
        s.update({"effective_model": "verified-model", "effective_effort": "medium",
                  "effective_source": "executor_session_receipt",
                  "effective_receipt_ref": "docs/audit/agent-1.json",
                  "requested_model": "verified-model",
                  "usage": {"input_tokens": 120, "output_tokens": 70, "cost_usd": 0.0},
                  "usage_source": "provider_usage_receipt",
                  "usage_receipt_ref": "docs/audit/agent-1-usage.json"})
        r = audit(x)
        self.assertEqual(r["status"], "VALID")
        self.assertEqual(r["model_routing"], "VERIFIED")
        self.assertEqual(r["usage_telemetry"], "OBSERVED")
        self.assertEqual(r["totals_observed_only"]["input_tokens"], 120)

    def test_prompt_is_not_valid_proof_of_effective_model(self):
        x = evidence()
        x["sessions"][0].update(
            {"effective_model": "modelX", "effective_effort": "medium",
             "effective_source": "prompt", "effective_receipt_ref": "prompt.md"})
        self.assertIn("UNPROVEN_EFFECTIVE_MODEL", audit(x)["violations"])

    def test_missing_usage_receipt_reference_rejected(self):
        x = evidence()
        x["sessions"][0].update({
            "usage_source": "provider_usage_receipt",
            "usage": {"input_tokens": 1, "output_tokens": 2, "cost_usd": 0},
        })
        self.assertIn("UNVERIFIED_USAGE", audit(x)["violations"])

    def test_model_fallback_requires_reason(self):
        x = evidence()
        x["sessions"][0].update(
            {"effective_model": "second-model", "effective_effort": "low",
             "effective_source": "runtime_receipt",
             "effective_receipt_ref": "docs/audit/agent-fallback.json"})
        self.assertIn("UNEXPLAINED_MODEL_FALLBACK", audit(x)["violations"])
        x["sessions"][0]["fallback_reason"] = "Requested model unavailable"
        self.assertEqual(audit(x)["status"], "VALID")

    def test_unsupported_usage_numbers_fail(self):
        x = evidence()
        x["sessions"][0]["usage_source"] = "receipt"
        x["sessions"][0]["usage"] = {"input_tokens": True, "output_tokens": 1,
                                       "cost_usd": 0}
        self.assertIn("BAD_USAGE_NUMBERS", audit(x)["violations"])

    def test_non_string_usage_source_is_not_a_type_error(self):
        x = evidence()
        x["sessions"][0].update({
            "usage_source": [], "usage_receipt_ref": "docs/receipts/test.json",
            "usage": {"input_tokens": 1, "output_tokens": 0, "cost_usd": 0},
        })
        self.assertIn("UNVERIFIED_USAGE", audit(x)["violations"])

    def test_unhashable_phase_does_not_throw(self):
        x = evidence()
        x["sessions"][0]["phase"] = []
        self.assertIn("session[0]:INVALID_PHASE", audit(x)["violations"])

    def test_quota_window_without_source_is_invalid(self):
        x = evidence()
        x["sessions"][0]["quota_observation"] = {
            "source": "prompt_inference", "captured_at": "2026-10-30T19:40:00-03:00",
            "window": "5h", "remaining_percent": 20}
        self.assertIn("INVALID_QUOTA_OBSERVATION", audit(x)["violations"])

    def test_real_quota_observation_is_separate_from_token_usage(self):
        x = evidence()
        x["sessions"][0]["quota_observation"] = {
            "source": "provider_account_ui", "captured_at": "2026-10-30T19:40:00-03:00",
            "window": "5h", "remaining_percent": 20}
        r = audit(x)
        self.assertEqual(r["quota_observations"], 1)
        self.assertEqual(r["usage_telemetry"], "USAGE_TELEMETRY_UNAVAILABLE")

    def test_second_full_run_requires_diagnosis(self):
        x = evidence()
        x["validations"] = [full(), full("TRANSIENT_VERIFY")]
        self.assertIn("SECOND_FULL_NEEDS_DIAGNOSIS", audit(x)["violations"])
        x["validations"][1]["diagnosis"] = "Suspected isolated SessionGuard race"
        self.assertEqual(audit(x)["status"], "VALID")

    def test_third_full_same_sha_rejected(self):
        x = evidence()
        x["validations"] = [full(), full("TRANSIENT_VERIFY", "Suspected flake"),
                            full("TRANSIENT_VERIFY", "Try again")]
        self.assertIn("FULL_REPETITION_BUDGET_EXCEEDED", audit(x)["violations"])

    def test_new_sha_has_independent_full_budget(self):
        x = evidence()
        other = full()
        other["head_sha"] = "b" * 40
        x["validations"] = [full(), other]
        self.assertEqual(audit(x)["status"], "VALID")

    def test_bool_exit_is_not_int(self):
        x = evidence()
        x["validations"] = [full(exit_code=False)]
        self.assertIn("INVALID_TEST_RECEIPT", audit(x)["violations"])

    def test_phase_time_overrun_is_warning_not_fake_test_failure(self):
        x = evidence()
        x["sessions"][0]["phase"] = "TRIAGE"
        x["sessions"][0]["ended_at"] = "2026-10-30T20:00:00-03:00"
        r = audit(x)
        self.assertEqual(r["status"], "VALID")
        self.assertEqual(r["soft_time_budget_exceeded"], ["TRIAGE"])

    def test_no_sessions_is_not_valid(self):
        x = {"sessions": [], "validations": []}
        self.assertIn("AGENT_SESSIONS_MISSING", audit(x)["violations"])

    def test_first_dispatch_without_session_evidence(self):
        result = can_dispatch({"sessions": [], "validations": []}, "DISCOVER")
        self.assertTrue(result["allow_dispatch"])
        self.assertEqual(result["remaining_dispatches"], 1)

    def test_pre_dispatch_limit_blocks_second_discovery(self):
        self.assertEqual(can_dispatch(evidence(), "IMPLEMENT")["allow_dispatch"], True)
        x = evidence()
        x["sessions"][0]["phase"] = "DISCOVER"
        self.assertEqual(can_dispatch(x, "DISCOVER")["reason"], "DISPATCH_COUNT_BUDGET")

    def test_pre_dispatch_blocks_on_elapsed_budget(self):
        x = evidence()
        x["sessions"][0]["phase"] = "IMPLEMENT"
        x["sessions"][0]["ended_at"] = "2026-10-30T20:20:00-03:00"
        self.assertEqual(can_dispatch(x, "IMPLEMENT")["reason"], "ACTIVE_TIME_BUDGET")

    def test_bad_session_receipt_blocks_next_dispatch(self):
        x = evidence()
        x["sessions"][0]["requested_effort"] = []
        self.assertEqual(can_dispatch(x, "TEST")["reason"], "UNVERIFIED_EXISTING_EVIDENCE")

    def test_partial_actual_receipts_stay_partial(self):
        x = evidence()
        second = deepcopy(session())
        second["session_id"] = "2"
        second.update({"effective_model": "model1", "effective_effort": "high",
                       "effective_source": "executor_receipt",
                       "effective_receipt_ref": "docs/audit/agent-2.json",
                       "requested_model": "model1",
                       "requested_effort": "high"})
        x["sessions"].append(second)
        self.assertEqual(audit(x)["model_routing"], "PARTIAL")


if __name__ == "__main__":
    unittest.main()
