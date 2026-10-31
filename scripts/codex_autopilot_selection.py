#!/usr/bin/env python3
"""Pure, offline release classification and priority ordering for IWrite.

The caller MUST obtain the GitHub facts (and verify links independently).
This file verifies the shape of the evidence and makes ordering reproducible.
Never call its result proof that a GitHub vulnerability is exploitable.
"""
from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

CLASSES = ("BETA_SECURITY_BLOCKER", "BETA_REQUIRED", "BETA_ENABLER", "POST_BETA")
CLASS_WEIGHT = {name: 3 - i for i, name in enumerate(CLASSES)}
PHASE_WEIGHT = {
    "MERGE_GATE": 6, "RE_REVIEW_NEW_SESSION": 5, "REMEDIATE": 4,
    "REVIEW_NEW_SESSION": 3, "TEST": 2, "INCOMPLETE_IMPLEMENTATION": 1,
    "IMPLEMENT": 0,
}
SHA = re.compile(r"[0-9a-fA-F]{40}\Z")


def issue_link(value: object) -> bool:
    if not isinstance(value, str):
        return False
    try:
        u = urlsplit(value)
    except ValueError:
        return False
    return (u.scheme == "https" and u.netloc == "github.com"
            and bool(re.fullmatch(r"/carloshgalves/IWrite/issues/[1-9][0-9]*", u.path))
            and not u.query and not u.fragment and not u.username)


def security_proof(evidence: object) -> bool:
    """Sufficient shape for an override, NOT independent factual verification."""
    if not isinstance(evidence, dict):
        return False
    return (evidence.get("reachable_by_beta_accounts") is True
            and evidence.get("reproduced_on_current_master") is True
            and isinstance(evidence.get("master_sha"), str)
            and SHA.fullmatch(evidence["master_sha"]) is not None
            and issue_link(evidence.get("finding_issue_url"))
            and all(isinstance(evidence.get(k), str) and evidence[k].strip()
                    for k in ("affected_surface", "reproduction_summary",
                              "impact_on_beta", "mitigation_status")))


def classify(candidate: object) -> dict:
    if not isinstance(candidate, dict):
        return {"eligible": False, "reason": "MALFORMED_CANDIDATE"}
    n = candidate.get("number")
    if type(n) is not int or n <= 0:
        return {"eligible": False, "reason": "INVALID_ISSUE"}
    declared = candidate.get("release_class")
    if not isinstance(declared, str) or declared not in CLASSES:
        return {"eligible": False, "number": n, "reason": "MISSING_RELEASE_CLASS"}
    phase = candidate.get("phase")
    if not isinstance(phase, str) or phase not in PHASE_WEIGHT:
        return {"eligible": False, "number": n, "reason": "NOT_EXECUTABLE_STAGE"}
    if candidate.get("blocked") is True or candidate.get("writer_locked") is True:
        return {"eligible": False, "number": n, "reason": "BLOCKED_OR_WRITER_ACTIVE"}
    urgency = candidate.get("beta_urgency_score")
    risk = candidate.get("risk_score")
    if (type(urgency) is not int or not 0 <= urgency <= 100
            or type(risk) is not int or not 0 <= risk <= 100):
        return {"eligible": False, "number": n, "reason": "INVALID_SEPARATE_SCORES"}
    authority = candidate.get("release_authority_url")
    if not issue_link(authority):
        return {"eligible": False, "number": n, "reason": "RELEASE_AUTHORITY_UNVERIFIED"}
    if not isinstance(candidate.get("release_rationale"), str) or not candidate["release_rationale"].strip():
        return {"eligible": False, "number": n, "reason": "MISSING_RELEASE_RATIONALE"}

    effective = declared
    note = "DECLARED"
    if declared == "BETA_SECURITY_BLOCKER" and not security_proof(candidate.get("security_evidence")):
        effective = "POST_BETA"
        note = "SECURITY_OVERRIDE_NOT_PROVEN"
    elif (candidate.get("parent_post_beta") is True
          and declared in ("BETA_REQUIRED", "BETA_ENABLER")
          and not issue_link(candidate.get("beta_dependency_url"))):
        effective = "POST_BETA"
        note = "POST_BETA_PARENT_WITHOUT_RELEASE_LINK"

    return {"eligible": True, "number": n, "declared_release_class": declared,
            "release_class": effective, "release_reason": note,
            "beta_urgency_score": urgency, "risk_score": risk, "phase": phase,
            "has_existing_pr": candidate.get("has_existing_pr") is True,
            "score": [CLASS_WEIGHT[effective], int(candidate.get("has_existing_pr") is True),
                      PHASE_WEIGHT[phase], urgency, risk]}


def rank(candidates: list) -> dict:
    if not isinstance(candidates, list):
        return {"selected": None, "candidates": [], "status": "INVALID_INVENTORY"}
    classified = [classify(c) for c in candidates]
    eligible = [c for c in classified if c["eligible"]]
    # Release class outranks generic HIGH. Once in same release class, prefer
    # continuing authorized PR work, then maturity, urgency, and finally risk.
    ordered = sorted(
        eligible,
        key=lambda c: (-c["score"][0], -c["score"][1], -c["score"][2],
                       -c["score"][3], -c["score"][4], c["number"]),
    )
    return {"status": "SELECTED" if ordered else "NO_ELIGIBLE_WORK",
            "selected": ordered[0] if ordered else None,
            "candidates": classified, "ranking": [c["number"] for c in ordered]}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--inventory-json", type=Path, required=True)
    args = parser.parse_args()
    result = rank(json.loads(args.inventory_json.read_text(encoding="utf-8")))
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))
    return 0 if result["status"] in ("SELECTED", "NO_ELIGIBLE_WORK") else 2


if __name__ == "__main__":
    raise SystemExit(main())
