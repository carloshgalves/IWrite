#!/usr/bin/env python3
"""Plan a Codex Cloud reset+10min recovery from verified /status evidence.

Input is sanitized structured observation; output is PLAN ONLY. It never
schedules work, scrapes credentials, contacts Codex, or uses a paid API.
"""
from __future__ import annotations
import argparse
from datetime import datetime, timedelta
import json
from pathlib import Path


def _time(value):
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt if dt.tzinfo and dt.utcoffset() is not None else None
    except ValueError:
        return None


def plan(data):
    base = {"status": "QUOTA_UNVERIFIED", "run_at": None,
            "schedule_created": False}
    if not isinstance(data, dict) or data.get("source") != "codex_tui:/status":
        return base
    if data.get("environment") != "IWrite":
        return {**base, "status": "WRONG_ENVIRONMENT"}
    captured = _time(data.get("captured_at"))
    limits = data.get("limits")
    if not captured or not isinstance(limits, list) or not limits:
        return base
    resets = []
    for limit in limits:
        if not isinstance(limit, dict):
            return base
        percentage = limit.get("remaining_percent")
        if type(percentage) not in (float, int) or not 0 <= percentage <= 100:
            return base
        if percentage <= 10:
            dt = _time(limit.get("resets_at"))
            if dt is None or dt <= captured:
                return base
            resets.append(dt)
    if not resets:
        return {**base, "status": "QUOTA_ABOVE_THRESHOLD"}
    run_at = (max(resets) + timedelta(minutes=10)).isoformat()
    if data.get("existing_schedule_id"):
        status = "VERIFY_EXISTING_SCHEDULE"
    elif data.get("cloud_scheduler_verified") is True:
        status = "READY_FOR_ONCE_SUBMISSION"
    else:
        status = "RESET_KNOWN_SCHEDULER_UNAVAILABLE"
    return {**base, "status": status, "run_at": run_at}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--status-json", type=Path, required=True)
    args = p.parse_args()
    result = plan(json.loads(args.status_json.read_text(encoding="utf-8")))
    print(json.dumps(result, sort_keys=True))
    return 0 if result["status"] == "READY_FOR_ONCE_SUBMISSION" else 2


if __name__ == "__main__":
    raise SystemExit(main())
