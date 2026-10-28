#!/usr/bin/env python3
"""Focused independent security review using the IWriter orchestrator's review phase.

This is deliberately NOT a release gate, and does not mutate the parent #111
checkpoint. It cannot run implementation, tests, remediation, or merge.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import os
import shutil
import subprocess
import sys

import orchestrate as engine

SECURITY_SCOPE = """
INDEPENDENT OWNER-OFFLINE SECURITY REVIEW. Perform a new, adversarial
read-only review of the exact HEAD and diff against master. You are a DISTINCT
review invocation from implementation. Do not silently trust implementer reports
or its earlier self-review. Read specs and the actual code; assess:
- Owner-only backend authorization, denial for EDITOR even with Book-scoped
  READ_MANUSCRIPT, no unauthorized export or scene disclosure.
- Offline encryption/key handling, plaintext leakage in caches, storage,
  telemetry, logs and service-worker shell.
- Revocation, logout, account/tenant switch, offline/online transition and
  delayed request responses; second tab races and invalidation ordering.
- Lease exact 72h boundary, suspended tab, rollback, replay and clock restore;
  distinguish intrinsic offline trust limitations from demonstrated defects.
- PWA installation vs service-worker shell: distinguish proven behavior,
  missing E2E evidence and actual implementation bugs.
- The existing 7/7 PostgreSQL and 2/2 Playwright WSL evidence is HUMAN-REPORTED
  and has not been independently rerun in your sandbox. Do not rerun green
  suites or request Docker access; code review alone cannot re-certify them.
Return a strict REVIEW_SCHEMA verdict and concrete findings, each with:
severity, file/line, mechanism, reproducible scenario, expected invariant,
and negative/regression test. Mark inability to verify critical checks as
BLOCKED or FINDINGS; never manufacture PASS or release authorization.
Do not change files or GitHub state. No merge, deploy, Docker, or cleanup
of pre-existing resources. This review is a separate advisory artifact;
it MUST NOT mark the existing Issue #111 test gate PASS.
"""


def gh_json_at(repo: Path, args: list[str]) -> dict:
    return json.loads(engine.command(["gh", *args], cwd=repo))


def validate_review_target(repo: Path, issue_number: int, pr_number: int):
    issue = gh_json_at(repo, [
        "issue", "view", str(issue_number), "--json", "number,title,body,state,labels",
    ])
    pr = gh_json_at(repo, [
        "pr", "view", str(pr_number), "--json",
        "number,title,body,headRefName,headRefOid,isDraft,state,baseRefName",
    ])
    if issue.get("number") != issue_number or issue.get("state") != "OPEN":
        raise RuntimeError("Review Issue is absent or closed")
    if pr.get("number") != pr_number or pr.get("state") != "OPEN" or not pr.get("isDraft"):
        raise RuntimeError("Review requires the explicit open Draft PR")
    if pr.get("baseRefName") != "master":
        raise RuntimeError("Unexpected PR base; stop for human review")
    branch = f"agent/orchestrate/issue-{issue_number}"
    if pr.get("headRefName") != branch:
        raise RuntimeError("PR branch does not match the pinned Issue")
    sha = pr.get("headRefOid")
    if not isinstance(sha, str) or len(sha) != 40 or any(ch not in "0123456789abcdef" for ch in sha):
        raise RuntimeError("Missing exact 40-character PR HEAD")
    worktree = engine.find_worktree(repo, branch)
    if worktree is None:
        raise RuntimeError(f"Existing clean worktree for {branch} is required. Do not create/replace it automatically.")
    if engine.safe_changes(worktree):
        raise RuntimeError("Review worktree has source changes. Preserve WIP before review.")
    if engine.git(worktree, "rev-parse", "HEAD") != sha:
        raise RuntimeError("Local worktree HEAD differs from remote PR; fast-forward manually.")
    return issue, pr, worktree, sha


def run_review(args: argparse.Namespace) -> int:
    if os.getenv("IWRITE_ORCHESTRATOR_CHILD") == "1":
        raise RuntimeError("Cannot invoke review orchestrator from a child agent")
    engine.assert_codex_schema_compatible(engine.REVIEW_SCHEMA)
    repo = engine.repo_root()
    issue, pr, worktree, sha = validate_review_target(repo, args.issue, args.pr)
    proof = repo / "target" / "model-orchestration" / f"issue-{args.issue}" / "adversarial" / sha
    result_file = proof / "review-result.json"
    if result_file.exists() and not args.retry_review:
        prior = json.loads(result_file.read_text(encoding="utf-8"))
        if prior.get("head") != sha or prior.get("kind") != "READ_ONLY_ADVISORY":
            raise RuntimeError("Stored advisory has invalid identity; refuse reuse")
        if args.execute:
            # A prior comment attempt may have failed after the result was
            # checkpointed. Retry ONLY the idempotent publication, not Codex.
            engine.persist_review(pr, worktree, prior["review"], "review-only", 0, sha)
        verdict = prior.get("verdict")
        print(f"[review-only] Existing {verdict} review for {sha}: {result_file}. No duplicate model call.")
        return 0 if verdict == "PASS" else 2
    if not args.execute:
        print(f"[review-only] DRY RUN: PR #{args.pr}, Issue #{args.issue}, HEAD {sha}.")
        print("[review-only] No model call, Docker operation, PR comment, state edit or source changes.")
        return 0
    if not shutil.which("codex"):
        raise RuntimeError("Codex CLI not available")
    prompt = engine.prompt("review", issue, pr, proof) + SECURITY_SCOPE
    review = engine.codex_run("review", prompt, worktree, proof, schema=engine.REVIEW_SCHEMA)
    if not isinstance(review, dict) or review.get("verdict") not in ("PASS", "FINDINGS", "BLOCKED"):
        raise RuntimeError("Malformed review result")
    findings = review.get("findings")
    if not isinstance(findings, list) or any(not isinstance(x, str) for x in findings):
        raise RuntimeError("Invalid finding list; never publish unchecked review")
    if review["verdict"] == "PASS" and findings:
        raise RuntimeError("Contradictory review result: PASS with findings")
    if review["verdict"] == "FINDINGS" and not findings:
        raise RuntimeError("Contradictory review result: FINDINGS without findings")
    if engine.git(worktree, "rev-parse", "HEAD") != sha or engine.safe_changes(worktree):
        raise RuntimeError("Review mutated source/HEAD: do not publish findings")
    current = gh_json_at(repo, ["pr", "view", str(args.pr), "--json", "headRefOid,isDraft"])
    if current.get("headRefOid") != sha or not current.get("isDraft"):
        raise RuntimeError("PR HEAD or draft state changed during review; do not publish stale verdict")
    proof.mkdir(parents=True, exist_ok=True)
    engine.save_state(result_file, {
        "kind": "READ_ONLY_ADVISORY", "issue": args.issue, "pr": args.pr,
        "head": sha, "verdict": review["verdict"], "findings": findings,
        "review": review, "tests_gate": "NOT_EVALUATED_IN_REVIEW_ONLY",
        "release_gate": "HUMAN_APPROVAL_REQUIRED",
    })
    # This only comments on the PR. It cannot advance state.json or merge.
    engine.persist_review(pr, worktree, review, "review-only", 0, sha)
    print(f"[review-only] PR #{args.pr} HEAD={sha} verdict={review['verdict']}; "
          f"findings={len(findings)}. Evidence: {result_file}.")
    print("[review-only] No tests/merge gate changed; human triage required.")
    return 0 if review["verdict"] == "PASS" else 2


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--issue", type=int, required=True, help="Issue owning the implementation PR")
    parser.add_argument("--pr", type=int, required=True, help="Exact existing Draft PR")
    parser.add_argument("--execute", action="store_true", help="Run Codex review and post findings")
    parser.add_argument("--retry-review", action="store_true",
                        help="Explicitly repeat an already-recorded advisory review")
    args = parser.parse_args()
    try:
        return run_review(args)
    except (RuntimeError, OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        print(f"[review-only] BLOCKED: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
