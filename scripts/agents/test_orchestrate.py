import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
import importlib.util

SPEC = importlib.util.spec_from_file_location(
    "orchestrate", Path(__file__).with_name("orchestrate.py"))
mod = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mod)

def issue(n, *labels, title="Narrow task"):
    return {"number": n, "title": title, "body": "", "labels": [{"name": x} for x in labels]}

class RoutingTests(unittest.TestCase):
    def test_model_routing_and_budgets(self):
        self.assertEqual(mod.ROUTES["implement"][:2], ("gpt-6.1-sol", "high"))
        self.assertEqual(mod.ROUTES["remediate"][:2], ("gpt-6.1-sol", "high"))
        self.assertEqual(mod.ROUTES["tests"][:2], ("gpt-6.1-sol", "medium"))
        self.assertEqual(mod.ROUTES["closure"][:2], ("gpt-6.1-sol", "medium"))
        self.assertEqual(mod.ROUTES["report"][:2], ("gpt-6-luna", "medium"))
        self.assertEqual(mod.ROUTES["escalate"][:2], ("gpt-6-astra", "high"))
        self.assertEqual(mod.MAX_REVIEW_CYCLES, 2)
        self.assertLessEqual(mod.ROUTES["escalate"][2], 480)

    def test_resumable_pr_first_and_priority(self):
        issues = [issue(10, "status:ready", "priority:P0"),
                  issue(20, "status:in-progress", "priority:P0")]
        prs = [{"number": 32, "isCrossRepository": False, "headRefName": "feat/20-current", "body": "",
                "isDraft": True}]
        picked, pr = mod.pick_issue(issues, prs)
        self.assertEqual((picked["number"], pr["number"]), (20, 32))

    def test_does_not_take_epics_or_blocked(self):
        ready = issue(5, "status:ready", "priority:P1")
        picked, _ = mod.pick_issue([
            issue(3, "status:ready", "priority:P0", "type:epic"),
            issue(4, "status:ready", "priority:P0", "status:blocked"), ready], [])
        self.assertEqual(picked, ready)

    def test_no_ready_ticket_fails_closed(self):
        with self.assertRaisesRegex(RuntimeError, "No ready"):
            mod.pick_issue([issue(10, "priority:P0")], [])

    def test_dependency_parses_only_declared_blocker_line(self):
        self.assertEqual(mod.blocked_dependencies(
            "Parent: #274\nBlocked by: #275, #278\nSee also #292"), [275, 278])

    def test_scope_cannot_overwrite_other_identity(self):
        prs = [{"number": 294, "isCrossRepository": False, "headRefName": "feat/278-draft-recovery",
                "body": "Part of #274", "isDraft": True}]
        self.assertEqual(mod.linked_pr(278, prs)["number"], 294)
        self.assertIsNone(mod.linked_pr(274, prs))

    def test_documentation_pr_is_not_resumed_as_implementation(self):
        prs = [
            {"number": 364, "isCrossRepository": False, "headRefName": "docs/issue-350-referencias-visuais",
             "body": "Refs #350", "isDraft": False},
            {"number": 366, "isCrossRepository": False, "headRefName": "agent/orchestrate/issue-350",
             "body": "Implements #350", "isDraft": True},
        ]
        self.assertEqual(mod.linked_pr(350, prs)["number"], 366)
        self.assertIsNone(mod.linked_pr(350, prs[:1]))

    def test_draft_documentation_pr_is_not_implementation(self):
        prs = [{"number": 364, "isCrossRepository": False, "headRefName": "docs/issue-350-references",
                "body": "Issue #350", "isDraft": True}]
        self.assertIsNone(mod.linked_pr(350, prs))

    def test_tooling_pr_mentioning_issue_is_not_implementation(self):
        prs = [{"number": 366, "isCrossRepository": False, "headRefName": "fix/orchestrate-350-doc-pr",
                "body": "Fix the router before running --issue 350", "isDraft": True}]
        self.assertIsNone(mod.linked_pr(350, prs))

    def test_implementation_claim_without_matching_branch_is_not_resumable(self):
        prs = [{"number": 367, "isCrossRepository": False, "headRefName": "character-catalog",
                "body": "Implements #350", "isDraft": True}]
        self.assertIsNone(mod.linked_pr(350, prs))

    def test_draft_docs_ci_and_tooling_must_not_steal_issue_even_if_body_closes_it(self):
        prs = [
            {"number": 364, "isCrossRepository": False, "headRefName": "docs/issue-350-references",
             "body": "Fixes #350", "isDraft": True},
            {"number": 288, "isCrossRepository": False, "headRefName": "ci/236-freellmapi",
             "body": "Implements #236", "isDraft": True},
            {"number": 366, "isCrossRepository": False, "headRefName": "fix/orchestrate-350-doc-pr",
             "body": "Closes #350", "isDraft": True},
        ]
        self.assertIsNone(mod.linked_pr(350, prs))
        self.assertIsNone(mod.linked_pr(236, prs))

    def test_only_issue_identifiable_implementation_branch_can_resume(self):
        prs = [
            {"number": 367, "isCrossRepository": False, "headRefName": "feat/issue-350-editorial-character",
             "body": "Refs #350", "isDraft": True},
            {"number": 369, "isCrossRepository": False, "headRefName": "agent/fleet/issue-350-writing",
             "body": "", "isDraft": True},
        ]
        self.assertEqual(mod.linked_pr(350, prs[:1])["number"], 367)
        self.assertEqual(mod.linked_pr(350, prs[1:])["number"], 369)
        self.assertIsNone(mod.linked_pr(35, prs))
        self.assertIsNone(mod.linked_pr(3500, prs))

    def test_multiple_implementation_drafts_for_one_issue_fail_closed_in_any_order(self):
        prs = [
            {"number": 367, "isCrossRepository": False, "headRefName": "feat/issue-350-editorial-character",
             "body": "", "isDraft": True},
            {"number": 369, "isCrossRepository": False, "headRefName": "agent/fleet/issue-350-writing",
             "body": "Implements #350", "isDraft": True},
        ]
        for candidates in (prs, list(reversed(prs))):
            with self.subTest(order=[pr["number"] for pr in candidates]):
                with self.assertRaisesRegex(
                    RuntimeError, "Ambiguous implementation PRs for Issue #350"
                ):
                    mod.linked_pr(350, candidates)
                with self.assertRaisesRegex(RuntimeError, "Ambiguous implementation"):
                    mod.pick_issue([issue(350, "status:ready")], candidates)

    def test_ambiguous_drafts_on_blocked_or_epic_do_not_poison_ready_queue(self):
        prs = [
            {"number": 380, "isCrossRepository": False, "headRefName": "feat/350-blocked-one", "isDraft": True},
            {"number": 381, "isCrossRepository": False, "headRefName": "fix/issue-350-blocked-two", "isDraft": True},
            {"number": 382, "isCrossRepository": False, "headRefName": "feat/352-epic-one", "isDraft": True},
            {"number": 383, "isCrossRepository": False, "headRefName": "feat/352-epic-two", "isDraft": True},
        ]
        picked, selected_pr = mod.pick_issue([
            issue(350, "status:blocked", "priority:P0"),
            issue(352, "type:epic", "status:ready", "priority:P0"),
            issue(351, "status:ready", "priority:P1"),
        ], prs)
        self.assertEqual(picked["number"], 351)
        self.assertIsNone(selected_pr)

    def test_null_pr_branch_is_ignored_without_crashing(self):
        prs = [{"number": 384, "isCrossRepository": False, "headRefName": None,
                "body": "Fixes #350", "isDraft": True}]
        self.assertIsNone(mod.linked_pr(350, prs))

    def test_fork_pr_does_not_create_false_ambiguity(self):
        prs = [
            {"number": 401, "isCrossRepository": True,
             "headRefName": "feat/350-fork", "isDraft": True},
            {"number": 402, "isCrossRepository": False,
             "headRefName": "feat/350-original", "isDraft": True},
        ]
        for candidates in (prs, list(reversed(prs))):
            self.assertEqual(mod.linked_pr(350, candidates)["number"], 402)
            picked, linked = mod.pick_issue([issue(350, "status:ready")], candidates)
            self.assertEqual((picked["number"], linked["number"]), (350, 402))

    def test_unproven_pr_origin_cannot_be_resumed(self):
        prs = [{"number": 403, "headRefName": "feat/350-no-origin",
                "isDraft": True}]
        self.assertIsNone(mod.linked_pr(350, prs))
        prs[0]["isCrossRepository"] = None
        self.assertIsNone(mod.linked_pr(350, prs))

    def test_non_draft_implementation_is_not_new_work(self):
        ready = {"number": 404, "isCrossRepository": False,
                 "headRefName": "feat/350-character", "isDraft": False}
        self.assertEqual(mod.linked_pr(350, [ready])["number"], 404)
        picked, pr = mod.pick_issue([
            issue(350, "status:ready", "priority:P0"),
            issue(351, "status:ready", "priority:P1"),
        ], [ready])
        self.assertEqual(picked["number"], 351)
        self.assertIsNone(pr)
        with self.assertRaisesRegex(RuntimeError, "No ready"):
            mod.pick_issue([issue(350, "status:ready")], [ready])

    def test_pinned_issue_with_non_draft_pr_stops_before_execution(self):
        from argparse import Namespace
        pr = {"number": 405, "isCrossRepository": False,
              "headRefName": "feat/350-character", "isDraft": False}
        def fake_gh(args):
            if args[:2] == ["issue", "list"]:
                return [issue(350, "status:ready")]
            if args[:2] == ["pr", "list"]:
                return [pr]
            raise AssertionError(args)
        with (
            patch.object(mod, "repo_root", return_value=Path("/tmp")),
            patch.object(mod, "gh_json", side_effect=fake_gh),
        ):
            with self.assertRaisesRegex(RuntimeError, "non-Draft implementation"):
                mod.run(Namespace(issue=350, execute=False))

    def test_sensitive_paths_refused_before_stage(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            with patch.object(mod.subprocess, "run") as run:
                run.return_value.stdout = b"?? .env\0"
                with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                    mod.safe_changes(root)
                run.return_value.stdout = b"?? .github/workflows/evil.yml\0"
                with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                    mod.safe_changes(root)
                run.return_value.stdout = b" M AGENTS.md\0"
                with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                    mod.safe_changes(root)

    def test_tests_must_report_real_evidence(self):
        self.assertEqual(mod.TESTS_SCHEMA["properties"]["result"]["enum"],
                         ["PASS", "FAIL", "NOT_RUN", "BLOCKED_ENVIRONMENT", "BLOCKED_QUOTA"])

    def test_closure_uses_known_findings_not_a_reinvented_spec(self):
        msg = mod.prompt("closure", issue(278), None, Path("/tmp/log"),
                         ["HIGH: stale 401 wipes account B drafts"])
        self.assertIn("stale 401 wipes account B drafts", msg)

    def test_ticket_and_review_contracts(self):
        self.assertEqual(mod.TICKET_SCHEMA["properties"]["decision"]["enum"],
                         ["READY", "SPLIT", "BLOCKED"])
        self.assertIn("BLOCKED", mod.REVIEW_SCHEMA["properties"]["verdict"]["enum"])


    def test_nested_untracked_secret_rejected_before_staging(self):
        import subprocess
        with TemporaryDirectory() as d:
            root = Path(d)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            subprocess.run(["git", "-C", str(root), "config", "core.excludesFile", "/dev/null"], check=True)
            (root / "nested").mkdir()
            (root / "nested" / "okay.txt").write_text("synthetic")
            (root / "nested" / ".env").write_text("synthetic")
            with self.assertRaisesRegex(RuntimeError, "Sensitive"):
                mod.safe_changes(root)

    def test_git_hooks_cannot_be_bypassed(self):
        import subprocess
        with TemporaryDirectory() as d:
            root = Path(d)
            def git(*args):
                return subprocess.run(["git", "-C", str(root), *args], check=True,
                                      capture_output=True, text=True)
            git("init", "-q")
            git("config", "user.name", "Synthetic")
            git("config", "user.email", "synthetic@example.invalid")
            git("config", "commit.gpgsign", "false")
            git("config", "core.hooksPath", str(root / ".git" / "hooks"))
            (root / "base.txt").write_text("base")
            git("add", "base.txt")
            git("commit", "-qm", "base")
            hook = root / ".git" / "hooks" / "pre-commit"
            hook.write_text("#!/bin/sh\nexit 71\n")
            hook.chmod(0o755)
            (root / "feature.txt").write_text("new")
            with self.assertRaisesRegex(RuntimeError, "Command failed"):
                mod.checkpoint(root, 278, "implement")
            self.assertEqual(git("log", "-1", "--pretty=%s").stdout.strip(), "base")

    def execute_fake_pr(self, *, old_state=False, fail_post_tests=False,
                        preflight_blocked=False, fail_initial_tests=False,
                        resume_post_tests=False, stale_test_evidence=False,
                        preflight_crash=False, test_crash=False,
                        test_mutated_source=False, diagnose_crash=False,
                        retry_diagnosis=False, head_advanced=False,
                        resume_head_advanced=False, remediation_crash=False,
                        resume_remediation_wip=False):
        import json
        from argparse import Namespace
        with TemporaryDirectory() as d:
            root = Path(d)
            if (old_state or resume_post_tests or stale_test_evidence or
                resume_head_advanced or retry_diagnosis or
                remediation_crash or resume_remediation_wip):
                state_path = root / "target/model-orchestration/issue-278/state.json"
                state_path.parent.mkdir(parents=True)
                state_path.write_text(json.dumps({
                    "parent": 278, "issue": 278,
                    "completed": ["tickets", "implement", "tests"],
                    "cycles": 0, "escalated": False,
                    "tests_for_head": "older123" if stale_test_evidence or resume_remediation_wip else "abc123",
                    **({"awaiting_diagnosis": {"head": "abc123",
                        "source": "initial", "evidence": ["assertion exit 1"]}}
                        if retry_diagnosis else {}),
                    **({"remediation_attempts": 1} if remediation_crash or resume_remediation_wip else {}),
                    **({"active_remediation": {"head": "old123",
                        "findings": ["stale 401"], "attempt": 1}}
                        if resume_remediation_wip else {}),
                    **({"awaiting_post_remediation_validation": {
                        "head": "old123" if resume_head_advanced else "abc123",
                        "findings": ["stale 401"],
                    }} if resume_post_tests or resume_head_advanced else {}),
                }))
            target = issue(278, "status:ready")
            pr = {"number": 294, "isCrossRepository": False, "headRefName": "feat/278-draft-recovery",
                  "body": "Fixes #278", "isDraft": True}
            def fake_gh(args):
                if args[:2] == ["issue", "list"]: return [target]
                if args[:2] == ["pr", "list"]: return [pr]
                if args[:2] == ["pr", "view"]:
                    return {"headRefOid": "abc123", "isDraft": True}
                raise AssertionError(args)
            (root / "target").mkdir(exist_ok=True)
            (root / "target" / "synthetic-tests.log").write_text("1 passed, exit 0")
            phases = []
            def fake_model(name, *_args, **_kwargs):
                phases.append(name)
                if name == "preflight":
                    if preflight_crash:
                        raise RuntimeError("Synthetic exhausted agent quota")
                    if preflight_blocked:
                        return {"result": "BLOCKED_ENVIRONMENT",
                                "evidence": ["docker info exit 1: permission denied"],
                                "blocked_capabilities": ["docker_socket"]}
                    return {"result": "READY",
                            "evidence": ["socket bind and docker info exit 0"],
                            "blocked_capabilities": []}
                if name == "diagnose":
                    if diagnose_crash and phases.count("diagnose") == 1:
                        raise RuntimeError("synthetic diagnosis quota failure")
                    return {"verdict": "FINDINGS", "findings": ["Reproduced lost-update regression"],
                            "escalation_reason": "", "affected_areas": []}
                if name == "review":
                    if old_state:
                        return {"verdict": "FINDINGS", "findings": ["stale 401"],
                                "escalation_reason": "", "affected_areas": []}
                    return {"verdict": "PASS", "findings": [],
                            "escalation_reason": "", "affected_areas": []}
                if name == "remediate" and remediation_crash:
                    raise RuntimeError("synthetic remediation quota failure")
                if name == "closure":
                    return {"verdict": "PASS", "findings": [],
                            "escalation_reason": "", "affected_areas": []}
                if name == "tests":
                    # Model must produce new evidence in the directory created
                    # for this exact test attempt, never a previously saved log.
                    evidence_dir = Path(
                        _args[0].split("VALIDATION_EVIDENCE_DIR=", 1)[1].splitlines()[0])
                    evidence_dir.mkdir(parents=True, exist_ok=True)
                    (evidence_dir / "test.log").write_text("1 unit test passed; exit 0")
                    fresh_artifact = str((evidence_dir / "test.log").relative_to(root))
                    if test_crash:
                        raise RuntimeError("Synthetic output-schema execution error")
                    if fail_initial_tests and phases.count("tests") == 1:
                        return {"result": "FAIL", "evidence": ["repeatable assertion failure"],
                                "executions": []}
                    return {"result": "NOT_RUN" if fail_post_tests else "PASS",
                            "evidence": ["synthetic test environment unavailable"] if fail_post_tests else ["synthetic command exit 0"],
                            "executions": [] if fail_post_tests else [{
                                "command": "python -m unittest", "exit_code": 0,
                                "head": "abc123", "scope": "unit",
                                "artifact": fresh_artifact}]}
            from contextlib import ExitStack
            with ExitStack() as stack:
                mocks = [
                    (mod, "repo_root", {"return_value": root}),
                    (mod, "gh_json", {"side_effect": fake_gh}),
                    (mod, "prepare_worktree", {"return_value": (root, pr["headRefName"])}),
                    (mod, "safe_changes", {"side_effect": lambda _wt: (
                        ["web/src/accidental-change.ts"] if test_mutated_source and "tests" in phases
                        else []
                    )}),
                    (mod, "git", {"side_effect": lambda *_a: (
                        "nextsha" if head_advanced and "tests" in phases
                        else "abc123"
                    )}),
                    (mod, "checkpoint", {"return_value": False}),
                    (mod, "persist_review", {}),
                    (mod, "command", {"return_value": ""}),
                    (mod.shutil, "which", {"return_value": "/usr/bin/codex"}),
                    (mod, "codex_run", {"side_effect": fake_model}),
                ]
                for obj, name, kwargs in mocks:
                    stack.enter_context(patch.object(obj, name, **kwargs))
                args = Namespace(issue=278, execute=True, allow_astra_xhigh=False)
                if (fail_post_tests or preflight_blocked or preflight_crash or
                    test_crash or test_mutated_source or
                    diagnose_crash or remediation_crash or head_advanced):
                    with self.assertRaisesRegex(RuntimeError, "VALIDATION_BLOCKED"):
                        mod.run(args)
                    result = 2
                else:
                    result = mod.run(args)
            self.last_fake_state = json.loads(
                (root / "target/model-orchestration/issue-278/state.json").read_text())
            return result, phases

    def test_resumed_draft_pr_never_reimplements(self):
        result, phases = self.execute_fake_pr()
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["preflight", "tests", "review", "report"])

    def test_review_closure_only_after_new_regressions(self):
        result, phases = self.execute_fake_pr(old_state=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["review", "remediate", "preflight", "tests", "closure", "report"])

    def test_missing_post_remediation_evidence_blocks_closure(self):
        result, phases = self.execute_fake_pr(old_state=True, fail_post_tests=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["review", "remediate", "preflight", "tests"])

    def test_sandbox_preflight_blocks_before_expensive_tests(self):
        result, phases = self.execute_fake_pr(preflight_blocked=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight"])

    def test_interrupted_post_remediation_resumes_at_tests_without_reimplementing(self):
        result, phases = self.execute_fake_pr(resume_post_tests=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["preflight", "tests", "closure", "report"])
        self.assertNotIn("awaiting_post_remediation_validation", self.last_fake_state)

    def test_blocked_post_remediation_preserves_checkpoint_for_retry(self):
        result, phases = self.execute_fake_pr(old_state=True, fail_post_tests=True)
        self.assertEqual(result, 2)
        self.assertIn("awaiting_post_remediation_validation", self.last_fake_state)
        self.assertEqual(self.last_fake_state["blocked_validation"]["status"], "NOT_RUN")

    def test_real_test_failure_enters_independent_diagnosis_not_unbounded_retry(self):
        result, phases = self.execute_fake_pr(fail_initial_tests=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, [
            "preflight", "tests", "diagnose", "remediate",
            "preflight", "tests", "closure", "report",
        ])

    def test_stale_sha_does_not_reuse_previous_green_tests(self):
        result, phases = self.execute_fake_pr(stale_test_evidence=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["preflight", "tests", "review", "report"])
        self.assertEqual(self.last_fake_state["tests_for_head"], "abc123")

    def test_preflight_subprocess_crash_persists_retriable_checkpoint(self):
        result, phases = self.execute_fake_pr(preflight_crash=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight"])
        self.assertEqual(self.last_fake_state["blocked_validation"]["phase"], "preflight")
        self.assertEqual(self.last_fake_state["blocked_validation"]["status"], "BLOCKED_EXECUTION")

    def test_test_subprocess_crash_persists_retriable_checkpoint(self):
        result, phases = self.execute_fake_pr(test_crash=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight", "tests"])
        self.assertEqual(self.last_fake_state["blocked_validation"]["phase"], "tests")
        self.assertEqual(self.last_fake_state["blocked_validation"]["status"], "BLOCKED_EXECUTION")

    def test_test_agent_mutations_cannot_receive_green_head_evidence(self):
        result, phases = self.execute_fake_pr(test_mutated_source=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight", "tests"])
        self.assertEqual(self.last_fake_state["blocked_validation"]["status"], "BLOCKED_MUTATION")
        self.assertNotIn("tests", self.last_fake_state["completed"])

    def test_head_advances_while_tests_run_never_credit_new_commit(self):
        result, phases = self.execute_fake_pr(head_advanced=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight", "tests"])
        self.assertEqual(self.last_fake_state["blocked_validation"]["status"], "BLOCKED_HEAD_CHANGED")

    def test_pending_post_remediation_retargets_new_clean_head(self):
        result, phases = self.execute_fake_pr(resume_head_advanced=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["preflight", "tests", "closure", "report"])
        self.assertEqual(self.last_fake_state["tests_for_head"], "abc123")

    def test_interrupted_diagnosis_preserves_failed_test_evidence(self):
        result, phases = self.execute_fake_pr(fail_initial_tests=True, diagnose_crash=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight", "tests", "diagnose"])
        self.assertEqual(self.last_fake_state["awaiting_diagnosis"]["source"], "initial")
        self.assertEqual(self.last_fake_state["blocked_validation"]["phase"], "diagnose")

    def test_diagnosis_checkpoint_resumes_without_repeating_failed_tests(self):
        result, phases = self.execute_fake_pr(retry_diagnosis=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["diagnose", "remediate", "preflight", "tests", "closure", "report"])
        self.assertNotIn("awaiting_diagnosis", self.last_fake_state)

    def test_remediation_failure_spends_budget_before_error_and_preserves_wip(self):
        result, phases = self.execute_fake_pr(old_state=True, remediation_crash=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["review", "remediate"])
        self.assertEqual(self.last_fake_state["remediation_attempts"], 2)
        self.assertEqual(self.last_fake_state["blocked_validation"]["phase"], "remediate")
        self.assertIn("remediation_wip_head", self.last_fake_state)

    def test_interrupted_remediation_resumes_wip_under_bounded_budget(self):
        result, phases = self.execute_fake_pr(
            resume_remediation_wip=True, remediation_crash=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["remediate"])
        self.assertEqual(self.last_fake_state["remediation_attempts"], 2)
        self.assertEqual(self.last_fake_state["blocked_validation"]["phase"], "remediate")

    def test_old_result_file_does_not_survive_fresh_codex_invocation(self):
        import json
        import subprocess
        with TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "tests-final.json").write_text(json.dumps({
                "result": "PASS", "evidence": ["OLD HEAD passed"],
                "executions": [],
            }))
            with patch.object(mod.subprocess, "run",
                              return_value=subprocess.CompletedProcess(["codex"], 0)):
                with self.assertRaisesRegex(RuntimeError, "route UNVERIFIED"):
                    mod.codex_run("tests", "synthetic", root, root, schema=mod.TESTS_SCHEMA)
            attempts = list(root.glob("tests-*/route-attestation.json"))
            self.assertEqual(len(attempts), 1)
            self.assertEqual(json.loads(attempts[0].read_text())["status"], "UNVERIFIED")

    def test_codex_route_mismatch_blocks_before_accepting_fresh_output(self):
        import subprocess
        with TemporaryDirectory() as directory:
            root = Path(directory)
            def simulated_process(args, **kwargs):
                output = Path(args[args.index("--output-last-message") + 1])
                output.write_text("SYNTHETIC_SUCCESS")
                return subprocess.CompletedProcess(args, 0)
            with (patch.object(mod.subprocess, "run", side_effect=simulated_process) as runner,
                  patch.object(mod, "attest", return_value={
                      "status": "MISMATCH", "observed": {"model": "wrong"}}) as verify):
                with self.assertRaisesRegex(RuntimeError, "route MISMATCH"):
                    mod.codex_run("report", "synthetic", root, root)
                self.assertIsNot(runner.call_args.kwargs["stderr"], subprocess.STDOUT)
                self.assertEqual(verify.call_args.kwargs["cwd"], root)
                self.assertIsInstance(verify.call_args.kwargs["started_ns"], int)
            proofs = list(root.glob("report-*/route-attestation.json"))
            self.assertEqual(len(proofs), 1)
            self.assertEqual(__import__("json").loads(proofs[0].read_text())["status"],
                             "MISMATCH")

    def test_codex_verified_route_with_fresh_output_succeeds(self):
        import subprocess
        with TemporaryDirectory() as directory:
            root = Path(directory)
            def simulated_process(args, **kwargs):
                Path(args[args.index("--output-last-message") + 1]).write_text("SYNTHETIC_SUCCESS")
                return subprocess.CompletedProcess(args, 0)
            with (patch.object(mod.subprocess, "run", side_effect=simulated_process),
                  patch.object(mod, "attest", return_value={
                      "status": "VERIFIED_PROVIDER_REPORTED",
                      "observed": {"model": "gpt-6-luna", "effort": "medium"}})):
                self.assertIsNone(mod.codex_run("report", "synthetic", root, root))

    def test_codex_timeout_persists_evidence_and_never_succeeds(self):
        import subprocess
        with TemporaryDirectory() as directory:
            root = Path(directory)
            with (patch.object(mod.subprocess, "run",
                               side_effect=subprocess.TimeoutExpired("codex", 180)),
                  patch.object(mod, "attest", return_value={
                      "status": "UNVERIFIED", "observed": None})):
                with self.assertRaisesRegex(RuntimeError, "timed out"):
                    mod.codex_run("report", "synthetic", root, root)
            self.assertEqual(len(list(root.glob("report-*/route-attestation.json"))), 1)

    def test_codex_launcher_error_still_persists_unverified_receipt(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            with patch.object(mod.subprocess, "run",
                              side_effect=FileNotFoundError("codex not available")):
                with self.assertRaises(FileNotFoundError):
                    mod.codex_run("report", "synthetic", root, root)
            receipts = list(root.glob("report-*/route-attestation.json"))
            self.assertEqual(len(receipts), 1)
            self.assertEqual(__import__("json").loads(receipts[0].read_text())["status"],
                             "UNVERIFIED")

    def test_codex_interrupt_preserves_receipt_and_propagates(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            with patch.object(mod.subprocess, "run", side_effect=KeyboardInterrupt):
                with self.assertRaises(KeyboardInterrupt):
                    mod.codex_run("report", "synthetic", root, root)
            receipts = list(root.glob("report-*/route-attestation.json"))
            self.assertEqual(len(receipts), 1)
            self.assertEqual(__import__("json").loads(receipts[0].read_text())["status"],
                             "UNVERIFIED")

    def test_prompts_prohibit_merging_and_recursive_calls(self):
        sample = issue(278, "status:ready")
        message = mod.prompt("implement", sample, None, Path("/tmp/evidence"))
        self.assertIn("Never merge", message)
        self.assertIn("Do not invoke the orchestrator recursively", message)
        self.assertIn("Do not run git commit/push", message)

if __name__ == "__main__":
    unittest.main()
