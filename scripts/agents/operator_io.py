"""Operator decisions and real-time Codex event streaming for the CLI.

Never turns an unattended job into an implicit product-policy approval.
The child process remains governed by the orchestrator's existing sandbox.
"""
from __future__ import annotations

import codecs
import json
import os
from pathlib import Path
import re
import selectors
import signal
import subprocess
import sys
import threading
import time
from typing import TextIO


def prompt_human_decision(question: str, *, interactive: bool | None = None,
                          input_fn=None) -> str | None:
    """Ask a human in a real terminal. None means unanswered, never approval."""
    question = question.strip()
    if not question:
        raise ValueError("Human decision question must be non-empty")
    if interactive is None:
        interactive = sys.stdin.isatty() and sys.stdout.isatty()
    print("\n[orchestrate] DECISÃO HUMANA NECESSÁRIA", flush=True)
    print(question, flush=True)
    if not interactive:
        print("[orchestrate] Sem TTY interativo. A pergunta foi salva no checkpoint. "
              "Execute novamente no Ubuntu/WSL para responder.", flush=True)
        return None
    read = input if input_fn is None else input_fn
    for _ in range(3):
        try:
            answer = read("Sua decisão (ou 'cancelar'): ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\n[orchestrate] Resposta pendente, sem decisão presumida.", flush=True)
            return None
        if answer.lower() in ("cancelar", "cancel", "sair", "exit"):
            return None
        if answer and len(answer) <= 2000:
            return answer
        print("[orchestrate] Escreva uma resposta de 1 a 2000 caracteres.", flush=True)
    return None


def _safe_terminal(s: object, max_chars: int = 460) -> str:
    raw = str(s or "")
    # Avoid control sequences and obvious token exposure in a live transcript.
    raw = re.sub(r"(?i)\b(?:sk-[A-Za-z0-9_-]{12,}|ghp_[A-Za-z0-9]{20,})\b",
                 "[redacted-token]", raw)
    raw = re.sub(r"\x1b\[[0-9;]*[A-Za-z]", "", raw)
    raw = "".join(ch for ch in raw if ch == "\n" or ch == "\t" or ord(ch) >= 32)
    return raw[:max_chars]


def _display_event(line: str, phase: str) -> None:
    try:
        event = json.loads(line)
    except json.JSONDecodeError:
        # Codex may interleave a non-JSON warning on stderr.
        if line.strip():
            print(f"  [{phase}] {_safe_terminal(line)}", flush=True)
        return
    kind = event.get("type", "")
    item = event.get("item") or {}
    item_kind = item.get("type", "")
    if kind == "thread.started":
        print(f"  [{phase}] sessão iniciada", flush=True)
    elif kind == "item.started":
        if item_kind == "command_execution":
            print(f"  [{phase}] $ {_safe_terminal(item.get('command'))}", flush=True)
        elif item_kind == "file_change":
            print(f"  [{phase}] editando arquivos...", flush=True)
        elif item_kind == "mcp_tool_call":
            print(f"  [{phase}] ferramenta: {_safe_terminal(item.get('server') or item.get('tool'), 140)}", flush=True)
    elif kind == "item.completed":
        if item_kind == "command_execution":
            print(f"  [{phase}] comando concluído (exit={item.get('exit_code', '?')})", flush=True)
        elif item_kind == "file_change":
            print(f"  [{phase}] alteração de arquivos concluída", flush=True)
        elif item_kind == "agent_message":
            print(f"  [{phase}] {_safe_terminal(item.get('text'), 900)}", flush=True)
    elif kind == "turn.completed":
        usage = event.get("usage") or {}
        print(f"  [{phase}] etapa concluída (tokens: {usage.get('input_tokens', '?')} entrada, "
              f"{usage.get('output_tokens', '?')} saída)", flush=True)
    elif kind in ("turn.failed", "error"):
        print(f"  [{phase}] ERRO: {_safe_terminal(event.get('message') or event.get('error'))}", flush=True)


def stream_codex_events(args: list[str], *, cwd: Path, prompt: str,
                        env: dict[str, str], timeout: int, log: TextIO,
                        phase: str) -> int:
    """Stream JSONL from codex exec without waiting until the child finishes.

    Stores raw events while rendering a concise terminal activity view. A
    timeout kills only the new process session, never unrelated Docker assets.
    """
    proc = subprocess.Popen(
        args, cwd=cwd, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT, bufsize=0, start_new_session=(os.name == "posix"),
    )

    def send_prompt() -> None:
        try:
            if proc.stdin is not None:
                proc.stdin.write(prompt.encode("utf-8"))
                proc.stdin.close()
        except (BrokenPipeError, OSError, ValueError):
            pass

    writer = threading.Thread(target=send_prompt, daemon=True)
    writer.start()
    decoder = codecs.getincrementaldecoder("utf-8")(errors="replace")
    fragment = ""
    deadline = time.monotonic() + timeout
    last_heartbeat = time.monotonic()

    def process_text(text: str) -> None:
        nonlocal fragment
        fragment += text
        while "\n" in fragment:
            line, fragment = fragment.split("\n", 1)
            log.write(line + "\n")
            log.flush()
            _display_event(line, phase)

    def stop_child() -> None:
        if proc.poll() is None:
            if os.name == "posix":
                try:
                    os.killpg(proc.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            else:
                proc.kill()
            proc.wait()

    try:
        assert proc.stdout is not None
        with selectors.DefaultSelector() as selector:
            selector.register(proc.stdout, selectors.EVENT_READ)
            while selector.get_map():
                now = time.monotonic()
                if now >= deadline:
                    raise subprocess.TimeoutExpired(args, timeout)
                events = selector.select(min(0.5, deadline - now))
                if not events and now - last_heartbeat >= 20:
                    print(f"  [{phase}] agente em execução; aguardando próximo evento...", flush=True)
                    last_heartbeat = now
                for key, _ in events:
                    chunk = os.read(key.fd, 65536)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    last_heartbeat = time.monotonic()
                    process_text(decoder.decode(chunk))
        process_text(decoder.decode(b"", final=True))
        if fragment:
            log.write(fragment + "\n")
            log.flush()
            _display_event(fragment, phase)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise subprocess.TimeoutExpired(args, timeout)
        return proc.wait(timeout=remaining)
    except BaseException:
        stop_child()
        raise
    finally:
        if proc.stdout is not None:
            proc.stdout.close()
        writer.join(timeout=1)
