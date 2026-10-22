#!/usr/bin/env python3
"""One Groq key, bounded per-model OpenCode fallback after explicit rate-limit failures.

The script keeps the same worktree between attempts, but it does not resume
OpenCode's conversation automatically. A follow-up attempt must inspect WIP.
Nothing is committed or published here; a separate trusted job does that.
"""
from __future__ import annotations

import argparse
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time

# Exactly these currently supported Groq model IDs; no user-supplied shell text.
MODELS = ("openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b")
QUOTA = re.compile(
    r'(?i)(?:\b(?:status|statuscode|status code|http|http status|code)\s*[:=]?\s*429\b'
    r'|\b429\s+(?:too many requests|rate limit)\b'
    r'|["\x27]status["\x27]\s*:\s*429\b'
    r'|\brate[_ -]?limit(?:[_ -]?(?:exceeded|reached|error))\b'
    r'|\b(?:too many requests|ratelimiterror)\b'
    r'|\b(?:token|request|daily|organization|org)\s+quota\s+(?:exceeded|reached)\b'
    r'|\b(?:tokens per minute|requests per day|tokens per day)\s+(?:exceeded|reached)\b)'
)
# We only classify quota after a FAILED or TIMED-OUT process; do not switch on
# a transient 429 that OpenCode has already recovered from successfully.


def model_order(primary: str, fallback: bool) -> list[str]:
    if primary not in MODELS:
        raise ValueError("Disallowed Groq model")
    return [primary] + ([item for item in MODELS if item != primary] if fallback else [])


def classification(log: str, return_code: int, timed_out: bool) -> str:
    if return_code == 0 and not timed_out:
        return "success"
    if QUOTA.search(log[-180_000:]):
        return "rate_limited"
    return "timeout" if timed_out else "failed"


def run_once(binary: str, model: str, prompt: str, log_path: Path,
             seconds: int, cwd: Path) -> tuple[str, int, int]:
    start = time.monotonic()
    timed_out = False
    with log_path.open("w", encoding="utf-8", errors="replace") as log:
        proc = subprocess.Popen(
            [binary, "run", "--agent", "build", "--model", f"groq/{model}", prompt],
            cwd=cwd, stdout=log, stderr=subprocess.STDOUT, start_new_session=True,
        )
        try:
            result = proc.wait(timeout=seconds)
        except subprocess.TimeoutExpired:
            timed_out = True
            os.killpg(proc.pid, signal.SIGTERM)
            try:
                result = proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                os.killpg(proc.pid, signal.SIGKILL)
                result = proc.wait()
    elapsed = int(time.monotonic() - start)
    # Only the runner reads these logs. They are not uploaded as artifacts.
    # Read only the tail: provider/agent output is untrusted and may be enormous.
    with log_path.open("rb") as stream:
        stream.seek(0, 2)
        stream.seek(max(0, stream.tell() - 180_000))
        body = stream.read().decode("utf-8", errors="replace")
    return classification(body, result, timed_out), result, elapsed


def execute(args: argparse.Namespace) -> int:
    if not os.environ.get("GROQ_API_KEY"):
        raise ValueError("Missing GROQ_API_KEY")
    if args.budget_seconds < 1 or args.budget_seconds > 360:
        raise ValueError("Budget must be 1..360 seconds")
    if args.attempt_seconds < 1 or args.attempt_seconds > 360:
        raise ValueError("Per-model timeout must be 1..360 seconds")
    worktree = args.worktree.resolve(strict=True)
    prompt = args.prompt_file.read_text(encoding="utf-8")
    if len(prompt) > 10_000 or not prompt.strip():
        raise ValueError("Missing or excessive trusted prompt")
    if not (worktree / ".git").exists():
        raise ValueError("Not a Git worktree")
    args.log_dir.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + args.budget_seconds
    for i, model in enumerate(model_order(args.model, args.enable_fallback), 1):
        left = int(deadline - time.monotonic())
        if left < 1:
            break
        allotted = min(args.attempt_seconds, left)
        effective_prompt = prompt
        if i > 1:
            effective_prompt = (
                "An earlier model hit an explicit provider quota limit. "
                "This is a NEW short session in the SAME worktree. Inspect the "
                "current git diff and tests before editing to avoid duplicating "
                "or overwriting partial work. Do not git commit/push; preserve "
                "all approved file changes.\n" + prompt
            )
        status, rc, elapsed = run_once(
            args.opencode, model, effective_prompt,
            args.log_dir / f"groq-attempt-{i}.log", allotted, worktree,
        )
        print(f"Groq attempt {i}/{len(model_order(args.model, args.enable_fallback))}: "
              f"{model} -> {status}; {elapsed}s", flush=True)
        if status == "success":
            return 0
        if status != "rate_limited":
            print("NO-GO: non-quota error or timeout, no model rotation", file=sys.stderr)
            return 1
        # Explicit quota event: the next model may have independent per-model
        # headroom; org-wide limits still apply. Never wait/retry same model.
    print("BLOCKED_QUOTA: no model succeeded inside bounded budget; "
          "WIP must still be checkpointed by the publisher", file=sys.stderr)
    return 23


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--model", default="openai/gpt-oss-20b")
    p.add_argument("--enable-fallback", action="store_true")
    p.add_argument("--budget-seconds", type=int, default=360)
    p.add_argument("--attempt-seconds", type=int, default=110)
    p.add_argument("--worktree", type=Path, required=True)
    p.add_argument("--prompt-file", type=Path, required=True)
    p.add_argument("--log-dir", type=Path, required=True)
    p.add_argument("--opencode", default="opencode")
    args = p.parse_args()
    try:
        return execute(args)
    except (OSError, ValueError) as err:
        print(f"NO-GO: fallback configuration or process failure: "
              f"{type(err).__name__}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
