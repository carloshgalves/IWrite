# Bounded multi-model issue orchestration

Entrypoint: `$orchestrate` in the Codex CLI (after this Draft PR is merged), or `python3 scripts/agents/orchestrate.py` for a safe read-only selection dry-run.

## What it does

One local coordinator reads open GitHub Issues and PRs, prefers a resumable Draft PR over inventing new work, checks explicit blockers, asks Sol Medium to decide whether tickets are needed, invokes Sol High for code and independent review, uses Sol Medium for tests and known-finding closure, and Luna Medium for a short handoff. If needed, only a genuinely cross-module architectural decision escalates for one Astra High read-only consultation. It stops at a Draft PR with outstanding manual gates; there is no merge or deployment path.

This is not automatic switching of the interactive parent model: Python starts a separate `codex exec` process per phase with explicit `--model` and `-c model_reasoning_effort=...`. Parent session model stays what the user selected. Independent subprocesses prevent growing one enormous chat context; they still share account credit limits. A quota failure does not bypass those limits or retry with an unapproved model.

## Commands

```bash
cd ~/dev/IWrite
python3 -m unittest discover -s scripts/agents -p test_orchestrate.py
node .agents/validate-skills.mjs
python3 scripts/agents/orchestrate.py
python3 scripts/agents/orchestrate.py --issue 278
python3 scripts/agents/orchestrate.py --execute --issue 278
```

To let the agent choose work after a dry-run, use `python3 scripts/agents/orchestrate.py --execute`; the user invokes `$orchestrate` for the same bounded workflow. `--allow-astra-xhigh` explicitly authorizes XHigh ONLY on a verified exceptional architectural escalation; it does not select Astra for routine phases.

## Recovery and limits

- Local phase logs and machine state: `target/model-orchestration/issue-N/`, ignored by Git. No manuscript/private content may be copied into prompts or attached to Issues/PRs.
- The runner saves one checkpoint commit and pushes on every successful editing phase. On quota errors or timeouts, the current phase is not marked passed and an explicit WIP checkpoint is pushed when file safety checks permit. To resume use the same Issue; do not reset/force push/reimplement a completed slice.
- New implementation starts on a dedicated `agent/orchestrate/issue-N` worktree/branch; an already-open PR's branch and existing worktree are reused.
- Only Issues labelled `status:ready` or attached to an existing open PR are eligible automatically; epics, blocked tasks and declared unclosed dependencies are excluded. The script does not make a product decision when the ticket-analysis phase says BLOCKED.
- At most 3 new child tickets if decomposition is necessary; at most 2 remediation cycles plus an independent closure review; one Astra escalation maximum. The script does not automatically mark Draft PR ready for review.
- The testing stage emits structured PASS/FAIL/NOT_RUN with commands and exit codes. A missing evidence list, failed test or unexecuted test halts the flow rather than being labelled green.
- CI billing/runner shortage, missing Docker privileges, missing Codex model entitlement, lack of independent tester or unmet operational gates are blockers, NOT passing test results.

## Safety boundaries and important limitations

The script does not provide a hard financial quota API, so elapsed time is bounded per Codex phase but token charges may vary. Be conservative on the first supervised run. Running it from an active coding worktree risks overlapping edits: use a separate session when the current feature is still being modified.

Test phases are performed by the model within the Codex workspace-write sandbox; if Docker or networking is denied, record NOT RUN rather than escalating to dangerous full-access mode. The reporter cannot certify integration tests or release readiness without evidence. It never merges automatically and does not resolve the unrelated #295 privilege-isolation finding in older GitHub-hosted workflows.

Before merging this tooling PR, run the unit/skill-validator suite locally and review the subprocess execution permissions on your installed Codex release. No unattended pilot is claimed in this PR.

## Claude Code native orchestration

The same `/orchestrate` command delegates phases to eight `.claude/agents/iwrite-*.md` roles (Haiku Medium, Sonnet Medium/High and, extremely rarely, Opus High). This coexists with the Python/Codex subprocess executor, but Claude must never invoke Codex as a fake model switch. An interactive parent delegates via Agent tool and must verify effective model/effort in `/tasks`. Applies `docs/agents/ci-billing-fallback.md`. Human merge gate unchanged.
