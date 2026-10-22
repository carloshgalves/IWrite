#!/usr/bin/env python3
"""Offline Groq fallback contract, without touching provider credentials."""
from pathlib import Path
from types import SimpleNamespace
from unittest import mock
import os
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from groq_fallback import MODELS, classification, execute, model_order, run_once
from headless_review import review_with_fallback
from urllib.error import HTTPError


class FallbackTests(unittest.TestCase):
    def test_model_order_is_fixed_and_no_duplicate_attempts(self):
        self.assertEqual(model_order(MODELS[0], True), list(MODELS))
        self.assertEqual(model_order(MODELS[1], True), [MODELS[1], MODELS[0], MODELS[2]])
        self.assertEqual(model_order(MODELS[2], False), [MODELS[2]])
        with self.assertRaises(ValueError):
            model_order("not/trusted", True)

    def test_429_must_be_real_failure_and_not_a_transient_success(self):
        for log in ("HTTP 429 Too Many Requests", "status: 429", "statusCode: 429",
                    "Rate limit exceeded", "rate_limit_exceeded", "RateLimitError",
                    "Too many requests", '{"error": {"status": 429}}',
                    "Tokens per minute exceeded"):
            self.assertEqual(classification(log, 1, False), "rate_limited", log)
        self.assertEqual(classification("HTTP 429 Too Many Requests", 0, False), "success")
        for log in ("auth failed 401", "failed compilation", "429 test cases passed"):
            self.assertEqual(classification(log, 1, False), "failed", log)
        self.assertEqual(classification("just stalled", -15, True), "timeout")

    def make_args(self, root: Path, fallback: bool = True):
        (root / ".git").mkdir()
        prompt = root.parent / "prompt.txt"
        prompt.write_text("Implement approved issue without commit", encoding="utf-8")
        return SimpleNamespace(model=MODELS[0], enable_fallback=fallback,
                               budget_seconds=30, attempt_seconds=10, worktree=root,
                               prompt_file=prompt, log_dir=root.parent / "logs",
                               opencode="opencode")

    def test_switches_once_on_quota_preserving_worktree_and_new_prompt(self):
        with tempfile.TemporaryDirectory() as d:
            repo = Path(d) / "repo"
            repo.mkdir()
            args = self.make_args(repo)
            attempts = []
            def simulated(binary, model, prompt, log, seconds, cwd):
                attempts.append((model, prompt))
                file = cwd / "partial.py"
                if len(attempts) == 1:
                    file.write_text("partially implemented\n")
                    return "rate_limited", 1, 1
                self.assertEqual(file.read_text(), "partially implemented\n")
                self.assertIn("Inspect the current git diff", prompt)
                return "success", 0, 1
            with mock.patch.dict(os.environ, {"GROQ_API_KEY": "fake", "DO_NOT_PUBLISH": "1"}):
                with mock.patch("groq_fallback.run_once", side_effect=simulated):
                    self.assertEqual(execute(args), 0)
            self.assertEqual([a[0] for a in attempts], list(MODELS[:2]))

    def test_auth_failure_does_not_rotate(self):
        with tempfile.TemporaryDirectory() as d:
            repo = Path(d) / "repo"
            repo.mkdir()
            args = self.make_args(repo)
            with mock.patch.dict(os.environ, {"GROQ_API_KEY": "fake"}):
                with mock.patch("groq_fallback.run_once", return_value=("failed", 1, 1)) as run:
                    self.assertEqual(execute(args), 1)
                    self.assertEqual(run.call_count, 1)

    def test_all_models_quota_exhausted_fails_closed(self):
        with tempfile.TemporaryDirectory() as d:
            repo = Path(d) / "repo"
            repo.mkdir()
            args = self.make_args(repo)
            with mock.patch.dict(os.environ, {"GROQ_API_KEY": "fake"}):
                with mock.patch("groq_fallback.run_once",
                                return_value=("rate_limited", 1, 1)) as run:
                    self.assertEqual(execute(args), 23)
                    self.assertEqual(run.call_count, 3)
                    args.enable_fallback = False
                    self.assertEqual(execute(args), 23)
                    self.assertEqual(run.call_count, 4)

    def test_real_fake_subprocess_detects_rate_limit_and_success(self):
        with tempfile.TemporaryDirectory() as d:
            workdir = Path(d)
            fake = workdir / "fake-opencode"
            fake.write_text(
                "#!/usr/bin/env python3\n"
                "import sys\n"
                "model = sys.argv[sys.argv.index('--model')+1]\n"
                "if model == 'groq/openai/gpt-oss-20b':\n"
                "    print('HTTP 429 Too Many Requests', file=sys.stderr)\n"
                "    sys.exit(1)\n"
                "print('Completed', model)\n",
                encoding="utf-8",
            )
            fake.chmod(0o700)
            first = run_once(str(fake), MODELS[0], "trusted", workdir / "first.log", 3, workdir)
            second = run_once(str(fake), MODELS[1], "trusted", workdir / "second.log", 3, workdir)
            self.assertEqual(first[0], "rate_limited")
            self.assertEqual(second[0], "success")
            self.assertEqual(first[1], 1)
            self.assertEqual(second[1], 0)


    def test_headless_review_rotates_only_on_http_429(self):
        data = {"diff": "diff --git a/a b/a\\n+foo"}
        with mock.patch("headless_review.review", side_effect=[
                HTTPError("https://api.groq.com", 429, "Too Many Requests", None, None),
                {"findings": []}]) as run:
            result, model = review_with_fallback(data, "fake", MODELS[0], True)
            self.assertEqual(result, {"findings": []})
            self.assertEqual(model, MODELS[1])
            self.assertEqual(run.call_count, 2)
        with mock.patch("headless_review.review", side_effect=HTTPError(
                "https://api.groq.com", 401, "Unauthorized", None, None)) as run:
            with self.assertRaises(HTTPError):
                review_with_fallback(data, "fake", MODELS[0], True)
            self.assertEqual(run.call_count, 1)
        with mock.patch("headless_review.review", side_effect=HTTPError(
                "https://api.groq.com", 429, "Too Many Requests", None, None)) as run:
            with self.assertRaisesRegex(ValueError, "BLOCKED_QUOTA"):
                review_with_fallback(data, "fake", MODELS[0], True)
            self.assertEqual(run.call_count, 3)



if __name__ == "__main__":
    unittest.main()
