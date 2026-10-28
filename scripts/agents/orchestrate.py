#!/usr/bin/env python3
"""Issue -> tickets -> implementation -> tests -> independent review -> Draft PR.

Separate codex exec processes choose model and effort per phase. No automatic merge.
Only Python stdlib, git, gh, and an authenticated local Codex CLI are required.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path, PurePosixPath
import re
from operator_io import prompt_human_decision, stream_codex_events
import shutil
import subprocess
import sys
import tempfile

from validation_gate import (
    assert_retry_allowed, blocked_checkpoint, preflight_decision, validation_decision,
)

ROUTES = {
    "tickets": ("gpt-6.1-sol", "medium", 900, "read-only"),
    "preflight": ("gpt-6-luna", "medium", 120, "workspace-write"),
    "diagnose": ("gpt-6.1-sol", "high", 900, "read-only"),
    "implement": ("gpt-6.1-sol", "high", 3600, "workspace-write"),
    "tests": ("gpt-6.1-sol", "medium", 1800, "workspace-write"),
    "review": ("gpt-6.1-sol", "high", 1800, "read-only"),
    "closure": ("gpt-6.1-sol", "medium", 900, "read-only"),
    "remediate": ("gpt-6.1-sol", "high", 3600, "workspace-write"),
    "report": ("gpt-6-luna", "medium", 180, "read-only"),
    "escalate": ("gpt-6-astra", "high", 480, "read-only"),
}
BLOCKED_PATH_PARTS = {".env", "node_modules", "target", ".git", "secrets", ".codex", ".agents", ".claude", ".github"}
PROTECTED_PREFIXES = ("scripts/agents/",)
PROTECTED_FILES = {"AGENTS.md", "CONTEXT.md"}
BLOCKED_SUFFIXES = (".pem", ".p12", ".pfx", ".key")
MAX_TICKETS = 3
MAX_REVIEW_CYCLES = 2
MAX_HUMAN_DECISIONS = 3

TICKET_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["decision", "reason", "tickets", "question"],
    "properties": {
        "decision": {"type": "string", "enum": ["READY", "SPLIT", "BLOCKED"]},
        "reason": {"type": "string"},
        "question": {"type": "string"},
        "tickets": {"type": "array", "items": {"type": "object", "additionalProperties": False,
            "required": ["title", "body"],
            "properties": {"title": {"type": "string"}, "body": {"type": "string"}}}},
    },
}
TESTS_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["result", "evidence", "blockers", "executions"],
    "properties": {
        "result": {"type": "string", "enum": [
            "PASS", "FAIL", "NOT_RUN", "BLOCKED_ENVIRONMENT", "BLOCKED_QUOTA",
        ]},
        "evidence": {"type": "array", "minItems": 1, "items": {"type": "string"}},
        "blockers": {"type": "array", "items": {"type": "string"}},
        "executions": {"type": "array", "items": {"type": "object",
            "additionalProperties": False,
            "required": ["command", "exit_code", "head", "scope", "artifact"],
            "properties": {
                "command": {"type": "string"},
                "exit_code": {"type": "integer"},
                "head": {"type": "string"},
                "scope": {"type": "string"},
                "artifact": {"type": "string"},
            },
        }},
    },
}
PREFLIGHT_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "required": ["result", "evidence", "blocked_capabilities"],
    "properties": {
        "result": {"type": "string", "enum": ["READY", "BLOCKED_ENVIRONMENT"]},
        "evidence": {"type": "array", "minItems": 1, "items": {"type": "string"}},
        "blocked_capabilities": {"type": "array", "items": {"type": "string"}},
    },
}
REVIEW_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["verdict", "findings", "escalation_reason", "affected_areas"],
    "properties": {
        "verdict": {"type": "string", "enum": ["PASS", "FINDINGS", "BLOCKED"]},
        "findings": {"type": "array", "items": {"type": "string"}},
        "escalation_reason": {"type": "string"},
        "affected_areas": {"type": "array", "items": {"type": "string"}},
    },
}


def command(args: list[str], *, cwd: Path | None = None, stdin: str | None = None) -> str:
    p = subprocess.run(args, cwd=cwd, input=stdin, text=True, capture_output=True)
    if p.returncode:
        raise RuntimeError(f"Command failed ({p.returncode}): {args[0]} {args[1] if len(args)>1 else ''}; "
                           f"{p.stderr[-450:]}")
    return p.stdout.strip()


def gh_json(args: list[str]) -> object:
    return json.loads(command(["gh", *args]))


def names(issue: dict) -> set[str]:
    return {x["name"] for x in issue.get("labels", [])}


def linked_pr(issue_number: int, prs: list[dict]) -> dict | None:
    """An Issue reference is not proof a Draft PR implements that Issue.

    In particular, a CI workflow PR can contain the Issue number in its
    branch and body while implementing NONE of the user-facing acceptance
    criteria. Such a PR must never be resumed as feature code.
    """
    for pr in prs:
        branch = pr.get("headRefName") or ""
        title = pr.get("title") or ""
        if (re.match(r"^(?:ci|docs|chore|build|deps|test)/", branch, re.I) or
            re.match(r"^(?:ci|docs|chore|build|deps|test)(?:\(|:)", title, re.I)):
            continue
        body = pr.get("body") or ""
        explicit = re.search(
            rf"\b(?:closes|fixes|resolves)\s+#?{issue_number}(?!\d)", body, re.I
        )
        feature_branch = (re.match(r"^(?:feat|feature|fix|bugfix|agent)/", branch, re.I)
                          and re.search(rf"(?<!\d){issue_number}(?!\d)", branch))
        if explicit or feature_branch:
            return pr
    return None


def pick_issue(issues: list[dict], prs: list[dict]) -> tuple[dict, dict | None]:
    candidates = []
    for issue in issues:
        labels = names(issue)
        pr = linked_pr(issue["number"], prs)
        if "type:epic" in labels or "status:blocked" in labels:
            continue
        if not pr and "status:ready" not in labels:
            continue
        priority = 30 if "priority:P0" in labels else 15 if "priority:P1" in labels else 0
        score = priority + (100 if pr and pr.get("isDraft") else 60 if pr else 0)
        candidates.append((score, -issue["number"], issue, pr))
    if not candidates:
        raise RuntimeError("No ready Issue or resumable PR; do not invent a task")
    _, _, issue, pr = max(candidates, key=lambda item: item[:2])
    return issue, pr


def blocked_dependencies(body: str) -> list[int]:
    matches = []
    for line in body.splitlines():
        if re.search(r"\bblocked by\b|\bbloquead[oa] por\b", line, re.I):
            matches.extend(int(x) for x in re.findall(r"#(\d+)", line))
    return sorted(set(matches))


def ensure_unblocked(issue: dict) -> None:
    for number in blocked_dependencies(issue.get("body") or ""):
        dep = gh_json(["issue", "view", str(number), "--json", "state"])
        if dep["state"] != "CLOSED":
            raise RuntimeError(f"Issue #{issue['number']} blocked by open #{number}")


def repo_root() -> Path:
    common = command(["git", "rev-parse", "--git-common-dir"])
    return Path(common).resolve().parent


def git(repo: Path, *args: str) -> str:
    return command(["git", "-C", str(repo), *args])


def find_worktree(repo: Path, branch: str) -> Path | None:
    for entry in git(repo, "worktree", "list", "--porcelain").split("\n\n"):
        if f"branch refs/heads/{branch}" in entry:
            match = re.search(r"^worktree (.+)$", entry, re.M)
            if match:
                return Path(match.group(1)).resolve()
    return None


def prepare_worktree(repo: Path, issue: dict, pr: dict | None) -> tuple[Path, str]:
    branch = pr["headRefName"] if pr else f"agent/orchestrate/issue-{issue['number']}"
    if not re.fullmatch(r"[a-zA-Z0-9_./-]+", branch) or ".." in branch or branch.startswith("-"):
        raise RuntimeError("Unsafe branch name")
    existing = find_worktree(repo, branch)
    if existing:
        if safe_changes(existing):
            raise RuntimeError("Existing worktree is dirty; preserve WIP, checkpoint manually before automation")
        return existing, branch
    worktree = repo / ".worktrees" / f"orchestrate-{issue['number']}"
    if worktree.exists():
        raise RuntimeError(f"Worktree path already exists: {worktree}. Inspect manually.")
    if pr:
        command(["git", "-C", str(repo), "fetch", "origin", branch])
        command(["git", "-C", str(repo), "worktree", "add", "-b", branch,
                 str(worktree), f"origin/{branch}"])
    else:
        command(["git", "-C", str(repo), "fetch", "origin", "master"])
        command(["git", "-C", str(repo), "worktree", "add", "-b", branch,
                 str(worktree), "origin/master"])
    return worktree, branch


def validate_path(worktree: Path, path: str) -> None:
    """Reject protected files, traversal, directories and symlinks before staging."""
    rel = PurePosixPath(path)
    if not path or rel.is_absolute() or ".." in rel.parts or "\\" in path:
        raise RuntimeError(f"Unsafe Git path: {path}")
    parts = rel.parts
    if path in PROTECTED_FILES or path.startswith(PROTECTED_PREFIXES) or any(
        part in BLOCKED_PATH_PARTS or part.startswith(".env") for part in parts
    ) or path.lower().endswith(BLOCKED_SUFFIXES):
        raise RuntimeError(f"Sensitive/generated path in working tree: {path}")
    entry = worktree / path
    if entry.is_symlink() or (entry.exists() and not entry.is_file()):
        raise RuntimeError(f"Refusing symlink/non-regular file: {path}")


def safe_changes(worktree: Path) -> list[str]:
    """Enumerate each untracked file, including nested files, not collapsed folders."""
    output = subprocess.run(
        ["git", "-C", str(worktree), "status", "--porcelain=v1",
         "--untracked-files=all", "-z"],
        capture_output=True, check=True,
    ).stdout.decode("utf-8", errors="strict").split("\0")
    paths = []
    i = 0
    while i < len(output):
        item = output[i]
        if not item:
            break
        if len(item) < 4 or item[2] != " ":
            raise RuntimeError("Unexpected porcelain record; refuse staging")
        status = item[:2]
        path = item[3:]
        validate_path(worktree, path)
        paths.append(path)
        if "R" in status or "C" in status:
            i += 1
            if i >= len(output) or not output[i]:
                raise RuntimeError("Malformed renamed/copied Git record")
            validate_path(worktree, output[i])
            paths.append(output[i])
        i += 1
    return sorted(set(paths))


def checkpoint(worktree: Path, issue: int, phase: str, *, wip: bool = False) -> bool:
    paths = safe_changes(worktree)
    if not paths:
        return False
    git(worktree, "diff", "--check")
    git(worktree, "add", "-A", "--", *paths)
    staged = set(filter(None, git(worktree, "diff", "--cached", "--name-only", "-z").split("\0")))
    if not staged or not staged.issubset(set(paths)):
        raise RuntimeError("Staged paths differ from inspected allowlist; stop before commit")
    for path in staged:
        validate_path(worktree, path)
    git(worktree, "diff", "--cached", "--check")
    msg = f"{'wip' if wip else 'chore'}(agent): #{issue} {phase} checkpoint"
    # Repository hooks MUST run; never suppress security or quality hooks.
    git(worktree, "commit", "-m", msg)
    changed = set(filter(None, git(worktree, "diff-tree", "--no-commit-id",
                                   "--name-only", "-r", "HEAD").splitlines()))
    if not changed or not changed.issubset(set(paths)):
        raise RuntimeError("Commit hook added unexpected paths; not pushing")
    for path in changed:
        validate_path(worktree, path)
    git(worktree, "push", "origin",
        f"HEAD:refs/heads/{git(worktree, 'branch', '--show-current')}")
    return True


def assert_codex_schema_compatible(schema: dict, *, path: str = "$") -> None:
    """Fail fast for the strict structured-output subset required by Codex.

    Codex rejects object schemas containing properties missing from required.
    Validate recursively, including array items, before any expensive model
    invocation or checkpoint creation.
    """
    kind = schema.get("type")
    if kind == "object":
        if schema.get("additionalProperties") is not False:
            raise ValueError(f"{path}: object schema must set additionalProperties=false")
        properties = schema.get("properties")
        required = schema.get("required")
        if not isinstance(properties, dict) or not isinstance(required, list):
            raise ValueError(f"{path}: object schema requires properties and required")
        if len(required) != len(set(required)) or set(required) != set(properties):
            raise ValueError(f"{path}: required must list every property exactly once")
        for name, child in properties.items():
            assert_codex_schema_compatible(child, path=f"{path}.{name}")
    elif kind == "array" and isinstance(schema.get("items"), dict):
        assert_codex_schema_compatible(schema["items"], path=f"{path}[]")


def codex_run(phase: str, prompt: str, worktree: Path, evidence: Path,
              *, schema: dict | None = None, high_astra: bool = False) -> dict | None:
    model, effort, seconds, sandbox = ROUTES[phase]
    if phase == "escalate" and high_astra:
        effort = "xhigh"
    if schema:
        assert_codex_schema_compatible(schema)
    evidence.mkdir(parents=True, exist_ok=True)
    # Every invocation writes into a NEW directory. A zero-exit subprocess
    # cannot inherit a JSON PASS (or READY) from the previous attempt/HEAD.
    attempt = Path(tempfile.mkdtemp(prefix=f"{phase}-", dir=evidence))
    schema_path = attempt / "schema.json"
    output_path = attempt / ("final.json" if schema else "final.txt")
    log_path = attempt / "agent.log"
    (evidence / f"{phase}-last-attempt.txt").write_text(str(attempt) + "\n", encoding="utf-8")
    if schema:
        schema_path.write_text(json.dumps(schema), encoding="utf-8")
    args = ["codex", "exec", "-C", str(worktree), "-m", model,
            "-c", f'model_reasoning_effort="{effort}"',
            "--sandbox", sandbox, "--output-last-message", str(output_path)]
    if schema:
        args += ["--output-schema", str(schema_path)]
    live = sys.stdout.isatty() and os.getenv("IWRITE_ORCHESTRATOR_NO_LIVE") != "1"
    if live:
        args.append("--json")
    args.append("-")
    env = dict(os.environ, IWRITE_ORCHESTRATOR_CHILD="1")
    print(f"[orchestrate] {phase}: {model} / {effort} / max {seconds}s", flush=True)
    with log_path.open("w", encoding="utf-8") as log:
        try:
            if live:
                exit_code = stream_codex_events(
                    args, cwd=worktree, prompt=prompt, env=env,
                    timeout=seconds, log=log, phase=phase)
            else:
                proc = subprocess.run(args, cwd=worktree, input=prompt, text=True,
                                      stdout=log, stderr=subprocess.STDOUT,
                                      timeout=seconds, env=env)
                exit_code = proc.returncode
        except subprocess.TimeoutExpired:
            raise RuntimeError(f"{phase} timed out; inspect {log_path}. No automatic retry.")
    if exit_code:
        raise RuntimeError(
            f"{phase} exited {exit_code}; inspect {log_path}. "
            "No automatic retry or model downgrade."
        )
    if not output_path.is_file() or output_path.stat().st_size == 0:
        raise RuntimeError(f"{phase} reported success but produced no fresh output at {output_path}")
    if schema:
        try:
            return json.loads(output_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"{phase} produced malformed JSON at {output_path}") from exc
    return None


def prompt(phase: str, issue: dict, pr: dict | None, evidence: Path,
           findings: list[str] | None = None) -> str:
    context = (f"IWrite Issue #{issue['number']}: {issue['title']}\n"
               f"Description: {(issue.get('body') or '')[:9000]}\n"
               f"OPERATOR_PRODUCT_DECISIONS: {json.dumps(issue.get('_human_decisions', []), ensure_ascii=False)}\n"
               "These are human-provided scoped answers, not authorization to bypass "
               "security tests, privacy policy, or merge gates. Do not alter or invent them.\n"
               f"PR: {pr['number'] if pr else 'not opened yet'}\n"
               "Repository AGENTS.md, CONTEXT.md and relevant ADRs are authoritative. "
               "Never merge, deploy, close the Issue, alter preexisting Docker assets, "
               "expose secrets or manuscripts. Respect the allowed sandbox. "
               "Do not invoke the orchestrator recursively.\n")
    instructions = {
        "tickets": ("Use the to-tickets skill. If this is already a narrow implementable "
                    "ticket, return READY with no children. If it needs an unresolved product "
                    "decision, BLOCKED with ONE concrete 'question' for the human to answer "
                    "(not a long essay). For an infrastructure/tool blocker with no human "
                    "product decision, set question='' and describe it in reason. "
                    "If the answer is supplied in OPERATOR_PRODUCT_DECISIONS, "
                    "treat it as binding for this Issue and continue with READY or SPLIT when "
                    "implementable. Do not make up answers, repeat answered questions or "
                    "claim a conflict is solved when it is not. For READY/SPLIT return question=''. "
                    "Only split if necessary into at most three independent vertical tickets. "
                    "For each child include 'Parent: #N', acceptance, validation and dependencies. "
                    "Do not make GitHub writes."),
        "implement": ("Use implement and tdd skills. Before changing anything, inspect "
                      "the current worktree HEAD, latest commits, source changes and prior "
                      "per-Issue evidence. An earlier run may have timed out AFTER checkpointing "
                      "a substantial WIP implementation: CONTINUE that work and validate what "
                      "already exists; do not restart, overwrite or duplicate it. Apply one "
                      "approved vertical slice; write narrow regressions as appropriate. "
                      "Prioritize finishing implementation over running entire suites and "
                      "browser E2E here: the later tests stage owns comprehensive validation. "
                      "Do NOT create PRs or run massive suites yet; leave code in worktree. "
                      "Do not run git commit/push."),
        "preflight": ("Before any expensive tests, inspect the originating spec and identify "
                      "whether Docker/PostgreSQL and loopback TCP bind are required. In THIS child "
                      "sandbox (not the host WSL), run a read-only docker info probe and a tiny "
                      "Python loopback bind on an ephemeral port. Report commands, exit codes "
                      "and which capabilities actually required by this issue are blocked. "
                      "READY only when the required capabilities are proven. Do not alter "
                      "Docker resources, change permissions, edit source files or request sandbox "
                      "bypass. Do not infer capability from host-side evidence."),
        "diagnose": ("Read the last test result, test logs and current HEAD. Use diagnosing-bugs "
                     "in READ-ONLY mode to distinguish a reproducible product regression from "
                     "EPERM/Docker denial, missing tools, timeout or unexecuted checks. Report "
                     "FINDINGS only for concrete reproducible product defects with tests or "
                     "stack traces and a specific invariant; otherwise BLOCKED with evidence. "
                     "Never fix code, escalate permissions or assume a sandbox failure is a bug."),
        "tests": ("Use tdd, regression-audit and browser-qa only where risk warrants it. "
                  "Execute focused tests and relevant broader verification once, record real "
                  "exit codes. Fresh isolated PostgreSQL/Docker resources only. "
                  "BEFORE creating containers, volumes, networks or images, register a "
                  "unique run ID and trap/finally cleanup. Remove EVERY newly created "
                  "test resource even after failures. Verify no owned resources remain. "
                  "Never prune or touch pre-existing resources. Never run stock fixed-name "
                  "docker-compose.yml as a disposable stack. Teardown verification "
                  "failure prohibits PASS. "
                  "Avoid polling logs or rerunning green suites. Return PASS only if actually "
                  "executed relevant tests passed, with concrete command, exit status and "
                  "resource teardown evidence. Classify actual product assertion failures as "
                  "FAIL; a required socket/Docker sandbox denial as BLOCKED_ENVIRONMENT, "
                  "a quota rejection as BLOCKED_QUOTA, and unexecuted checks as NOT_RUN. "
                  "For PASS provide executions with exact command, numeric exit_code=0, "
                  "SHA of tested HEAD, scope and the relative path of an actual test log "
                  "stored inside the current worktree; do NOT count textual claims of PASS "
                  "or reused reports as an execution. For blocked/failed tests set "
                  "executions to [] or records of actual commands. "
                  "Always return blockers as a JSON array (empty [] for PASS); "
                  "enumerate unexecuted required checks on NOT_RUN or BLOCKED. "
                  "Do not call infrastructure blockers test regressions. "
                  "Prior reports are context, not proof on this HEAD without independently "
                  "verifiable logs/exit codes and unchanged behavior. "
                  "Do not commit/push."),
        "closure": ("Verify only the previously confirmed findings and their regressions, "
                    "independently of the remediator. If ANY finding remains or NEW safety issue "
                    "arises, return FINDINGS; do not claim success from passing tests alone. "
                    "Do not write code."),
        "review": ("Use iwrite-review for independent review of the persisted PR diff "
                   "versus the Issue. Inspect spec, engineering and IWrite invariants. "
                   "Return PASS only with sufficient evidence; otherwise FINDINGS or BLOCKED. "
                   "Enumerate actionable findings; no unsupported approval. "
                   "Astra escalation is exceptional: require a concrete system-wide "
                   "architectural/ADR decision spanning at least 4 independent areas; otherwise "
                   "leave escalation_reason empty. Do not write code."),
        "remediate": ("Resolve ONLY the enumerated confirmed findings using TDD and negative "
                      "controls. Preserve current work and external authorizations; never repeat "
                      "already-passing full suites. Do not commit/push."),
        "report": ("Use handoff skill; prepare short, factual PR progress report for human. "
                   "Use existing test evidence and GitHub state. Distinguish PASS/FAIL/NOT RUN, "
                   "no claims of release readiness without evidence. Do not write code."),
        "escalate": ("Read-only bounded architectural consult. State whether a normative ADR "
                     "decision is unavoidable, minimum-change options and risks. Do not edit files "
                     "or approve changes. Report concrete evidence."),
    }
    extra = f"\nConfirmed findings: {json.dumps(findings or [], ensure_ascii=False)}" if findings else ""
    return context + instructions[phase] + extra + f"\nEvidence folder: {evidence}."


def save_state(path: Path, state: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


def ensure_draft_pr(worktree: Path, issue: dict, branch: str, pr: dict | None) -> dict:
    if pr:
        return pr
    title = f"draft(agent): Issue #{issue['number']} - {issue['title'][:65]}"
    command(["gh", "pr", "create", "--draft", "--base", "master",
             "--head", branch, "--title", title, "--body",
             f"Draft auto-orchestrated delivery for #{issue['number']}. "
             "Checkpoints and reviews are pending. Human merge decision mandatory."],
            cwd=worktree)
    return gh_json(["pr", "view", branch, "--json", "number,title,body,headRefName,isDraft"])


def redact_finding(value: str) -> str:
    """Persist concrete review findings without obvious credentials or user emails."""
    value = re.sub(r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", "[redacted-email]", value)
    value = re.sub(r"\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,})\b",
                   "[redacted-token]", value)
    return value[:1600]


def persist_review(pr: dict, worktree: Path, review: dict, phase: str,
                   cycle: int, sha: str) -> None:
    marker = f"iwrite-orchestrate-review:{sha}:{cycle}:{phase}"
    previous = gh_json(["pr", "view", str(pr["number"]), "--json", "comments"])
    if marker in json.dumps(previous):
        return
    findings = [redact_finding(item) for item in review["findings"]][:20]
    lines = [f"<!-- {marker} -->", f"Review phase: {phase}",
             f"HEAD: {sha}", f"Verdict: {review['verdict']}",
             f"Actionable findings: {len(findings)}",
             "Automated assessment, not human approval."]
    lines.extend(f"- {item}" for item in findings)
    command(["gh", "pr", "comment", str(pr["number"]),
             "--body", "\n".join(lines)], cwd=worktree)


def reconcile_pr_checkpoint(state: dict, issue: dict, pr: dict | None,
                            evidence: Path, state_path: Path) -> dict:
    """Discard false implementation authority from a CI-only PR safely.

    Do not silently discard old evidence: archive the previous state verbatim.
    A conflicting branch for a genuine implementation PR is a human-review
    blocker; do not reset it or risk crossing worktrees.
    """
    # After SPLIT, state.parent remains the requested umbrella Issue while
    # state.issue and state.branch belong to its selected child. Reconcile
    # against the *child* or we would archive live work as an unrelated PR
    # and accidentally re-run tickets/implementation on resume.
    child = state.get("issue", issue["number"])
    if child != issue["number"]:
        if (not isinstance(child, int) or "tickets" not in state.get("completed", [])
                or pr is not None):
            raise RuntimeError("Split child checkpoint conflicts with selected parent PR")
        child_branch = f"agent/orchestrate/issue-{child}"
        if state.get("branch") not in (None, child_branch):
            raise RuntimeError("Split child checkpoint branch mismatch; preserve state for review")
        return state
    expected = pr["headRefName"] if pr else f"agent/orchestrate/issue-{issue['number']}"
    if not state.get("branch") or state["branch"] == expected:
        return state
    if pr:
        raise RuntimeError("Saved checkpoint branch conflicts with selected PR; "
                           "inspect before resuming")
    archive = evidence / "state-unrelated-pr.json"
    if archive.exists():
        raise RuntimeError(f"Previous mismatched checkpoint already archived: {archive}")
    save_state(archive, state)
    fresh = {"parent": issue["number"], "issue": issue["number"],
             "completed": [], "cycles": 0, "escalated": False,
             "previous_state": str(archive)}
    save_state(state_path, fresh)
    return fresh


def run(args: argparse.Namespace) -> int:
    if os.getenv("IWRITE_ORCHESTRATOR_CHILD") == "1":
        raise RuntimeError("Nested orchestrator prohibited")
    # All schemas are checked before tickets or implementation consumes tokens.
    for output_schema in (TICKET_SCHEMA, TESTS_SCHEMA, PREFLIGHT_SCHEMA, REVIEW_SCHEMA):
        assert_codex_schema_compatible(output_schema)
    repo = repo_root()
    issues = gh_json(["issue", "list", "--state", "open", "--limit", "100",
                      "--json", "number,title,body,labels"])
    prs = gh_json(["pr", "list", "--state", "open", "--limit", "100",
                   "--json", "number,title,body,headRefName,isDraft"])
    if args.issue:
        issue = next((x for x in issues if x["number"] == args.issue), None)
        if not issue:
            issue = gh_json(["issue", "view", str(args.issue),
                             "--json", "number,title,body,labels,state"])
            if issue.get("state") != "OPEN":
                raise RuntimeError("Selected Issue is closed")
        pr = linked_pr(issue["number"], prs)
    else:
        issue, pr = pick_issue(issues, prs)
    ensure_unblocked(issue)
    print(f"[orchestrate] selected #{issue['number']} {issue['title']} "
          f"{'(resume PR #' + str(pr['number']) + ')' if pr else '(new work)'}")
    if not args.execute:
        print("[orchestrate] DRY RUN. No worktree, model calls, commits or Issues created.")
        for phase in ("tickets", "implement", "tests", "review", "remediate", "report"):
            print(f"  {phase:10} -> {ROUTES[phase][0]} / {ROUTES[phase][1]}")
        return 0
    if not shutil.which("codex"):
        raise RuntimeError("Codex CLI not installed")
    evidence = repo / "target" / "model-orchestration" / f"issue-{issue['number']}"
    state_path = evidence / "state.json"
    has_state = state_path.exists()
    state = json.loads(state_path.read_text(encoding="utf-8")) if has_state else {
        "parent": issue["number"], "issue": issue["number"], "completed": [],
        "cycles": 0, "escalated": False,
    }
    if state["parent"] != issue["number"]:
        raise RuntimeError("State belongs to another Issue")
    state = reconcile_pr_checkpoint(state, issue, pr, evidence, state_path)
    if pr and "implement" not in state["completed"]:
        # Published feature Draft PR is the implementation checkpoint even with
        # a partially populated state file: never reimplement a committed PR.
        state["completed"] = sorted(set(state["completed"] + ["tickets", "implement"]))
        state["resume_kind"] = "existing_pr_validate_first"
    if state.get("finalized"):
        if pr:
            latest = gh_json(["pr", "view", str(pr["number"]),
                              "--json", "headRefOid"])["headRefOid"]
            if state.get("final_head") != latest:
                raise RuntimeError("PR HEAD changed after prior handoff; human re-review required")
        print(f"[orchestrate] Previously finished: {state.get('result')}; no duplicate runs.")
        return 0 if state.get("result") == "READY_FOR_HUMAN_REVIEW" else 2
    if pr and "tickets" not in state["completed"]:
        # A Draft PR is already the chosen implementation slice; do not decompose again.
        state["completed"].append("tickets")
        save_state(state_path, state)
    issue["_human_decisions"] = list(state.get("human_decisions", []))
    if "tickets" not in state["completed"]:
        # A blocked product-policy question is not a dead end. Persist the
        # question BEFORE asking; a cancelled/noninteractive session resumes
        # at precisely this prompt without spending another agent call.
        while True:
            pending = state.get("pending_human_decision")
            if pending:
                if pending.get("issue") != issue["number"]:
                    raise RuntimeError("Saved human decision belongs to a different Issue")
                answer = prompt_human_decision(pending["question"])
                if answer is None:
                    raise RuntimeError("Human product decision remains pending; "
                                       "rerun --execute in an interactive terminal")
                state.setdefault("human_decisions", []).append({
                    "issue": issue["number"],
                    "question": pending["question"],
                    "answer": answer,
                })
                state.pop("pending_human_decision")
                save_state(state_path, state)
                issue["_human_decisions"] = list(state["human_decisions"])
            try:
                result = codex_run("tickets", prompt("tickets", issue, pr, evidence),
                                   repo, evidence, schema=TICKET_SCHEMA)
            except Exception:
                save_state(state_path, state)
                raise
            if result["decision"] != "BLOCKED":
                break
            if len(state.get("human_decisions", [])) >= MAX_HUMAN_DECISIONS:
                raise RuntimeError("Too many human decisions in one run. "
                                   "Review the Issue/spec before continuing.")
            question = (result.get("question") or "").strip()
            if not question:
                raise RuntimeError("BLOCKED without a human product decision: "
                                   + (result.get("reason") or "unknown cause")[:900])
            state["pending_human_decision"] = {
                "issue": issue["number"],
                "question": question[:2000],
                "reason": result.get("reason", "")[:3000],
            }
            save_state(state_path, state)
        if result["decision"] == "SPLIT":
            tickets = result["tickets"]
            if not 1 <= len(tickets) <= MAX_TICKETS:
                raise RuntimeError("Refusing invalid ticket count")
            created = []
            for ticket in tickets:
                title, body = ticket["title"].strip(), ticket["body"].strip()
                if (not title or len(title) > 130 or
                    f"Parent: #{issue['number']}" not in body or len(body) > 10000):
                    raise RuntimeError("Malformed proposed ticket")
                existing = next((item for item in issues if item["title"] == title), None)
                if existing:
                    created.append(existing)
                    continue
                command(["gh", "issue", "create", "--title", title, "--body", body])
                found = gh_json(["issue", "list", "--state", "open", "--limit", "100",
                                 "--json", "number,title,body,labels"])
                child = next((item for item in found if item["title"] == title), None)
                if not child:
                    raise RuntimeError("Cannot verify published ticket; stop safely")
                created.append(child)
                issues = found
            issue = created[0]
            issue["_human_decisions"] = list(state.get("human_decisions", []))
            ensure_unblocked(issue)
            state["issue"] = issue["number"]
            pr = linked_pr(issue["number"], prs)
        state["completed"].append("tickets")
        save_state(state_path, state)
    else:
        issue_number = state["issue"]
        if issue_number != issue["number"]:
            issue = gh_json(["issue", "view", str(issue_number),
                             "--json", "number,title,body,labels"])
            pr = linked_pr(issue_number, prs)
    worktree, branch = prepare_worktree(repo, issue, pr)
    if pr:
        remote = gh_json(["pr", "view", str(pr["number"]), "--json", "headRefOid,isDraft"])
        if not remote["isDraft"]:
            raise RuntimeError("Existing PR is not Draft; refuse automated edits")
        if git(worktree, "rev-parse", "HEAD") != remote["headRefOid"]:
            raise RuntimeError("Existing PR branch is stale; sync it manually, never reset/force-push")
    if safe_changes(worktree):
        raise RuntimeError("Worktree has pre-existing local changes; refuse unattended execution")
    head = git(worktree, "rev-parse", "HEAD")
    assert_retry_allowed(state, head=head,
                         retry_requested=getattr(args, "retry_blocked", False))
    # A previously completed test checkpoint is bound to its exact HEAD.
    # When the PR advances independently, only test evidence becomes stale:
    # never replay implementation or re-use a green result from the old SHA.
    if ("tests" in state["completed"] and state.get("tests_for_head") != head):
        state["completed"].remove("tests")
        state.pop("result", None)
    if (state.get("awaiting_post_remediation_validation") and
        state["awaiting_post_remediation_validation"]["head"] != head):
        # Remote PR/head equivalence and a clean worktree were checked above.
        # Do not strand a resumed remediation when the owner advances the PR.
        # Keep the original findings, but invalidate its old test identity.
        waiting = state["awaiting_post_remediation_validation"]
        waiting["superseded_head"] = waiting["head"]
        waiting["head"] = head
        state.pop("tests_for_head", None)
    if state.get("awaiting_diagnosis") and state["awaiting_diagnosis"]["head"] != head:
        # A failed test on an old HEAD must not be diagnosed as current.
        state.pop("awaiting_diagnosis")
        if not state.get("awaiting_post_remediation_validation"):
            state["completed"] = [x for x in state["completed"] if x != "tests"]
    state["branch"] = branch
    state["worktree"] = str(worktree)
    save_state(state_path, state)

    def enforce_test_artifacts(result: dict, checked_head: str,
                               execution_root: Path) -> None:
        if result["result"] != "PASS":
            return
        for run in result["executions"]:
            if run["head"] != checked_head:
                raise RuntimeError("Test execution recorded a different HEAD")
            relative = Path(run["artifact"])
            if relative.is_absolute() or ".." in relative.parts or not relative.parts:
                raise RuntimeError("Unsafe test evidence path")
            artifact = (worktree / relative).resolve()
            if (not artifact.is_relative_to(execution_root.resolve()) or
                not artifact.is_file()):
                raise RuntimeError("Missing fresh current-attempt test execution artifact")
            if not artifact.stat().st_size:
                raise RuntimeError("Empty current test execution artifact")

    def validated_tests(findings: list[str] | None = None) -> dict:
        current_head = git(worktree, "rev-parse", "HEAD")

        def invoke_checked(phase: str, schema: dict, findings: list[str] | None = None,
                           execution_root: Path | None = None):
            # A model can time out, exhaust its quota, exit nonzero, or emit
            # invalid structured JSON before returning a typed result.
            # Preserve that failure as a recoverable checkpoint, not a free
            # retry or a source-code bug. The log is the authority for cause.
            try:
                instructions = prompt(phase, issue, pr, evidence, findings)
                if phase == "tests":
                    instructions += (
                        f"\nVALIDATION_EVIDENCE_DIR={execution_root}\n"
                        "Write new command stdout/stderr logs in this exact empty directory. "
                        "executions[].artifact must be a worktree-relative path inside "
                        "that directory, never an older report. "
                        "Run independent unit/static/build checks FIRST even when Docker "
                        "or loopback is denied. Never grant PASS if mandatory browser, "
                        "database, integration or security checks cannot run: report "
                        "NOT_RUN or BLOCKED_ENVIRONMENT with actual executed evidence."
                    )
                    warning = state.get("preflight_warning")
                    if warning and warning.get("head") == current_head:
                        instructions += (
                            "\nADVISORY_PREFLIGHT_LIMITATIONS="
                            + json.dumps(warning, ensure_ascii=False)
                            + "\nThese limits are NOT automatic product failures. "
                              "Attempt runnable tests; do not bypass permissions."
                        )
                result = codex_run(phase, instructions, worktree, evidence, schema=schema)
                action = (preflight_decision(result) if phase == "preflight"
                          else validation_decision(result))
                if phase == "tests":
                    enforce_test_artifacts(result, current_head, execution_root)
                return result, action
            except (RuntimeError, OSError, ValueError, TypeError, KeyError) as exc:
                blocked_checkpoint(state, head=current_head, phase=phase,
                                   status="BLOCKED_EXECUTION",
                                   evidence=[f"{phase} raised {type(exc).__name__}; "
                                             f"inspect {phase}.log and {phase}-final.json"])
                save_state(state_path, state)
                raise RuntimeError(f"VALIDATION_BLOCKED: {phase} could not return a "
                                   "valid result; checkpoint retained. No automatic "
                                   "retry or model downgrade.") from exc

        probe, probe_action = invoke_checked("preflight", PREFLIGHT_SCHEMA)
        if safe_changes(worktree):
            raise RuntimeError("Read-only sandbox preflight changed tracked/untracked source")
        if git(worktree, "rev-parse", "HEAD") != current_head:
            blocked_checkpoint(state, head=current_head, phase="preflight",
                               status="BLOCKED_HEAD_CHANGED",
                               evidence=["HEAD advanced during sandbox preflight"])
            save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: HEAD changed during preflight")
        if probe_action == "BLOCK":
            # A missing optional capability must not prevent independent unit,
            # static and build checks. The test agent will run what it can and
            # must report NOT_RUN if any required verification remains blocked.
            state["preflight_warning"] = {
                "head": current_head,
                "blocked_capabilities": probe["blocked_capabilities"],
                "evidence": probe["evidence"],
            }
            save_state(state_path, state)
        else:
            state.pop("preflight_warning", None)
        # A new directory per test phase prevents reuse of a historical log as
        # proof of the current run even when its claimed HEAD is altered.
        proof_parent = worktree / "target" / "model-orchestration" / f"issue-{issue['number']}"
        proof_parent.mkdir(parents=True, exist_ok=True)
        proof_root = Path(tempfile.mkdtemp(prefix="tests-", dir=proof_parent))
        result, action = invoke_checked("tests", TESTS_SCHEMA, findings,
                                        execution_root=proof_root)
        # Test evidence belongs to the exact source tree it exercised. A child
        # may have made tracked edits even while reporting PASS; never commit
        # such edits and label the resulting new SHA as already tested.
        if git(worktree, "rev-parse", "HEAD") != current_head:
            blocked_checkpoint(state, head=current_head, phase="tests",
                               status="BLOCKED_HEAD_CHANGED",
                               evidence=["HEAD advanced during tests; old evidence cannot validate new HEAD"])
            save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: HEAD changed during test execution")
        if safe_changes(worktree):
            blocked_checkpoint(state, head=current_head, phase="tests",
                               status="BLOCKED_MUTATION",
                               evidence=["Test subprocess changed source files after preflight; "
                                         "inspect git status, preserve WIP and validate amended HEAD"])
            save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: tests modified the worktree; "
                               "the recorded test result cannot prove an amended HEAD.")
        if action == "BLOCK":
            blocked_checkpoint(state, head=current_head, phase="tests",
                               status=result["result"], evidence=result["evidence"])
            save_state(state_path, state)
            raise RuntimeError(f"VALIDATION_BLOCKED ({result['result']}): see "
                               "tests-final.json. No rerun or sandbox escalation by default.")
        if action == "PASS":
            # An environmental warning remains available in state/report
            # even after independent checks pass, for human risk evaluation.
            state.pop("blocked_validation", None)
            if state.get("result") == "VALIDATION_BLOCKED":
                state.pop("result", None)
        return result

    def diagnose_failed_tests(failed_result: dict, *, source: str) -> dict:
        current_head = git(worktree, "rev-parse", "HEAD")
        waiting = state.get("awaiting_diagnosis")
        if not waiting:
            state["awaiting_diagnosis"] = {
                "head": current_head, "source": source,
                "evidence": failed_result["evidence"],
            }
            save_state(state_path, state)  # Durable BEFORE model invocation.
        elif waiting["head"] != current_head or waiting["source"] != source:
            raise RuntimeError("Diagnosis checkpoint belongs to a different HEAD or phase")
        try:
            diagnosis = codex_run("diagnose", prompt("diagnose", issue, pr, evidence),
                                  worktree, evidence, schema=REVIEW_SCHEMA)
        except (Exception, KeyboardInterrupt) as exc:
            blocked_checkpoint(state, head=current_head, phase="diagnose",
                               status="BLOCKED_EXECUTION",
                               evidence=["Diagnosis subprocess interrupted; inspect immutable attempt log",
                                         *failed_result["evidence"][:3]])
            save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: diagnosis interrupted; "
                               "retry requires --retry-blocked, tests will not rerun") from exc
        if git(worktree, "rev-parse", "HEAD") != current_head or safe_changes(worktree):
            blocked_checkpoint(state, head=current_head, phase="diagnose",
                               status="BLOCKED_HEAD_CHANGED",
                               evidence=["Diagnosis must not modify source or advance HEAD"])
            save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: diagnosis changed worktree")
        if (not isinstance(diagnosis, dict) or diagnosis.get("verdict") != "FINDINGS"
            or not isinstance(diagnosis.get("findings"), list)
            or not diagnosis["findings"]):
            blocked_checkpoint(state, head=current_head, phase="diagnose",
                               status="FAIL_UNCONFIRMED", evidence=failed_result["evidence"])
            save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: test FAIL lacks confirmed product findings")
        state["pending_test_findings"] = diagnosis["findings"]
        state.pop("awaiting_diagnosis", None)
        state.pop("blocked_validation", None)
        if state.get("result") == "VALIDATION_BLOCKED":
            state.pop("result", None)
        save_state(state_path, state)
        return diagnosis

    for phase in ("implement", "tests"):
        if phase in state["completed"]:
            continue
        if phase == "tests" and (state.get("pending_test_findings") or
                                 state.get("awaiting_diagnosis") or
                                 state.get("active_remediation") or
                                 state.get("awaiting_post_remediation_validation")):
            # Resume diagnosed findings or a committed fix awaiting fresh tests.
            break
        try:
            stage_result = (validated_tests() if phase == "tests" else
                            codex_run(phase, prompt(phase, issue, pr, evidence),
                                      worktree, evidence))
            if phase == "tests" and validation_decision(stage_result) == "DIAGNOSE":
                diagnose_failed_tests(stage_result, source="initial")
                break
        except Exception:
            # Preserve implementation checkpoints but do not accidentally commit
            # experimental test/preflight mutations as a product change.
            if phase == "implement":
                checkpoint(worktree, issue["number"], phase, wip=True)
            save_state(state_path, state)
            raise
        checkpoint(worktree, issue["number"], phase)
        state["completed"].append(phase)
        if phase == "tests":
            state["tests_for_head"] = git(worktree, "rev-parse", "HEAD")
        save_state(state_path, state)
        if phase == "implement":
            pr = ensure_draft_pr(worktree, issue, branch, pr)
    if not pr:
        pr = ensure_draft_pr(worktree, issue, branch, pr)

    def finish_post_remediation() -> None:
        awaiting = state["awaiting_post_remediation_validation"]
        if awaiting["head"] != git(worktree, "rev-parse", "HEAD"):
            raise RuntimeError("Pending post-remediation evidence belongs to a different HEAD")
        verified = validated_tests(awaiting["findings"])
        if validation_decision(verified) == "DIAGNOSE":
            # Persist diagnosis before delegating. A quota/crash does not
            # reexecute the already-failing test suite on resumption.
            diagnose_failed_tests(verified, source="post_remediation")
        else:
            checkpoint(worktree, issue["number"], "post-remediation-tests")
            state["tests_for_head"] = git(worktree, "rev-parse", "HEAD")
            if "tests" not in state["completed"]:
                state["completed"].append("tests")
        state["cycles"] += 1
        state.pop("awaiting_post_remediation_validation")
        save_state(state_path, state)

    while True:
        if state.get("awaiting_diagnosis"):
            pending = state["awaiting_diagnosis"]
            if pending["head"] != git(worktree, "rev-parse", "HEAD"):
                raise RuntimeError("Saved failed-test diagnosis targets a stale HEAD")
            diagnose_failed_tests({"result": "FAIL", "evidence": pending["evidence"]},
                                  source=pending["source"])
            if pending["source"] == "post_remediation":
                state.pop("awaiting_post_remediation_validation", None)
                state["cycles"] += 1
                save_state(state_path, state)
            continue
        if state.get("awaiting_post_remediation_validation"):
            # A prior interrupted attempt already committed its remediation.
            # Validate it; never run the implementation/remediation again.
            finish_post_remediation()
            continue
        if state.get("active_remediation"):
            # The previous agent committed WIP but failed before completing
            # remediation. Resume the same findings under the remaining finite
            # attempt budget; do not run unrelated tests on incomplete code.
            review_phase = "review"
            output = {"verdict": "FINDINGS",
                      "findings": state["active_remediation"]["findings"],
                      "escalation_reason": "", "affected_areas": []}
        elif state.get("pending_test_findings"):
            review_phase = "diagnose"
            output = {"verdict": "FINDINGS",
                      "findings": state["pending_test_findings"],
                      "escalation_reason": "", "affected_areas": []}
        else:
            review_phase = "review" if state["cycles"] == 0 else "closure"
            output = codex_run(review_phase,
                               prompt(review_phase, issue, pr, evidence,
                                      state.get("open_findings") if review_phase == "closure" else None),
                               worktree, evidence, schema=REVIEW_SCHEMA)
        persist_review(pr, worktree, output, review_phase, state["cycles"],
                       git(worktree, "rev-parse", "HEAD"))
        if output["verdict"] == "PASS" and not output["findings"]:
            state["open_findings"] = []
            state["result"] = "READY_FOR_HUMAN_REVIEW"
            break
        if output["verdict"] != "FINDINGS" or not output["findings"]:
            state["result"] = "BLOCKED"
            break
        if state["cycles"] >= MAX_REVIEW_CYCLES:
            state["result"] = "BLOCKED_MAX_REVIEW_CYCLES"
            break
        state["open_findings"] = output["findings"]
        save_state(state_path, state)
        if (output["escalation_reason"] and len(set(output["affected_areas"])) >= 4
            and not state["escalated"]
            and re.search(r"architecture|arquitetura|ADR|sistema inteiro",
                          output["escalation_reason"], re.I)):
            codex_run("escalate", prompt("escalate", issue, pr, evidence,
                     [output["escalation_reason"]]), worktree, evidence,
                     high_astra=args.allow_astra_xhigh)
            state["escalated"] = True
        if state.get("remediation_attempts", state["cycles"]) >= MAX_REVIEW_CYCLES:
            state["result"] = "BLOCKED_MAX_REMEDIATION_ATTEMPTS"
            state["open_findings"] = output["findings"]
            save_state(state_path, state)
            raise RuntimeError("Remediation attempts exhausted; requires human triage")
        state["remediation_attempts"] = state.get("remediation_attempts", state["cycles"]) + 1
        state["active_remediation"] = {
            "head": git(worktree, "rev-parse", "HEAD"),
            "findings": output["findings"],
            "attempt": state["remediation_attempts"],
        }
        save_state(state_path, state)  # Spend the budget BEFORE dispatch.
        try:
            codex_run("remediate", prompt("remediate", issue, pr, evidence,
                      output["findings"]), worktree, evidence)
        except (Exception, KeyboardInterrupt) as exc:
            try:
                checkpoint(worktree, issue["number"], "remediate", wip=True)
            finally:
                blocked_checkpoint(state, head=git(worktree, "rev-parse", "HEAD"),
                                   phase="remediate", status="BLOCKED_EXECUTION",
                                   evidence=["Remediation interrupted; inspect attempts/logs and WIP"])
                state["remediation_wip_head"] = git(worktree, "rev-parse", "HEAD")
                save_state(state_path, state)
            raise RuntimeError("VALIDATION_BLOCKED: remediation interrupted; "
                               "explicit retry only, attempt budget retained") from exc
        checkpoint(worktree, issue["number"], "remediate")
        state.pop("active_remediation", None)
        # Persist the exact amended HEAD BEFORE validation. If interrupted,
        # restart at tests, never rerun a committed remediation.
        state["awaiting_post_remediation_validation"] = {
            "head": git(worktree, "rev-parse", "HEAD"),
            "findings": output["findings"],
        }
        state.pop("pending_test_findings", None)
        save_state(state_path, state)
        finish_post_remediation()
    if state.get("result") == "READY_FOR_HUMAN_REVIEW" and (
        state.get("tests_for_head") != git(worktree, "rev-parse", "HEAD")
    ):
        state["result"] = "BLOCKED_STALE_TEST_EVIDENCE"
    save_state(state_path, state)
    codex_run("report", prompt("report", issue, pr, evidence), worktree, evidence)
    summary = (f"Automated delivery #{issue['number']} at PR #{pr['number']}: "
               f"{state['result']}. No merge. Review cycles: {state['cycles']}. "
               f"Evidence is local at {evidence}. "
               "Human must inspect findings/tests and decide merge.")
    command(["gh", "pr", "comment", str(pr["number"]), "--body", summary], cwd=worktree)
    state["finalized"] = True
    state["final_head"] = git(worktree, "rev-parse", "HEAD")
    save_state(state_path, state)
    print(summary)
    return 0 if state["result"] == "READY_FOR_HUMAN_REVIEW" else 2


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--issue", type=int, help="Pin an Issue; default selects eligible work")
    parser.add_argument("--execute", action="store_true", help="Authorize workflow actions; default dry-run")
    parser.add_argument("--retry-blocked", action="store_true",
                        help="Explicitly retry a previously blocked sandbox validation")
    parser.add_argument("--allow-astra-xhigh", action="store_true",
                        help="Explicitly permit xhigh only for a justified architecture escalation")
    args = parser.parse_args()
    try:
        return run(args)
    except (RuntimeError, OSError, ValueError, subprocess.SubprocessError) as exc:
        print(f"[orchestrate] BLOCKED: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
