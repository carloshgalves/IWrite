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
        # Large implementation slices must not be killed midway through
        # focused backend, frontend, and isolated browser checks.
        self.assertGreaterEqual(mod.ROUTES["implement"][2], 3600)
        self.assertGreaterEqual(mod.ROUTES["remediate"][2], 3600)
        self.assertGreaterEqual(mod.ROUTES["tests"][2], 1800)
        self.assertGreaterEqual(mod.ROUTES["review"][2], 1800)

    def test_validation_prompt_requires_docker_cleanup_and_teardown_proof(self):
        message = mod.prompt("tests", issue(304), None, Path("/tmp/evidence"))
        self.assertIn("Remove EVERY newly created", message)
        self.assertIn("Teardown verification failure prohibits PASS", message)
        self.assertIn("Never prune or touch pre-existing resources", message)

    def test_implementation_prompt_resumes_prior_timeout_wip(self):
        message = mod.prompt("implement", issue(111), None, Path("/tmp/agent-evidence"))
        self.assertIn("CONTINUE that work", message)
        self.assertIn("tests stage owns comprehensive validation", message)

    def test_resumable_pr_first_and_priority(self):
        issues = [issue(10, "status:ready", "priority:P0"),
                  issue(20, "status:in-progress", "priority:P0")]
        prs = [{"number": 32, "headRefName": "feat/20-current", "body": "",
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
        prs = [{"number": 294, "headRefName": "feat/278-draft-recovery",
                "body": "Part of #274", "isDraft": True}]
        self.assertEqual(mod.linked_pr(278, prs)["number"], 294)
        self.assertIsNone(mod.linked_pr(274, prs))

    def test_ci_only_pr_does_not_steal_issue_236(self):
        ci = {
            "number": 288, "headRefName": "ci/236-freellmapi-cloud-bounded-sessions-20261022",
            "title": "ci(agents): FreeLLMAPI workflow for issue #236",
            "body": "Issue #236: automate workflow; not an editor implementation",
            "isDraft": True,
        }
        self.assertIsNone(mod.linked_pr(236, [ci]))
        actual = {"number": 400, "headRefName": "feat/236-scene-navigation",
                  "title": "feat(editor): previous and next scene",
                  "body": "Fixes #236", "isDraft": True}
        self.assertEqual(mod.linked_pr(236, [ci, actual])["number"], 400)
        picked, selected_pr = mod.pick_issue([
            issue(236, "status:ready", "priority:P2"),
            issue(300, "status:ready", "priority:P0"),
        ], [ci])
        self.assertEqual(picked["number"], 300)
        self.assertIsNone(selected_pr)

    def test_mislinked_ci_checkpoint_is_archived_not_reused(self):
        import json
        with TemporaryDirectory() as directory:
            root = Path(directory)
            state_file = root / "state.json"
            legacy = {
                "parent": 236, "issue": 236, "cycles": 0,
                "completed": ["tickets", "implement"], "escalated": False,
                "branch": "ci/236-freellmapi-cloud-bounded-sessions-20261022",
                "resume_kind": "existing_pr_validate_first",
            }
            state_file.write_text(json.dumps(legacy))
            repaired = mod.reconcile_pr_checkpoint(
                legacy, issue(236, "status:ready", "area:ux"),
                None, root, state_file)
            self.assertEqual(repaired["completed"], [])
            self.assertEqual(repaired["issue"], 236)
            self.assertEqual(json.loads((root / "state-unrelated-pr.json").read_text()), legacy)
            self.assertEqual(json.loads(state_file.read_text())["completed"], [])

    def test_unrelated_branch_cannot_replace_genuine_feature_checkpoint(self):
        with TemporaryDirectory() as directory:
            state = {"branch": "ci/236-automation", "completed": ["implement"]}
            pr = {"headRefName": "feat/236-navigation"}
            with self.assertRaisesRegex(RuntimeError, "conflicts"):
                mod.reconcile_pr_checkpoint(
                    state, issue(236), pr, Path(directory),
                    Path(directory) / "state.json")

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

    def test_all_codex_output_schemas_are_strictly_accepted(self):
        # A missing required property caused HTTP 400 AFTER 71 frontend and
        # 123 backend tests had run in #304. Catch schema drift at startup.
        for schema in (
            mod.TICKET_SCHEMA, mod.TESTS_SCHEMA,
            mod.PREFLIGHT_SCHEMA, mod.REVIEW_SCHEMA,
        ):
            with self.subTest(schema=schema["properties"].keys()):
                mod.assert_codex_schema_compatible(schema)
        self.assertIn("blockers", mod.TESTS_SCHEMA["required"])

    def test_schema_validation_rejects_unrequired_nested_properties(self):
        faulty = {
            "type": "object", "additionalProperties": False,
            "required": ["result"],
            "properties": {
                "result": {"type": "string"},
                "executions": {"type": "array", "items": {
                    "type": "object", "additionalProperties": False,
                    "required": ["command"],
                    "properties": {
                        "command": {"type": "string"},
                        "exit_code": {"type": "integer"},
                    },
                }},
            },
        }
        with self.assertRaisesRegex(ValueError, "required must list every property"):
            mod.assert_codex_schema_compatible(faulty)
        faulty["required"].append("executions")
        with self.assertRaisesRegex(ValueError, "executions"):
            mod.assert_codex_schema_compatible(faulty)

    def test_split_child_checkpoint_survives_parent_resume(self):
        import json
        with TemporaryDirectory() as directory:
            root = Path(directory)
            state_path = root / "state.json"
            state = {
                "parent": 111, "issue": 304,
                "completed": ["tickets", "implement"],
                "branch": "agent/orchestrate/issue-304",
                "worktree": "/tmp/worktrees/issue-304",
                "blocked_validation": {
                    "head": "7b1d162", "phase": "tests",
                    "status": "BLOCKED_EXECUTION", "evidence": ["invalid schema"],
                },
            }
            state_path.write_text(json.dumps(state))
            returned = mod.reconcile_pr_checkpoint(
                state, issue(111, "status:ready"), None, root, state_path)
            self.assertEqual(returned, state)
            self.assertEqual(returned["completed"], ["tickets", "implement"])
            self.assertEqual(returned["branch"], "agent/orchestrate/issue-304")
            self.assertFalse((root / "state-unrelated-pr.json").exists())
            self.assertEqual(json.loads(state_path.read_text()), state)

    def test_split_child_mismatch_blocks_without_archiving(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            state = {
                "parent": 111, "issue": 304, "completed": ["tickets", "implement"],
                "branch": "agent/orchestrate/issue-300",
            }
            with self.assertRaisesRegex(RuntimeError, "Split child checkpoint branch mismatch"):
                mod.reconcile_pr_checkpoint(state, issue(111), None,
                                            root, root / "state.json")
            self.assertFalse((root / "state-unrelated-pr.json").exists())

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
                        resume_remediation_wip=False,
                        preflight_optional=False):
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
            pr = {"number": 294, "headRefName": "feat/278-draft-recovery",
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
                    blocked_test = fail_post_tests or (preflight_blocked and not preflight_optional)
                    return {"result": "NOT_RUN" if blocked_test else "PASS",
                            "evidence": ["synthetic integration NOT_RUN after focused tests"] if blocked_test else ["synthetic command exit 0"],
                            "executions": [] if blocked_test else [{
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
                if (fail_post_tests or (preflight_blocked and not preflight_optional) or
                    preflight_crash or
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

    def test_unavailable_sandbox_capability_does_not_block_independent_tests(self):
        result, phases = self.execute_fake_pr(preflight_blocked=True)
        self.assertEqual(result, 2)
        self.assertEqual(phases, ["preflight", "tests"])
        self.assertEqual(self.last_fake_state["blocked_validation"]["status"], "NOT_RUN")
        self.assertEqual(self.last_fake_state["preflight_warning"]["blocked_capabilities"], ["docker_socket"])

    def test_nonessential_capability_denial_can_still_pass_unit_only_scope(self):
        result, phases = self.execute_fake_pr(
            preflight_blocked=True, preflight_optional=True)
        self.assertEqual(result, 0)
        self.assertEqual(phases, ["preflight", "tests", "review", "report"])
        self.assertIn("preflight_warning", self.last_fake_state)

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
                              return_value=subprocess.CompletedProcess(["codex"], 0)), \
                 patch.dict(mod.os.environ, {"IWRITE_ORCHESTRATOR_NO_LIVE": "1"}):
                with self.assertRaisesRegex(RuntimeError, "no fresh output"):
                    mod.codex_run("tests", "synthetic", root, root, schema=mod.TESTS_SCHEMA)

    def test_prompts_prohibit_merging_and_recursive_calls(self):
        sample = issue(278, "status:ready")
        message = mod.prompt("implement", sample, None, Path("/tmp/evidence"))
        self.assertIn("Never merge", message)
        self.assertIn("Do not invoke the orchestrator recursively", message)
        self.assertIn("Do not run git commit/push", message)

if __name__ == "__main__":
    unittest.main()
