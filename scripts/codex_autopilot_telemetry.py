#!/usr/bin/env python3
"""Offline audit of actual model/effort receipts and test-suite repetitions.

Does not invoke a model, read subscription quota or calculate imaginary usage.
Each agent runtime must capture its OWN observed provider/session metadata.
"""
from __future__ import annotations

import argparse
from collections import Counter, defaultdict
from datetime import datetime
import json
from pathlib import Path
import re

EFFORTS = {"low", "medium", "high", "xhigh"}
# Dispatch budgets are planning guardrails, not provider quota or monetary costs.
PHASE_MAX_MINUTES = {
    "DISCOVER": 5, "TRIAGE": 5, "PLAN": 5, "IMPLEMENT": 30,
    "TEST": 20, "REVIEW_NEW_SESSION": 15,
    "REMEDIATE": 15, "REMEDIATION": 15,
    "RE_REVIEW_NEW_SESSION": 15, "REPORT": 7,
    "PREFLIGHT": 3, "RESUME": 3, "MERGE_GATE": 5,
    "MERGE_COMMIT": 3, "CLOSE_ISSUE": 3, "NEXT": 2,
}
SHA = re.compile(r"[a-fA-F0-9]{40}\Z")
EFFECTIVE_SOURCES = {"provider_response", "codex_session_metadata", "executor_session_receipt", "runtime_receipt", "executor_receipt"}
USAGE_SOURCES = {"provider_usage_receipt", "executor_usage_receipt"}


MAX_DISPATCHES = {
    "DISCOVER": 1, "TRIAGE": 1, "PLAN": 1, "IMPLEMENT": 3,
    "TEST": 2, "REVIEW_NEW_SESSION": 2, "REMEDIATE": 2,
    "REMEDIATION": 2, "RE_REVIEW_NEW_SESSION": 2, "REPORT": 2,
    "PREFLIGHT": 1, "RESUME": 1, "MERGE_GATE": 1,
    "MERGE_COMMIT": 1, "CLOSE_ISSUE": 1, "NEXT": 1,
}


def timestamp(value):
    if not isinstance(value, str):
        return None
    try:
        obj = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return obj if obj.tzinfo and obj.utcoffset() is not None else None
    except ValueError:
        return None


def nonnegative_number(value):
    return type(value) in (int, float) and 0 <= value < float("inf")


def audit(document: object) -> dict:
    violations: list[str] = []
    if not isinstance(document, dict):
        return {"status": "INVALID", "violations": ["NOT_AN_OBJECT"]}
    sessions = document.get("sessions")
    validations = document.get("validations", [])
    if not isinstance(sessions, list) or not sessions:
        violations.append("AGENT_SESSIONS_MISSING")
        sessions = []
    if not isinstance(validations, list):
        violations.append("VALIDATIONS_NOT_A_LIST")
        validations = []

    routing_verified = 0
    usage_reported = 0
    quota_observed = 0
    totals = defaultdict(float)
    by_phase = defaultdict(lambda: {"elapsed_seconds": 0.0, "sessions": 0,
                                    "observed_input_tokens": 0,
                                    "observed_output_tokens": 0,
                                    "observed_cost_usd": 0.0,
                                    "usage_unavailable_sessions": 0})
    for index, session in enumerate(sessions):
        label = f"session[{index}]"
        if not isinstance(session, dict):
            violations.append(f"{label}:NOT_OBJECT")
            continue
        for field in ("session_id", "agent_role", "requested_model"):
            if not isinstance(session.get(field), str) or not session[field].strip():
                violations.append(f"{label}:MISSING_{field.upper()}")
        phase = session.get("phase")
        if not isinstance(phase, str) or phase not in PHASE_MAX_MINUTES:
            violations.append(f"{label}:INVALID_PHASE")
            continue
        start, end = timestamp(session.get("started_at")), timestamp(session.get("ended_at"))
        if start is None or end is None or end < start:
            violations.append(f"{label}:INVALID_TIMESTAMPS")
        else:
            elapsed = (end - start).total_seconds()
            by_phase[phase]["elapsed_seconds"] += elapsed
        by_phase[phase]["sessions"] += 1
        if (not isinstance(session.get("requested_effort"), str)
                or session["requested_effort"] not in EFFORTS):
            violations.append(f"{label}:INVALID_REQUESTED_EFFORT")
        effective = session.get("effective_model")
        effective_effort = session.get("effective_effort")
        source = session.get("effective_source")
        model_ref = session.get("effective_receipt_ref")
        if effective is None or effective_effort is None:
            if (effective is not None or effective_effort is not None or source is not None
                    or model_ref is not None):
                violations.append(f"{label}:PARTIAL_MODEL_RECEIPT")
            # Both unknown is legal: NEVER infer from parent UI or prompt.
        elif (not isinstance(effective, str) or not effective.strip()
              or not isinstance(effective_effort, str) or effective_effort not in EFFORTS
              or not isinstance(source, str) or source not in EFFECTIVE_SOURCES
              or not isinstance(model_ref, str) or not model_ref.strip()):
            violations.append(f"{label}:UNPROVEN_EFFECTIVE_MODEL")
        else:
            routing_verified += 1
            if ((effective != session.get("requested_model")
                 or effective_effort != session.get("requested_effort"))
                and (not isinstance(session.get("fallback_reason"), str)
                     or not session["fallback_reason"].strip())):
                violations.append(f"{label}:UNEXPLAINED_MODEL_FALLBACK")

        usage = session.get("usage")
        usage_source = session.get("usage_source")
        usage_ref = session.get("usage_receipt_ref")
        if usage is None:
            if usage_source is not None or usage_ref is not None:
                violations.append(f"{label}:USAGE_SOURCE_WITHOUT_DATA")
            by_phase[phase]["usage_unavailable_sessions"] += 1
        else:
            if (not isinstance(usage, dict) or not isinstance(usage_source, str)
                    or usage_source not in USAGE_SOURCES
                    or not isinstance(usage_ref, str) or not usage_ref.strip()):
                violations.append(f"{label}:UNVERIFIED_USAGE")
                by_phase[phase]["usage_unavailable_sessions"] += 1
            elif not all(nonnegative_number(usage.get(k)) for k in ("input_tokens", "output_tokens", "cost_usd")):
                violations.append(f"{label}:BAD_USAGE_NUMBERS")
                by_phase[phase]["usage_unavailable_sessions"] += 1
            else:
                if any(type(usage[k]) is not int for k in ("input_tokens", "output_tokens")):
                    violations.append(f"{label}:TOKEN_COUNT_MUST_BE_INTEGER")
                else:
                    usage_reported += 1
                    for key in ("input_tokens", "output_tokens", "cost_usd"):
                        by_phase[phase]["observed_" + key] += usage[key]
                        totals[key] += usage[key]
        quota = session.get("quota_observation")
        if quota is not None:
            if (not isinstance(quota, dict)
                or quota.get("source") not in ("codex_tui_status", "provider_account_ui", "provider_receipt")
                or not timestamp(quota.get("captured_at"))
                or not nonnegative_number(quota.get("remaining_percent"))
                or quota.get("remaining_percent") > 100
                or not isinstance(quota.get("window"), str) or not quota["window"].strip()):
                violations.append(f"{label}:INVALID_QUOTA_OBSERVATION")
            else:
                quota_observed += 1

    full = Counter()
    for index, check in enumerate(validations):
        label = f"validation[{index}]"
        if not isinstance(check, dict):
            violations.append(f"{label}:NOT_OBJECT")
            continue
        head, kind, suite = check.get("head_sha"), check.get("kind"), check.get("suite")
        if (not isinstance(head, str) or SHA.fullmatch(head) is None
            or kind not in ("FOCAL", "FULL")
            or not isinstance(suite, str) or not suite.strip()
            or type(check.get("exit_code")) is not int):
            violations.append(f"{label}:INVALID_TEST_RECEIPT")
            continue
        if kind == "FULL":
            key = (head.lower(), suite)
            full[key] += 1
            if full[key] == 1 and check.get("reason") != "FIRST_FINAL":
                violations.append(f"{label}:FIRST_FULL_REASON_INVALID")
            elif full[key] == 2:
                if (check.get("reason") != "TRANSIENT_VERIFY"
                    or not isinstance(check.get("diagnosis"), str)
                    or not check["diagnosis"].strip()):
                    violations.append(f"{label}:SECOND_FULL_NEEDS_DIAGNOSIS")
            elif full[key] > 2:
                violations.append(f"{label}:FULL_REPETITION_BUDGET_EXCEEDED")

    limit_exceeded = [
        phase for phase, d in by_phase.items()
        if d["elapsed_seconds"] > PHASE_MAX_MINUTES[phase] * 60
    ]
    # Exceeding an elapsed-time budget is reported, but NEVER converts tests
    # to FAIL nor invents quota spending. Stop *future* dispatches and checkpoint.
    model_status = ("VERIFIED" if sessions and routing_verified == len(sessions)
                    else "PARTIAL" if routing_verified else "MODEL_ROUTING_UNVERIFIED")
    cost_status = ("OBSERVED" if sessions and usage_reported == len(sessions)
                   else "PARTIAL" if usage_reported else "USAGE_TELEMETRY_UNAVAILABLE")
    return {
        "status": "VALID" if not violations else "INVALID",
        "violations": sorted(violations),
        "model_routing": model_status, "usage_telemetry": cost_status,
        "quota_observations": quota_observed,
        "totals_observed_only": dict(totals),
        "phase_totals": dict(by_phase),
        "soft_time_budget_exceeded": sorted(limit_exceeded),
        "full_suite_runs_by_head": [
            {"head_sha": head, "suite": suite, "runs": count}
            for (head, suite), count in sorted(full.items())
        ],
    }


def can_dispatch(document: object, phase: str) -> dict:
    """Admission guard BEFORE new work: bounds time and number of agent spawns."""
    if not isinstance(phase, str) or phase not in PHASE_MAX_MINUTES:
        return {"allow_dispatch": False, "reason": "INVALID_PHASE"}
    if not isinstance(document, dict):
        return {"allow_dispatch": False, "reason": "INVALID_EVIDENCE"}
    sessions = document.get("sessions", [])
    if not isinstance(sessions, list):
        return {"allow_dispatch": False, "reason": "INVALID_EVIDENCE"}
    if sessions:
        report = audit({"sessions": sessions, "validations": document.get("validations", [])})
        if report["status"] != "VALID":
            return {"allow_dispatch": False, "reason": "UNVERIFIED_EXISTING_EVIDENCE",
                    "violations": report["violations"]}
        completed = [entry for entry in sessions if entry["phase"] == phase]
        elapsed = report["phase_totals"].get(phase, {}).get("elapsed_seconds", 0.0)
    else:
        completed, elapsed = [], 0.0
    if len(completed) >= MAX_DISPATCHES[phase]:
        return {"allow_dispatch": False, "reason": "DISPATCH_COUNT_BUDGET",
                "phase": phase}
    if elapsed >= PHASE_MAX_MINUTES[phase] * 60:
        return {"allow_dispatch": False, "reason": "ACTIVE_TIME_BUDGET",
                "phase": phase}
    return {"allow_dispatch": True, "phase": phase,
            "remaining_dispatches": MAX_DISPATCHES[phase] - len(completed),
            "remaining_soft_seconds": PHASE_MAX_MINUTES[phase] * 60 - elapsed,
            "note": "No subscription quota or billed model usage inferred"}


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--evidence-json", type=Path, required=True)
    parser.add_argument("--can-dispatch-phase", choices=sorted(PHASE_MAX_MINUTES))
    args = parser.parse_args()
    data = json.loads(args.evidence_json.read_text(encoding="utf-8"))
    if args.can_dispatch_phase:
        result = can_dispatch(data, args.can_dispatch_phase)
        print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
        return 0 if result["allow_dispatch"] else 2
    result = audit(data)
    print(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True))
    return 0 if result["status"] == "VALID" else 2


if __name__ == "__main__":
    raise SystemExit(main())
