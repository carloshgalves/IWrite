import unittest
from validation_gate import (
    assert_retry_allowed, blocked_checkpoint, preflight_decision, validation_decision
)


class ValidationGateTests(unittest.TestCase):
    def test_exact_pass_is_required(self):
        valid = {"result": "PASS", "evidence": ["pytest exit 0"], "executions": [
            {"command": "pytest", "exit_code": 0, "head": "abc",
             "scope": "unit", "artifact": "target/unit.log"}]}
        self.assertEqual(validation_decision(valid), "PASS")
        with self.assertRaisesRegex(RuntimeError, "structured"):
            validation_decision({"result": "PASS", "evidence": ["NOT_RUN: Docker denied"]})
        with self.assertRaisesRegex(RuntimeError, "requires concrete execution evidence"):
            validation_decision({"result": "PASS", "evidence": []})
        with self.assertRaisesRegex(RuntimeError, "PASS requires"):
            validation_decision({"result": "PASS", "evidence": ["exit 0"], "blockers": ["Docker unavailable"]})

    def test_fail_requires_independent_diagnosis(self):
        self.assertEqual(validation_decision({"result": "FAIL", "evidence": ["test exits 1"]}), "DIAGNOSE")

    def test_environment_and_quota_are_blockers_not_product_defects(self):
        for name in ("NOT_RUN", "BLOCKED_ENVIRONMENT", "BLOCKED_QUOTA"):
            with self.subTest(status=name):
                self.assertEqual(validation_decision({"result": name, "evidence": ["listen EPERM"]}), "BLOCK")

    def test_preflight_prevents_false_success(self):
        self.assertEqual(preflight_decision({"result": "READY", "evidence": ["bind exit 0"], "blocked_capabilities": []}), "PASS")
        self.assertEqual(preflight_decision({"result": "BLOCKED_ENVIRONMENT", "evidence": ["docker denied"], "blocked_capabilities": ["docker_socket"]}), "BLOCK")
        with self.assertRaisesRegex(RuntimeError, "contradicts"):
            preflight_decision({"result": "READY", "evidence": ["docker denied"], "blocked_capabilities": ["docker_socket"]})
        with self.assertRaisesRegex(RuntimeError, "without identifying"):
            preflight_decision({"result": "BLOCKED_ENVIRONMENT", "evidence": ["failure"], "blocked_capabilities": []})

    def test_blocked_checkpoint_requires_explicit_retry_on_same_head(self):
        state = {"completed": ["tickets", "implement"]}
        blocked_checkpoint(state, head="abc", phase="preflight", status="BLOCKED_ENVIRONMENT", evidence=["Docker denied"])
        self.assertEqual(state["result"], "VALIDATION_BLOCKED")
        with self.assertRaisesRegex(RuntimeError, "--retry-blocked"):
            assert_retry_allowed(state, head="abc", retry_requested=False)
        assert_retry_allowed(state, head="abc", retry_requested=True)
        self.assertEqual(state["blocked_validation"]["head"], "abc")
        self.assertEqual(state["result"], "VALIDATION_BLOCKED")
        self.assertEqual(state["completed"], ["tickets", "implement"])

    def test_changed_head_can_revalidate_without_explicit_retry(self):
        state = {"blocked_validation": {"head": "old"}}
        assert_retry_allowed(state, head="new", retry_requested=False)


if __name__ == "__main__":
    unittest.main()
