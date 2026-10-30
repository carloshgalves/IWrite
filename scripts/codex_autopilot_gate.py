#!/usr/bin/env python3
"""Fail-closed Codex Autopilot PR merge gate.

Consumes a factual JSON snapshot sourced from GitHub and actual test executions,
NOT a model-generated claim of approval. This only verifies a proposed merge;
caller MUST re-fetch HEAD, branch rules and reviews immediately before GitHub API.
"""
from __future__ import annotations
import argparse
import json
from pathlib import Path

VALID_FINDING = "RESOLVED"
REPOSITORY = "carloshgalves/IWrite"
TARGET_BRANCH = "master"


def evaluate(data: dict) -> dict:
    reasons = []
    repo = data.get("repository")
    expected = data.get("expected_repository")
    pr = data.get("pr") or {}
    rev = data.get("review") or {}
    tests = data.get("tests") or {}
    ci = data.get("ci") or {}
    security = data.get("security") or {}
    sha = pr.get("head_sha")

    if not repo or repo != expected or repo != REPOSITORY:
        reasons.append("WRONG_REPOSITORY")
    if not pr.get("number") or pr.get("base") != TARGET_BRANCH:
        reasons.append("INVALID_BASE_OR_PR")
    if not isinstance(sha, str) or len(sha) != 40:
        reasons.append("HEAD_UNKNOWN")
    if pr.get("mergeable") is not True:
        reasons.append("PR_NOT_MERGEABLE")
    if pr.get("dependencies_satisfied") is not True:
        reasons.append("DEPENDENCY_UNKNOWN")
    if pr.get("scope_approved") is not True:
        reasons.append("SCOPE_NOT_APPROVED")
    if data.get("one_writer_lock_verified") is not True:
        reasons.append("WRITER_LOCK_UNVERIFIED")
    if data.get("merge_method") != "merge":
        reasons.append("MERGE_COMMIT_REQUIRED")

    if rev.get("independent") is not True or rev.get("approved") is not True:
        reasons.append("INDEPENDENT_REVIEW_MISSING")
    if rev.get("head_sha") != sha:
        reasons.append("REVIEW_WRONG_HEAD")
    if rev.get("inventory_complete") is not True:
        reasons.append("FINDINGS_UNVERIFIED")
    if rev.get("unresolved_threads") != 0:
        reasons.append("OPEN_REVIEW_THREADS")
    findings = rev.get("findings")
    if not isinstance(findings, list):
        reasons.append("FINDINGS_UNVERIFIED")
    elif any(not isinstance(f, dict) or f.get("status") != VALID_FINDING for f in findings):
        reasons.append("OPEN_FINDINGS_ANY_SEVERITY")
    if not str(rev.get("evidence_url", "")).startswith(f"https://github.com/{REPOSITORY}/pull/{pr.get('number')}"):
        reasons.append("REVIEW_EVIDENCE_UNLINKED")

    if tests.get("head_sha") != sha:
        reasons.append("TESTS_WRONG_HEAD")
    executions = tests.get("executions")
    if not isinstance(executions, list) or not executions or any(
        not isinstance(x, dict) or not x.get("cmd") or x.get("exit") != 0
        for x in executions
    ):
        reasons.append("TESTS_MISSING_OR_FAILED")
    if tests.get("scope_coverage_proven") is not True:
        reasons.append("TEST_COVERAGE_UNPROVEN")
    if tests.get("diff_check") is not True:
        reasons.append("DIFF_CHECK_MISSING")

    if not isinstance(ci.get("required_ci"), bool):
        reasons.append("CI_REQUIREMENT_UNKNOWN")
    if ci.get("required_checks_known") is not True or ci.get("required_checks_passed") is not True:
        reasons.append("REQUIRED_CHECKS_NOT_SATISFIED")
    if ci.get("required_ci") is True and (
        ci.get("status") != "SUCCESS" or ci.get("head_sha") != sha
    ):
        reasons.append("REQUIRED_CI_NOT_RUN_OR_FAILED")
    if security.get("no_secrets_or_private_data") is not True:
        reasons.append("SECURITY_NOT_VERIFIED")
    if security.get("no_unauthorized_prod_actions") is not True:
        reasons.append("PRODUCTION_ACTION_NOT_AUTHORIZED")
    if security.get("tenant_and_migration_invariants") is not True:
        reasons.append("DOMAIN_SECURITY_NOT_VERIFIED")
    if data.get("branch_protection_ok") is not True:
        reasons.append("BRANCH_PROTECTION_NOT_VERIFIED")

    return {"allow_merge": not reasons, "reasons": sorted(set(reasons)),
            "pr": pr.get("number"), "head_sha": sha}


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--evidence", type=Path, required=True)
    arg = p.parse_args()
    evidence = json.loads(arg.evidence.read_text(encoding="utf-8"))
    result = evaluate(evidence)
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0 if result["allow_merge"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
