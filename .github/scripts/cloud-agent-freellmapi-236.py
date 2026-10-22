#!/usr/bin/env python3
"""Ephemeral FreeLLMAPI bootstrap for IWrite issue #236. Never print credentials."""
import json
import os
from pathlib import Path
import secrets
import sys
import time
import urllib.error
import urllib.request

ROOT = Path(os.environ["RUNNER_TEMP"]) / "iwrite-freeapi-236"
BASE = "http://127.0.0.1:3001"
ADMIN = "issue236@localhost.test"


def private_write(name, value):
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    target = ROOT / name
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(value)
    return target


def request(path, *, payload=None, token=None, timeout=12):
    body = None if payload is None else json.dumps(payload).encode()
    headers = {"Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if token:
        headers["Authorization"] = "Bearer " + token
    req = urllib.request.Request(BASE + path, data=body, headers=headers)
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.load(response)


def build():
    groq = os.getenv("GROQ_API_KEY", "").strip()
    google = os.getenv("GOOGLE_GENERATIVE_AI_API_KEY", "").strip()
    if not (groq or google):
        raise RuntimeError("No GROQ_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY secret is present")
    admin_pass = secrets.token_urlsafe(42)
    private_write("admin.pass", admin_pass)
    private_write("encryption.key", secrets.token_hex(32))
    keys = []
    if groq:
        keys.append({"platform": "groq", "key": groq, "label": "actions-issue236"})
    if google:
        keys.append({"platform": "google", "key": google, "label": "actions-issue236"})
    cfg = {
        "admin": {"email": ADMIN, "password": admin_pass},
        "keys": keys,
        "routing": {"strategy": "balanced"}
    }
    private_write("config.json", json.dumps(cfg))
    print("FreeLLMAPI startup config generated for " + " and ".join(k["platform"] for k in keys) + " (keys redacted)")


def ready():
    # A short bounded wait: a failed image boot must not stall GitHub Actions.
    until = time.monotonic() + 70
    while time.monotonic() < until:
        try:
            response = request("/api/ping", timeout=3)
            if response.get("status") == "ok":
                break
        except (OSError, ValueError, urllib.error.URLError):
            time.sleep(2)
    else:
        raise RuntimeError("FreeLLMAPI failed its local health check within 70 seconds")

    password = (ROOT / "admin.pass").read_text(encoding="utf-8")
    login = request("/api/auth/login", payload={"email": ADMIN, "password": password})
    token = login.get("token")
    if not token:
        raise RuntimeError("FreeLLMAPI dashboard authentication failed")
    api_key = request("/api/settings/api-key", token=token).get("apiKey")
    if not api_key or not api_key.startswith("freellmapi-"):
        raise RuntimeError("FreeLLMAPI unified proxy key missing")
    private_write("unified.key", api_key)
    catalog = request("/v1/models?execution_status=ready", token=api_key)
    rows = [x for x in catalog.get("data", []) if isinstance(x, dict)]
    candidates = [m for m in rows if m.get("id") not in ("auto", "fusion") and not str(m.get("id", "")).startswith(("auto:", "claude-"))]
    print("Local FreeLLMAPI ready; catalog rows marked ready:", len(candidates))
    for item in candidates[:12]:
        print("  catalog candidate:", str(item.get("id", ""))[:100])
    if not candidates:
        raise RuntimeError("No connected upstream model is ready; check provider secrets and quotas")


def probe():
    api_key = (ROOT / "unified.key").read_text(encoding="utf-8")
    # Functional agent compatibility test: tool calls must pass the proxy.
    body = {
        "model": "auto",
        "messages": [{"role": "user", "content": "Call the ping tool with value ok; do not answer in plain text."}],
        "tools": [{"type": "function", "function": {
            "name": "ping",
            "description": "Confirms basic tool calling support",
            "parameters": {"type": "object", "properties": {"value": {"type": "string"}}, "required": ["value"]}
        }}],
        "tool_choice": "required",
        "max_tokens": 90
    }
    try:
        answer = request("/v1/chat/completions", payload=body, token=api_key, timeout=55)
        choices = answer.get("choices", [])
        calls = (choices[0].get("message") or {}).get("tool_calls", []) if choices else []
        if not calls:
            raise RuntimeError("Router returned no tool call; coding agent compatibility is not proven")
        print("FreeLLMAPI tool-call probe succeeded")
    except urllib.error.HTTPError as e:
        print("FreeLLMAPI tool-call probe HTTP", e.code, "(upstream may be exhausted or tool calls unsupported)")
        raise


if __name__ == "__main__":
    try:
        {"build": build, "ready": ready, "probe": probe}[sys.argv[1]]()
    except Exception as exc:
        # HTTP exceptions may include upstream request bodies. Print only the category.
        print("FreeLLMAPI bootstrap failed:", type(exc).__name__, file=sys.stderr)
        sys.exit(1)
