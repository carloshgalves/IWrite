"""Atomic HEAD boundary for Codex Cloud merge orchestration.

This is an injectable adapter contract, NOT a GitHub network client.
The coordinator's GitHub tool MUST call the real merge_pull_request endpoint
with these exact argument names, including expected_head_sha. A preflight fetch
alone does not close the TOCTOU window. The final GitHub API rejects stale SHA.
"""
from __future__ import annotations

from scripts.codex_autopilot_gate import REPOSITORY, evaluate, valid_sha


class MergeBlocked(RuntimeError):
    """A required precondition was not proven or changed."""


def merge_verified(evidence: dict, github) -> object:
    """Invoke verified GitHub operations with an atomic expected HEAD.

    github must implement:
        get_pr_info(repository_full_name, pr_number) -> dict
        merge_pull_request(repository_full_name, pr_number,
                           merge_method, expected_head_sha) -> result

    Both methods must refer to REAL live GitHub state. Never substitute a
    model-authored snapshot or an endpoint without conditional SHA matching.
    """
    result = evaluate(evidence)
    if not result["allow_merge"]:
        raise MergeBlocked("Merge gate denied: " + ",".join(result["reasons"]))
    number = result["pr"]
    sha = result["head_sha"]
    if type(number) is not int or number <= 0 or not valid_sha(sha):
        raise MergeBlocked("Invalid PR number or exact HEAD")

    live = github.get_pr_info(repository_full_name=REPOSITORY, pr_number=number)
    if not isinstance(live, dict):
        raise MergeBlocked("Cannot confirm current GitHub PR state")
    if (live.get("head_sha") != sha or live.get("base") != "master" or
            live.get("merged") is not False or live.get("draft") is not False or
            live.get("mergeable") is not True):
        raise MergeBlocked("PR changed or is ineligible; re-discover/re-review")

    # This conditional argument MUST be sent on the final *mutation*, not
    # merely checked by get_pr_info. A race after the GET is rejected by GitHub.
    return github.merge_pull_request(
        repository_full_name=REPOSITORY, pr_number=number,
        merge_method="merge", expected_head_sha=sha,
    )
