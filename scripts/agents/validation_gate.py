"""Fail-closed validation decisions for the Codex orchestration runner.

No permission escalation occurs here. An agent cannot turn an unavailable test
into a PASS or erase an earlier blocked-state checkpoint by simply retrying.
"""
from __future__ import annotations

from typing import Any

VALIDATION_RESULTS = ("PASS", "FAIL", "NOT_RUN", "BLOCKED_ENVIRONMENT", "BLOCKED_QUOTA")


def validation_decision(payload: dict[str, Any]) -> str:
    """Return PASS, DIAGNOSE, or BLOCK; never infer success from prose."""
    if not isinstance(payload, dict):
        raise RuntimeError("Validation result is not a JSON object")
    result = payload.get("result")
    evidence = payload.get("evidence")
    if result not in VALIDATION_RESULTS or not isinstance(evidence, list) or any(
        not isinstance(item, str) or not item.strip() for item in evidence
    ):
        raise RuntimeError("Invalid validation result or evidence contract")
    blockers = payload.get("blockers", [])
    if not isinstance(blockers, list) or any(not isinstance(item, str) for item in blockers):
        raise RuntimeError("Invalid validation blockers contract")
    if not evidence:
        raise RuntimeError("Every validation outcome requires concrete execution evidence")
    if result == "PASS":
        if blockers:
            raise RuntimeError("PASS requires executed evidence and zero blockers")
        # A sentence such as "NOT_RUN: Docker unavailable" is not an executed
        # command, and must never be sufficient to grant a green gate.
        runs = payload.get("executions")
        if not isinstance(runs, list) or not runs:
            raise RuntimeError("PASS requires structured command/exit/HEAD/artifact records")
        for run in runs:
            if (not isinstance(run, dict) or
                not isinstance(run.get("command"), str) or not run["command"].strip() or
                type(run.get("exit_code")) is not int or run["exit_code"] != 0 or
                not isinstance(run.get("head"), str) or not run["head"].strip() or
                not isinstance(run.get("scope"), str) or not run["scope"].strip() or
                not isinstance(run.get("artifact"), str) or not run["artifact"].strip()):
                raise RuntimeError("PASS contains an invalid structured execution record")
        return "PASS"
    if result == "FAIL":
        return "DIAGNOSE"  # An independent agent must confirm a reproducible product finding.
    return "BLOCK"


def preflight_decision(payload: dict[str, Any]) -> str:
    """Use evidence from the *child sandbox*, not probes in the WSL parent."""
    if not isinstance(payload, dict) or payload.get("result") not in ("READY", "BLOCKED_ENVIRONMENT"):
        raise RuntimeError("Invalid sandbox preflight result")
    evidence = payload.get("evidence")
    blocked = payload.get("blocked_capabilities")
    if (not isinstance(evidence, list) or not evidence or
        any(not isinstance(x, str) or not x.strip() for x in evidence) or
        not isinstance(blocked, list) or
        any(not isinstance(x, str) or not x.strip() for x in blocked)):
        raise RuntimeError("Preflight must record evidence and explicit blocked capabilities")
    if payload["result"] == "READY" and blocked:
        raise RuntimeError("Preflight READY contradicts blocked capabilities")
    if payload["result"] == "BLOCKED_ENVIRONMENT" and not blocked:
        raise RuntimeError("Preflight blocked without identifying a capability")
    return "PASS" if payload["result"] == "READY" else "BLOCK"


def blocked_checkpoint(state: dict[str, Any], *, head: str, phase: str,
                       status: str, evidence: list[str]) -> None:
    """Persist useful state for an explicit, non-destructive retry."""
    state["blocked_validation"] = {
        "head": head,
        "phase": phase,
        "status": status,
        "evidence": evidence[:20],
    }
    state["result"] = "VALIDATION_BLOCKED"


def assert_retry_allowed(state: dict[str, Any], *, head: str, retry_requested: bool) -> None:
    blocked = state.get("blocked_validation")
    if blocked and blocked.get("head") == head and not retry_requested:
        raise RuntimeError(
            "Same HEAD was blocked in sandbox validation. Inspect state.json and logs; "
            "resolve the environment or arrange independently verified external validation. "
            "Then pass --retry-blocked to explicitly repeat. No sandbox bypass is automatic."
        )
    # A retry authorizes one new attempt; it does not erase the existing
    # checkpoint. Keep the original evidence until a new result supersedes it.
    # Losing it here makes a killed retry indistinguishable from a fresh run.
