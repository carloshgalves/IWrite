"""Conservative, local evidence for a Codex CLI routing decision.

Only Codex machine-readable stdout and a uniquely correlated, fresh, local
session rollout can establish *CLI-reported* model and reasoning effort.
This is not a cryptographic attestation of the remote inference service.
"""
from __future__ import annotations

import json
from pathlib import Path
import re

# A bounded phase must not spend unbounded time parsing runaway local logs.
MAX_EVIDENCE_BYTES = 128 * 1024 * 1024

UUID = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$",
    re.IGNORECASE,
)


def _thread_id(log: Path) -> str | None:
    """Read only Codex --json stdout; corrupt/ambiguous event streams fail closed."""
    ids = set()
    try:
        if log.stat().st_size > MAX_EVIDENCE_BYTES:
            return None
        with log.open(encoding="utf-8") as events:
            for line in events:
                item = json.loads(line)
                if not isinstance(item, dict):
                    return None
                if item.get("type") == "thread.started":
                    candidate = item.get("thread_id")
                    if not isinstance(candidate, str) or not UUID.fullmatch(candidate):
                        return None
                    ids.add(candidate)
    except (OSError, UnicodeError, ValueError, RuntimeError):
        return None
    return next(iter(ids)) if len(ids) == 1 else None


def _context_identity(payload: object) -> tuple[str, str] | None:
    if not isinstance(payload, dict):
        return None
    model = payload.get("model")
    collaboration = payload.get("collaboration_mode")
    if collaboration is not None and not isinstance(collaboration, dict):
        return None
    effort_fields = [payload.get("effort"), payload.get("model_reasoning_effort")]
    if isinstance(collaboration, dict):
        effort_fields.append(collaboration.get("reasoning_effort"))
        settings = collaboration.get("settings")
        if settings is not None and not isinstance(settings, dict):
            return None
        if isinstance(settings, dict):
            effort_fields.append(settings.get("reasoning_effort"))
    # Do not silently prefer one telemetry field over a contradictory one.
    if not isinstance(model, str) or not model.strip():
        return None
    if any(value is not None and
           (not isinstance(value, str) or not value.strip())
           for value in effort_fields):
        return None
    values = {value for value in effort_fields if value is not None}
    if len(values) != 1:
        return None
    return model, next(iter(values))


def _session_identity(path: Path, thread_id: str, cwd: Path) -> tuple[bool, tuple[str, str] | None]:
    """Return whether header matches this session and its complete, unique route.

    Once a header matches, any malformed/incomplete/conflicting turn context
    invalidates the whole session rather than being silently discarded.
    """
    try:
        with path.open(encoding="utf-8") as events:
            first_line = next(events, None)
            if first_line is None:
                return False, None
            header = json.loads(first_line)
            if not isinstance(header, dict) or header.get("type") != "session_meta":
                return False, None
            payload = header.get("payload")
            if not isinstance(payload, dict) or payload.get("id") != thread_id:
                return False, None
            reported_cwd = payload.get("cwd")
            if (not isinstance(reported_cwd, str) or not Path(reported_cwd).is_absolute()
                    or Path(reported_cwd).resolve() != cwd.resolve()):
                return True, None
            identities = set()
            for line in events:
                event = json.loads(line)
                if not isinstance(event, dict):
                    return True, None
                if event.get("type") == "session_meta":
                    return True, None  # Multiple headers invalidate provenance.
                if event.get("type") == "turn_context":
                    identity = _context_identity(event.get("payload"))
                    if identity is None:
                        return True, None
                    identities.add(identity)
                    if len(identities) > 1:
                        return True, None
            return True, next(iter(identities)) if len(identities) == 1 else None
    except (OSError, UnicodeError, ValueError, RuntimeError):
        # Any partial/corrupt candidate is inconclusive, never affirmative.
        return True, None


def _effective(session_root: Path, thread_id: str, *, started_ns: int,
               cwd: Path) -> tuple[str, str] | None:
    """Require one non-symlinked, fresh session, with matching id and cwd."""
    matched = []
    try:
        root = session_root.resolve()
        for path in session_root.glob(f"**/*{thread_id}*.jsonl"):
            if (path.is_symlink() or not path.is_file() or
                    not path.resolve().is_relative_to(root)):
                return None
            session_stat = path.stat()
            if session_stat.st_size > MAX_EVIDENCE_BYTES:
                return None
            if session_stat.st_mtime_ns < started_ns:
                # A stale file with this identifier is not evidence of this run.
                return None
            is_session, identity = _session_identity(path, thread_id, cwd)
            if is_session:
                matched.append(identity)
    except (OSError, UnicodeError, ValueError, RuntimeError):
        return None
    return matched[0] if len(matched) == 1 else None


def attest(log: Path, session_root: Path, model: str, effort: str,
           phase: str, exit_code: int | None, *, started_ns: int,
           cwd: Path) -> dict:
    """Return conservative status; callers must gate continuation on it."""
    thread_id = _thread_id(log)
    record = {
        "schema_version": 2, "phase": phase,
        "requested": {"model": model, "effort": effort},
        "observed": None, "status": "UNVERIFIED",
        "source": "codex_json_stdout+session_turn_context",
        "thread_id": thread_id, "exit_code": exit_code,
    }
    if thread_id:
        observed = _effective(session_root, thread_id,
                              started_ns=started_ns, cwd=cwd)
        if observed is not None:
            record["observed"] = {"model": observed[0], "effort": observed[1]}
            record["status"] = ("VERIFIED_PROVIDER_REPORTED" if
                                observed == (model, effort) else "MISMATCH")
    return record


def save_attestation(path: Path, value: dict) -> None:
    """Atomically replace only the current attempt's attestation receipt."""
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)
