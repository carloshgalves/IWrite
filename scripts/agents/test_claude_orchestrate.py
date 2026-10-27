"""Offline config tests for IWrite's Claude model router and global CI policy."""
import re
import unittest
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
AGENTS = ROOT / ".claude" / "agents"
ROUTES = {
    "iwrite-route-status": ("haiku", "medium", True),
    "iwrite-ticket-planner": ("sonnet", "medium", True),
    "iwrite-implementer": ("sonnet", "high", False),
    "iwrite-validator": ("sonnet", "medium", False),
    "iwrite-review-standards": ("sonnet", "high", True),
    "iwrite-review-spec": ("sonnet", "high", True),
    "iwrite-findings-closure": ("sonnet", "medium", True),
    "iwrite-architecture-escalation": ("opus", "high", True),
}
def meta(path):
    m = re.match(r"\A---\n([\s\S]*?)\n---\n", path.read_text(encoding="utf-8"))
    if not m:
        raise ValueError(f"No frontmatter in {path}")
    return {k.strip(): v.strip() for k, v in (line.split(":", 1) for line in m.group(1).splitlines())}
class ClaudeRoutes(unittest.TestCase):
    def test_route_model_effort_and_permissions(self):
        for name, (model, effort, read_only) in ROUTES.items():
            with self.subTest(agent=name):
                a = meta(AGENTS / (name + ".md"))
                self.assertEqual(a["model"], model)
                self.assertEqual(a["effort"], effort)
                self.assertTrue(0 < int(a["maxTurns"]) <= 35)
                allowed = set(a["tools"].replace(" ", "").split(","))
                self.assertTrue({"Read", "Grep", "Glob"} <= allowed)
                if read_only:
                    self.assertFalse({"Edit", "Write", "Bash", "Agent"} & allowed)
        self.assertEqual(set(ROUTES), {p.stem for p in AGENTS.glob("iwrite-*.md")})
    def test_manual_skill_and_engine_independence(self):
        s = ROOT / ".agents/skills/orchestrate/SKILL.md"
        b = ROOT / ".claude/skills/orchestrate/SKILL.md"
        for path in (s, b):
            f = meta(path)
            self.assertEqual(f["name"], "orchestrate")
            self.assertEqual(f["disable-model-invocation"], "true")
        body = s.read_text(encoding="utf-8")
        for term in ("codex exec", "Native Claude Code delegation",
                     "iwrite-review", "/tasks", "CI_NOT_RUN"):
            self.assertIn(term, body)
    def test_ci_fallback_referenced_by_all_skills(self):
        skills = list((ROOT / ".agents/skills").glob("*/SKILL.md"))
        self.assertEqual(len(skills), 25)
        for path in skills:
            with self.subTest(skill=str(path)):
                self.assertIn("docs/agents/ci-billing-fallback.md", path.read_text(encoding="utf-8"))
if __name__ == "__main__":
    unittest.main()
