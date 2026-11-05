#!/usr/bin/env python3
"""Fail-closed request validation; not a dependency security scanner."""
import os
import re
import sys


def main(env):
    for name in ("BASE_SHA", "HEAD_SHA", "WORKFLOW_SHA", "RUN_SHA"):
        if not re.fullmatch(r"[0-9a-f]{40}", env.get(name, "")):
            print(f"invalid {name}", file=sys.stderr)
            return 2
    if env.get("RUN_REF") != "refs/heads/master":
        print("dispatch must use master", file=sys.stderr)
        return 2
    if env["WORKFLOW_SHA"] != env["RUN_SHA"]:
        print("workflow and checkout revisions differ", file=sys.stderr)
        return 2
    if not env.get("WORKFLOW_REF", "").endswith("/.github/workflows/dependency-diff.yml@refs/heads/master"):
        print("unexpected workflow ref", file=sys.stderr)
        return 2
    print("NOT IMPLEMENTED: no dependency security verdict; verify current base and head independently", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main(os.environ))
