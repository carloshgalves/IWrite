"""Pure offline quota planner regression tests (no Cloud scheduler calls)."""
import unittest
from scripts.codex_autopilot_quota_plan import plan


def sample():
    return {
        "source": "codex_tui:/status",
        "environment": "IWrite",
        "captured_at": "2026-10-30T18:50:00-03:00",
        "limits": [
            {"name": "5h", "remaining_percent": 5,
             "resets_at": "2026-10-30T20:00:00-03:00"},
            {"name": "weekly", "remaining_percent": 7,
             "resets_at": "2026-10-31T12:30:00-03:00"},
        ],
        "cloud_scheduler_verified": True,
    }


class TestPlan(unittest.TestCase):
    def test_later_blocking_reset_plus_ten(self):
        r = plan(sample())
        self.assertEqual(r["run_at"], "2026-10-31T12:40:00-03:00")
        self.assertEqual(r["status"], "READY_FOR_ONCE_SUBMISSION")
        self.assertFalse(r["schedule_created"])

    def test_missing_scheduler_does_not_claim_created(self):
        s = sample()
        s["cloud_scheduler_verified"] = False
        r = plan(s)
        self.assertEqual(r["status"], "RESET_KNOWN_SCHEDULER_UNAVAILABLE")
        self.assertFalse(r["schedule_created"])

    def test_only_blocking_window(self):
        s = sample()
        s["limits"][1]["remaining_percent"] = 80
        self.assertEqual(plan(s)["run_at"], "2026-10-30T20:10:00-03:00")

    def test_above_threshold(self):
        s = sample()
        for x in s["limits"]:
            x["remaining_percent"] = 75
        self.assertEqual(plan(s)["status"], "QUOTA_ABOVE_THRESHOLD")

    def test_ambiguous_missing_reset(self):
        for value in ("tomorrow", "2026-10-30T20:00:00", None):
            s = sample()
            s["limits"][0]["resets_at"] = value
            self.assertEqual(plan(s)["status"], "QUOTA_UNVERIFIED")

    def test_foreign_environment(self):
        s = sample()
        s["environment"] = "CRM"
        self.assertEqual(plan(s)["status"], "WRONG_ENVIRONMENT")

    def test_dedupe_existing(self):
        s = sample()
        s["existing_schedule_id"] = "once-123"
        self.assertEqual(plan(s)["status"], "VERIFY_EXISTING_SCHEDULE")

    def test_boolean_percentage(self):
        s = sample()
        s["limits"][0]["remaining_percent"] = False
        self.assertEqual(plan(s)["status"], "QUOTA_UNVERIFIED")

    def test_stale_reset(self):
        s = sample()
        s["limits"][0]["resets_at"] = "2026-10-30T18:40:00-03:00"
        self.assertEqual(plan(s)["status"], "QUOTA_UNVERIFIED")


if __name__ == "__main__":
    unittest.main()
