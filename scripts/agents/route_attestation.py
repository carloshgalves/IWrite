"""Conservative, local Codex route attestation.

Codex CLI flags are requests, not evidence of the effective model. Only
correlated Codex session telemetry may establish provider-reported identity.
No model is ever inferred from assistant prose, filenames alone, or exit code.
"""
from __future__ import annotations

import json
from pathlib import Path
import re

VALID_ID = re.compile(r"^[0-9a-fA-F-]{20,80}$")


def _records(path: Path):
    try:
        with path.open(encoding="utf-8") as handle:
            for line in handle:
                try:
                    value = json.loads(line)
                except (ValueError, UnicodeError):
                    continue
                if isinstance(value, dict):
                    yield value
    except (OSError, UnicodeError):
        return


def _thread_id(log: Path) -> str | None:
    ids = {event.get("thread_id") for event in _records(log)
           if event.get("type") == "thread.started" and
           isinstance(event.get("thread_id"), str)}
    return next(iter(ids)) if len(ids) == 1 and VALID_ID.fullmatch(next(iter(ids))) else None


def _effective(session_root: Path, thread_id: str):
    # Identity must be established by a session_meta payload, not path naming.
    # Search only session files with matching thread identifier in their names.
    matches = []
    for path in session_root.glob(f"**/*{thread_id}*.jsonl"):
        if not path.is_file() or path.is_symlink():
            continue
        records = _records(path)
        header = next(records, None)
        if (not header or header.get("type") != "session_meta" or
            not isinstance(header.get("payload"), dict) or
            header["payload"].get("id") != thread_id):
            continue
        observed = []
        for event in records:
            if event.get("type") != "turn_context":
                continue
            payload = event.get("payload")
            if not isinstance(payload, dict):
                continue
            model = payload.get("model")
            effort = payload.get("effort") or payload.get("model_reasoning_effort")
            collaboration = payload.get("collaboration_mode")
            if not effort and isinstance(collaboration, dict):
                effort = collaboration.get("reasoning_effort")
                settings = collaboration.get("settings")
                if not effort and isinstance(settings, dict):
                    effort = settings.get("reasoning_effort")
            if isinstance(model, str) and isinstance(effort, str):
                observed.append((model, effort))
        if observed:
            matches.append((path, observed))
    # An ambiguous or conflicting telemetry set is never a confirmation.
    if len(matches) != 1 or len(set(matches[0][1])) != 1:
        return None
    return matches[0][1][0]


def attest(log: Path, session_root: Path, model: str, effort: str,
           phase: str, exit_code: int | None) -> dict:
    thread_id = _thread_id(log)
    record = {
        "schema_version": 1, "phase": phase,
        "requested": {"model": model, "effort": effort},
        "observed": None, "status": "UNVERIFIED",
        "source": "codex_session_turn_context",
        "thread_id": thread_id, "exit_code": exit_code,
    }
    if thread_id:
        observed = _effective(session_root, thread_id)
        if observed:
            record["observed"] = {"model": observed[0], "effort": observed[1]}
            record["status"] = ("VERIFIED_PROVIDER_REPORTED" if
                                observed == (model, effort) else "MISMATCH")
    return record


def save_attestation(path: Path, value: dict) -> None:
    # Local evidence directory is outside the commit/push allowlist.
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)
