#!/usr/bin/env python3
"""Read-only Codex Cloud capability probe. Never changes host state or uses secrets."""
from __future__ import annotations
import json
import shutil
import socket
import subprocess
import sys


def check(command: list[str], seconds: int = 8) -> dict:
    if not shutil.which(command[0]):
        return {"status": "NOT_INSTALLED"}
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=seconds)
        return {"status": "AVAILABLE" if result.returncode == 0 else "BLOCKED",
                "exit_code": result.returncode}
    except subprocess.TimeoutExpired:
        return {"status": "TIMEOUT"}
    except OSError as exc:
        return {"status": "BLOCKED", "error_class": type(exc).__name__}


def loopback() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
        return "AVAILABLE"
    except OSError:
        return "BLOCKED"


def main() -> int:
    tools = {"git": ["git", "--version"], "python": [sys.executable, "--version"],
             "node": ["node", "--version"], "npm": ["npm", "--version"],
             "java": ["java", "-version"], "docker": ["docker", "info", "--format", "{{.ServerVersion}}"],
             "docker_compose": ["docker", "compose", "version"],
             "gh": ["gh", "--version"]}
    result = {name: check(cmd) for name, cmd in tools.items()}
    result["loopback"] = {"status": loopback()}
    result["capability_only"] = True
    result["db_container_e2e_executed"] = False
    print(json.dumps(result, ensure_ascii=False, indent=2))
    # Read-only probe exits 0 even if some tools are blocked. Caller selects tasks
    # according to actual requirements, never treats this as an integration PASS.
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
