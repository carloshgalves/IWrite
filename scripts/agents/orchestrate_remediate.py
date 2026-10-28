#!/usr/bin/env python3
"""Bounded, checkpointed Owner-offline remediation + independent re-review.

Never merges, deploys, edits parent test gates, starts Docker, or silently
claims that the separate export authorization debt (#208) is solved.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

import orchestrate as engine
import orchestrate_review as advisory

MAX_PER_RUN = 3
MAX_TOTAL = 6
EXPORT_ISSUE = 208


def partition_findings(findings: list[str]) -> tuple[list[str], list[str]]:
    """Recognize ONE proven pre-existing export finding, not all export bugs."""
    scoped, external = [], []
    for finding in findings:
        if ("src/main/java/com/iwrite/export/service/BookExportService.java" in finding
                and "requireBookReadAccess" in finding
                and ("EXPORT_MANUSCRIPT" in finding or "EXPORT_NOTEBOOK" in finding)):
            external.append(finding)
        else:
            scoped.append(finding)
    return scoped, external


def read_advisory(repo: Path, issue: int, pr: int, head: str) -> dict:
    path = repo / "target/model-orchestration" / f"issue-{issue}" / "adversarial" / head / "review-result.json"
    if not path.is_file():
        raise RuntimeError(f"Missing independent review for exact HEAD {head}: {path}. Run orchestrate_review.py first.")
    value = json.loads(path.read_text(encoding="utf-8"))
    if (value.get("kind") != "READ_ONLY_ADVISORY" or value.get("head") != head or
        value.get("issue") != issue or value.get("pr") != pr or
        value.get("verdict") not in ("PASS", "FINDINGS", "BLOCKED") or
        not isinstance(value.get("findings"), list) or
        any(not isinstance(f, str) for f in value["findings"])):
        raise RuntimeError("Review evidence missing/invalid identity, verdict or findings")
    if value["verdict"] == "PASS" and value["findings"]:
        raise RuntimeError("Contradictory PASS with findings")
    if value["verdict"] == "FINDINGS" and not value["findings"]:
        raise RuntimeError("Contradictory FINDINGS without findings")
    return value


def validate_issue208(repo: Path) -> None:
    item = advisory.gh_json_at(repo, ["issue", "view", str(EXPORT_ISSUE), "--json", "number,state,title"])
    if item.get("number") != EXPORT_ISSUE:
        raise RuntimeError("External export finding must be linked to Issue #208")


def ensure_no_export_changes(paths: list[str]) -> None:
    for path in paths:
        if (path.startswith("src/main/java/com/iwrite/export/") or
            path.startswith("src/test/java/com/iwrite/export/") or
            path.startswith("web/src/features/export/")):
            raise RuntimeError(f"Export authority belongs to Issue #208, not #307: {path}")


def run_checked_tests(worktree: Path, evidence: Path) -> None:
    """Run focused tests on native WSL, without Docker or new dependencies."""
    web = worktree / "web"
    for rel in ["vitest/vitest.mjs", "typescript/bin/tsc", "eslint/bin/eslint.js"]:
        if not (web / "node_modules" / rel).is_file():
            raise RuntimeError(f"Missing local dependency web/node_modules/{rel}; no install/pull performed")
    commands = [
        ("offline-and-session-unit", ["node", "node_modules/vitest/vitest.mjs", "run",
             "--maxWorkers=1", "--no-file-parallelism",
             "src/features/offline", "src/features/auth/components/session-guard.test.tsx",
             "src/features/auth/session-cache.test.ts", "src/features/auth/session-sync.test.tsx",
             "src/components/providers/query-provider.test.tsx"]),
        ("typescript", ["node", "node_modules/typescript/bin/tsc", "--noEmit"]),
        ("eslint", ["node", "node_modules/eslint/bin/eslint.js",
             "public/offline-sw.js", "public/offline/*.js", "src/features/offline",
             "src/features/auth/session-cache.ts", "src/features/auth/session-sync.ts",
             "src/features/auth/session.ts", "src/features/auth/components/session-guard.tsx",
             "src/components/providers/query-provider.tsx", "e2e/offline-consultation.e2e.ts"]),
    ]
    evidence.mkdir(parents=True, exist_ok=True)
    for name, cmd in commands:
        log_path = evidence / f"{name}.log"
        with log_path.open("w", encoding="utf-8") as log:
            log.write("COMMAND: " + " ".join(cmd) + "\n")
            log.flush()
            try:
                result = subprocess.run(cmd, cwd=web, stdout=log,
                                        stderr=subprocess.STDOUT, timeout=900)
            except subprocess.TimeoutExpired as exc:
                raise RuntimeError(f"Targeted {name} timed out; inspect {log_path}") from exc
            if result.returncode:
                raise RuntimeError(f"Targeted {name} failed exit={result.returncode}; inspect {log_path}")
        print(f"[remediation] PASS {name}: {log_path}", flush=True)
    engine.git(worktree, "diff", "--check")


def prompt_remediation(issue: dict, pr: dict, evidence: Path,
                       scoped: list[str], external: list[str]) -> str:
    return engine.prompt("remediate", issue, pr, evidence, scoped) + "\n" + "\n".join([
        "TARGET: PR #307, Issue #304. Resolve ONLY the in-scope Owner-offline findings above.",
        "DO NOT fix the preexisting export authority in #307. Tracked by Issue #208:",
        *[f"EXTERNAL #208 (NOT TO FIX HERE): {f}" for f in external],
        "Inspect current HEAD, design minimal negative-control regressions, preserve security contracts.",
        "Do not commit, push, merge, deploy, invoke Docker or edit protected files.",
        "PRODUCT/SECURITY DECISION ALREADY APPROVED IN ISSUE #304: OPTION B (Owner ONLY).",
        "Owner may reopen an encrypted scene offline within the original 72h lease even after",
        "browser/Service Worker restart. Do NOT require a surviving worker-memory clock anchor.",
        "Use the authenticated backend-issued expiry and best-effort persisted high-water clock",
        "checks to detect observable rollback. State explicitly in docs that offline time cannot",
        "resist arbitrary host clock/storage manipulation while the browser is closed.",
        "Never invent a trusted offline clock or claim absolute expiry enforcement.",
        "Normal 73h expiry, detectable rollback, no offline renewal, known 401/404 revocation,",
        "logout, identity/workspace switches, inter-tab fences and delayed denials remain binding.",
        "Align offline-installed and offline-owner-authorization E2E expectations with OPTION B;",
        "retain negative tests, and do NOT turn expected success into fail-closed assertions.",
        "Preserve independent 7-day pending drafts, Owner-only endpoint and Editor denial.",
        "Read decision: Issue #304 comment 6479041541; PR #307 comment 6479042397.",
        "Avoid unrelated export, AI permissions, and editorial collaboration.",
        "Do not repeat green browser/backend suites: focused TDD only. Do not claim PASS yourself.",
    ])


def review_fresh(repo: Path, issue: dict, pr: dict, worktree: Path,
                 head: str, external: list[str]) -> dict:
    proof = repo / "target/model-orchestration" / f"issue-{issue['number']}" / "adversarial" / head
    if (proof / "review-result.json").exists():
        return read_advisory(repo, issue["number"], pr["number"], head)
    instruction = (engine.prompt("review", issue, pr, proof) + advisory.SECURITY_SCOPE + "\n" +
        "INDEPENDENT RE-REVIEW OF A NEW SHA. Do not reuse the prior verdict. "
        "Challenge each claimed fix and check all Owner-offline security invariants. "
        "Full-book export in BookExportService.java is preexisting and tracked by Issue #208: "
        "do not call it resolved or change its code in #307; identify it as EXTERNAL #208 if repeated. "
        "Report all new/in-scope defects; avoid conflating missing host E2E with a CI PASS. "
        "PRODUCT DECISION APPROVED (Issue #304 comment 6479041541): OPTION B Owner-only; "
        "reopening encrypted data offline through worker/browser restart within 72h is REQUIRED, "
        "normal expiry/no offline renewal and observed revocation remain required, "
        "detect observable rollback best-effort. The unavoidable risk of a malicious device "
        "owner changing time/storage while closed is ACCEPTED and must be documented, "
        "not reported as an unresolved architecture decision or claimed impossible to eliminate. "
        "Do not suppress demonstrable leaks, 401/404 bypasses, concurrency bugs, "
        "or missing dynamic browser validation. Human release approval remains mandatory; "
        "no automatic merge.\n")
    raw = engine.codex_run("review", instruction, worktree, proof, schema=engine.REVIEW_SCHEMA)
    if not isinstance(raw, dict) or raw.get("verdict") not in ("PASS", "FINDINGS", "BLOCKED"):
        raise RuntimeError("Independent reviewer returned invalid verdict")
    findings = raw.get("findings")
    if not isinstance(findings, list) or any(not isinstance(f, str) for f in findings):
        raise RuntimeError("Independent reviewer returned invalid findings")
    if ((raw["verdict"] == "PASS" and findings) or
        (raw["verdict"] == "FINDINGS" and not findings)):
        raise RuntimeError("Independent reviewer returned contradictory verdict")
    if engine.git(worktree, "rev-parse", "HEAD") != head or engine.safe_changes(worktree):
        raise RuntimeError("Read-only review mutated source/HEAD; do not publish verdict")
    current = advisory.gh_json_at(repo, ["pr", "view", str(pr["number"]),
                                        "--json", "headRefOid,isDraft"])
    if current.get("headRefOid") != head or not current.get("isDraft"):
        raise RuntimeError("PR HEAD/draft changed during review; refuse stale verdict")
    engine.save_state(proof / "review-result.json", {
        "kind": "READ_ONLY_ADVISORY", "issue": issue["number"], "pr": pr["number"],
        "head": head, "verdict": raw["verdict"], "findings": findings,
        "review": raw, "tests_gate": "NOT_EVALUATED_IN_REVIEW_ONLY",
        "release_gate": "HUMAN_APPROVAL_REQUIRED",
        "external_issue": EXPORT_ISSUE, "prior_external_findings": external,
    })
    engine.persist_review(pr, worktree, raw, "review-only", 0, head)
    return read_advisory(repo, issue["number"], pr["number"], head)


def run(args: argparse.Namespace) -> int:
    if os.getenv("IWRITE_ORCHESTRATOR_CHILD") == "1":
        raise RuntimeError("Nested orchestration prohibited")
    if not 1 <= args.max_cycles <= MAX_PER_RUN:
        raise RuntimeError(f"--max-cycles must be between 1 and {MAX_PER_RUN}")
    if (args.issue, args.pr) != (304, 307):
        raise RuntimeError("This remediation policy is scoped only to Issue #304 / Draft PR #307")
    repo = engine.repo_root()
    issue, pr, worktree, head = advisory.validate_review_target(repo, args.issue, args.pr)
    validate_issue208(repo)
    base = repo / "target/model-orchestration" / f"issue-{args.issue}" / "remediation"
    state_file = base / f"pr-{args.pr}-state.json"
    state = json.loads(state_file.read_text(encoding="utf-8")) if state_file.exists() else {
        "kind": "REMEDIATION_ONLY", "issue": args.issue, "pr": args.pr,
        "phase": "READY", "rounds": 0, "head": head,
    }
    if (state.get("kind") != "REMEDIATION_ONLY" or state.get("issue") != args.issue or
        state.get("pr") != args.pr):
        raise RuntimeError("Remediation state has conflicting identity")
    if state.get("phase") not in ("READY", "OWNER_SCOPE_CLEAN"):
        raise RuntimeError("Interrupted/blocked remediation: inspect state and WIP; no auto-retry")
    if state.get("head") != head:
        raise RuntimeError("State HEAD does not match feature PR; inspect manually")
    prior = read_advisory(repo, args.issue, args.pr, head)
    if not args.execute:
        scoped, external = partition_findings(prior["findings"])
        print(f"[remediation] DRY RUN PR #{args.pr} HEAD={head}: "
              f"scoped={len(scoped)}, external #208={len(external)}, "
              f"cycles={state['rounds']}/{MAX_TOTAL}. No writes/Codex.")
        return 0
    if state["phase"] == "OWNER_SCOPE_CLEAN":
        print("[remediation] Owner scope already review-clean; human + dynamic gates still required.")
        return 0
    if not shutil.which("codex"):
        raise RuntimeError("Codex CLI unavailable")
    base.mkdir(parents=True, exist_ok=True)
    lock = base / f"pr-{args.pr}.lock"
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as exc:
        raise RuntimeError(f"Another run/stale lock at {lock}; inspect first") from exc
    os.close(fd)
    try:
        for _ in range(args.max_cycles):
            if state["rounds"] >= MAX_TOTAL:
                state["phase"] = "BLOCKED_MAX_CYCLES"
                engine.save_state(state_file, state)
                print("[remediation] Maximum total cycles reached. Human triage required.")
                return 2
            scoped, external = partition_findings(prior["findings"])
            if prior["verdict"] == "BLOCKED":
                state["phase"] = "BLOCKED_REVIEW"
                engine.save_state(state_file, state)
                return 2
            if not scoped:
                state.update({"phase": "OWNER_SCOPE_CLEAN", "head": head,
                              "external_issue": EXPORT_ISSUE, "external_findings": external,
                              "release_gate": "HUMAN_APPROVAL_REQUIRED",
                              "tests_gate": "TARGETED_ONLY_NOT_FULL_RELEASE"})
                engine.save_state(state_file, state)
                print(f"[remediation] Owner scope review-clean at {head}; #208 remains separate. NO MERGE.")
                return 0
            state.update({"phase": "REMEDIATING", "head": head,
                          "open_findings": scoped, "external_findings": external})
            engine.save_state(state_file, state)
            proof = base / f"cycle-{state['rounds'] + 1}-{head[:12]}"
            print(f"[remediation] Round {state['rounds'] + 1}: "
                  f"{len(scoped)} in-scope, {len(external)} external #208.", flush=True)
            engine.codex_run("remediate",
                             prompt_remediation(issue, pr, proof, scoped, external),
                             worktree, proof)
            if engine.git(worktree, "rev-parse", "HEAD") != head:
                raise RuntimeError("Remediator changed HEAD itself; manual audit required")
            changed = engine.safe_changes(worktree)
            ensure_no_export_changes(changed)
            if not changed:
                raise RuntimeError("Remediator made no source changes; cannot close findings")
            run_checked_tests(worktree, proof / "focused-tests")
            engine.checkpoint(worktree, args.issue, f"security-remediation-{state['rounds'] + 1}")
            new_head = engine.git(worktree, "rev-parse", "HEAD")
            if new_head == head:
                raise RuntimeError("Remediation checkpoint did not advance HEAD")
            state.update({"phase": "REVIEWING", "head": new_head,
                          "rounds": state["rounds"] + 1, "prior_head": head,
                          "focused_tests": str(proof / "focused-tests")})
            engine.save_state(state_file, state)
            print(f"[remediation] Checkpoint {new_head}; fresh independent review.", flush=True)
            prior = review_fresh(repo, issue, pr, worktree, new_head, external)
            head = new_head
            state["phase"] = "READY"
            engine.save_state(state_file, state)
        scoped, external = partition_findings(prior["findings"])
        if not scoped and prior["verdict"] != "BLOCKED":
            state.update({"phase": "OWNER_SCOPE_CLEAN", "external_issue": EXPORT_ISSUE,
                          "external_findings": external,
                          "release_gate": "HUMAN_APPROVAL_REQUIRED",
                          "tests_gate": "TARGETED_ONLY_NOT_FULL_RELEASE"})
            engine.save_state(state_file, state)
            print("[remediation] No in-scope findings left; human + dynamic gates remain.")
            return 0
        print(f"[remediation] STOP: {len(scoped)} in-scope findings remain after "
              f"{state['rounds']} rounds. Inspect review before a bounded retry.")
        return 2
    finally:
        lock.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--issue", type=int, required=True)
    parser.add_argument("--pr", type=int, required=True)
    parser.add_argument("--execute", action="store_true")
    parser.add_argument("--max-cycles", type=int, default=3)
    args = parser.parse_args()
    try:
        return run(args)
    except (RuntimeError, OSError, ValueError, KeyError, subprocess.SubprocessError) as exc:
        print(f"[remediation] BLOCKED: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
