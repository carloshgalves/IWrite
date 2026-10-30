#!/usr/bin/env python3
"""Fail-closed validation of a FACTUAL GitHub/CI/reviewer evidence snapshot.

This module DOES NOT fetch evidence, grant GitHub approval or perform a merge.
The API call itself must also specify expected_head_sha (see
codex_autopilot_merge.py) to prevent an atomicity/TOCTOU bypass.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

REPOSITORY = "carloshgalves/IWrite"
TARGET_BRANCH = "master"
VALID_FINDING = "RESOLVED"
SHA40 = re.compile(r"[0-9a-fA-F]{40}\Z")
ANCHOR = re.compile(r"(?:pullrequestreview-|issuecomment-|discussion_r)[0-9]+\Z")


def valid_sha(value: object) -> bool:
    return isinstance(value, str) and SHA40.fullmatch(value) is not None


def valid_review_url(value: object, number: int) -> bool:
    """Reject another PR, /pull/1-fake, userinfo, ports, queries, bad anchors."""
    if not isinstance(value, str):
        return False
    try:
        url = urlsplit(value)
        if url.port is not None:
            return False
    except ValueError:
        return False
    if (url.scheme != "https" or url.netloc != "github.com" or
            url.username or url.password or url.query or
            url.path != f"/{REPOSITORY}/pull/{number}"):
        return False
    return not url.fragment or ANCHOR.fullmatch(url.fragment) is not None


def evaluate(data: dict) -> dict:
    reasons: list[str] = []
    if not isinstance(data, dict):
        return {"allow_merge": False, "reasons": ["EVIDENCE_NOT_OBJECT"],
                "pr": None, "head_sha": None}

    repo = data.get("repository")
    expected = data.get("expected_repository")
    pr = data.get("pr") if isinstance(data.get("pr"), dict) else {}
    rev = data.get("review") if isinstance(data.get("review"), dict) else {}
    tests = data.get("tests") if isinstance(data.get("tests"), dict) else {}
    ci = data.get("ci") if isinstance(data.get("ci"), dict) else {}
    security = data.get("security") if isinstance(data.get("security"), dict) else {}
    sha = pr.get("head_sha")
    number = pr.get("number")

    if repo != REPOSITORY or expected != REPOSITORY:
        reasons.append("WRONG_REPOSITORY")
    if type(number) is not int or number <= 0 or pr.get("base") != TARGET_BRANCH:
        reasons.append("INVALID_BASE_OR_PR")
    if not valid_sha(sha):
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
    if not valid_sha(rev.get("head_sha")) or rev.get("head_sha") != sha:
        reasons.append("REVIEW_WRONG_HEAD")
    if rev.get("inventory_complete") is not True:
        reasons.append("FINDINGS_UNVERIFIED")
    if (type(rev.get("unresolved_threads")) is not int or
            rev.get("unresolved_threads") != 0):
        reasons.append("OPEN_REVIEW_THREADS")
    findings = rev.get("findings")
    if not isinstance(findings, list):
        reasons.append("FINDINGS_UNVERIFIED")
    elif any(not isinstance(f, dict) or f.get("status") != VALID_FINDING
             for f in findings):
        reasons.append("OPEN_FINDINGS_ANY_SEVERITY")
    if not valid_review_url(rev.get("evidence_url"), number):
        reasons.append("REVIEW_EVIDENCE_UNLINKED")

    if not valid_sha(tests.get("head_sha")) or tests.get("head_sha") != sha:
        reasons.append("TESTS_WRONG_HEAD")
    executions = tests.get("executions")
    if (not isinstance(executions, list) or not executions or
            any(not isinstance(x, dict) or
                not isinstance(x.get("cmd"), str) or not x["cmd"].strip() or
                type(x.get("exit")) is not int or x["exit"] != 0
                for x in executions)):
        reasons.append("TESTS_MISSING_OR_FAILED")
    if tests.get("scope_coverage_proven") is not True:
        reasons.append("TEST_COVERAGE_UNPROVEN")
    if tests.get("diff_check") is not True:
        reasons.append("DIFF_CHECK_MISSING")

    if type(ci.get("required_ci")) is not bool:
        reasons.append("CI_REQUIREMENT_UNKNOWN")
    if (ci.get("required_checks_known") is not True or
            ci.get("required_checks_passed") is not True):
        reasons.append("REQUIRED_CHECKS_NOT_SATISFIED")
    if ci.get("required_ci") is True and (
            ci.get("status") != "SUCCESS" or
            not valid_sha(ci.get("head_sha")) or ci.get("head_sha") != sha):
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
            "pr": number, "head_sha": sha}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence", type=Path, required=True)
    args = parser.parse_args()
    snapshot = json.loads(args.evidence.read_text(encoding="utf-8"))
    result = evaluate(snapshot)
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0 if result["allow_merge"] else 2


if __name__ == "__main__":
    raise SystemExit(main())
