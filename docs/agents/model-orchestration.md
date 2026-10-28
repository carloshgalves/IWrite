# Claude Code orchestration — IWrite

Use `/orchestrate [#issue]` **after** integration. The command is a native Claude Code skill, not a Python launcher; it delegates each phase through eight named project subagents in `.claude/agents/iwrite-*.md`. Read `.agents/skills/orchestrate/SKILL.md` for the binding workflow and `docs/agents/ci-billing-fallback.md` for the CI policy applying to all 25 skills.

| Work | Model / effort |
|---|---|
| Status, bounded logs, Issue/PR reconnaissance, handoff | Haiku Medium |
| Ticket decomposition, tests/docs, closure of known findings | Sonnet Medium |
| Feature coding, difficult regressions, independent semantic/security/spec review | Sonnet High |
| One exceptional unresolved >=4-area normative ADR consultation | Opus High, read-only |

Agent frontmatter requests the model and effort, but user/account settings and quotas may override/deny access. The parent model stays unchanged. Verify the effective route with `/tasks` on first supervised run; do not silently substitute another model or claim quota evasion. XHigh only with explicit human consent.

The workflow selects an already approved Issue or resumes an authorized Draft PR, performs focused TDD and test evidence, publishes Git-first checkpoints, requests two read-only reviews, remediates confirmed findings with regression checks, and ends with a Draft PR **without merge, deploy, public beta changes or closing the Issue**. No autonomous Python executor is installed by this branch.

If Actions fails before runner allocation, report `CI_NOT_RUN` rather than faulty application code or proof of billing. Run proportionate tests on isolated resources with real exit codes, and record unresolved safety/release gates. Never claim unrun E2E PASS.

Run structural tests locally before merging:

```bash
python3 -m unittest discover -s scripts/agents -p test_claude_orchestrate.py
node .agents/validate-skills.mjs
git diff --check
```

A first runtime pilot must be supervised on noncritical approved work; these structural tests do not verify the provider/Claude entitlement.

## Codex CLI extension — PR B

The Codex-specific `$orchestrate` path is implemented by `scripts/agents/orchestrate.py`. It runs separate `codex exec` sessions per bounded phase: Luna Medium for status/handoff, Sol Medium for tickets/tests/known-finding closure, Sol High for coding/reviews/remediation, and Astra High only for an exceptional normative cross-module ADR (xhigh explicit opt-in). It **does not** switch the interactive Codex parent itself and does not circumvent usage quotas.

```bash
python3 -m unittest discover -s scripts/agents -p test_orchestrate.py
python3 scripts/agents/orchestrate.py                        # dry-run
python3 scripts/agents/orchestrate.py --execute --issue 278 # supervised, only if Issue eligible
```

Safety rules: existing Draft PR resumes from validation, not implementation; dirty/stale worktrees stop instead of being overwritten; exact changed files are verified (including nested untracked files) before staging and ordinary Git hooks run; after a remediation commit, regression tests must pass again against the amended HEAD prior to finding closure. No merge, deployment or release authorization. All CI evidence uses `docs/agents/ci-billing-fallback.md`.

## Codex sandbox validation preflight and blocked-state recovery

Before an expensive validation, the Codex executor launches a short **child-sandbox
preflight** (Luna Medium, bounded to 120 s) to check the capabilities required
by the Issue: a loopback TCP bind and read-only Docker daemon access. **Success
in the interactive WSL terminal does not establish that a subprocess running
with the Codex workspace-write sandbox has either capability.** No Docker
containers are created by the preflight.

Validation results distinguish \`PASS\`, confirmed \`FAIL\`, \`NOT_RUN\`,
\`BLOCKED_ENVIRONMENT\` and \`BLOCKED_QUOTA\`. A genuinely failing test first
goes to an independent read-only \`diagnose\` phase (Sol High); only concrete
reproduced findings enter bounded TDD remediation. Missing test evidence,
socket \`EPERM\` or Docker permission denial never becomes a green test.
Each blocked validation saves its phase, original HEAD, status, and evidence in
\`target/model-orchestration/issue-N/state.json\`. Rerunning the same HEAD
without an explicit retry refuses duplicate agent/tool spending.

After resolving the required environment capability, the operator may issue:

\`\`\`bash
cd ~/dev/IWrite
python3 scripts/agents/orchestrate.py --issue 278           # no mutations
python3 scripts/agents/orchestrate.py --execute --issue 278 --retry-blocked
\`\`\`

**The retry flag does not loosen sandbox permissions.** If the sandbox is still
restricted, it will remain blocked; never try to bypass it automatically. The
safe alternative is an operator-authorized independent validation from a
regular WSL terminal, using a **new test-owned** PostgreSQL/container
environment, exact commands and exit codes, scoped cleanup and an evidence
record tied to the final SHA. A past PASS documented at a different revision,
or a historical report without checkable logs, is not automatically accepted
as current PASS. A human reviews those external results and determines the
next release/PR gate; this CLI does not import an attestation as automatic
approval.

When a remediation was committed but the validation was interrupted, the
state file retains \`awaiting_post_remediation_validation\` with the HEAD and
original findings, so resumption starts with tests and closure review rather
than reimplementing the same fix. Model entitlement and quota limits remain
in force; no automatic sandbox escalation, paid infrastructure, merge or deploy.

## Adversarial review closure

- A passing test checkpoint is valid only for its recorded **exact HEAD**.
  When the Draft PR changes commit, rerun validation rather than skip it.
- An agent timeout, nonzero exit, quota error or invalid output schema
  records `BLOCKED_EXECUTION` before stopping. Inspect the phase log to
  distinguish quota from infrastructure; do not infer product failure.
- `--retry-blocked` authorizes a new attempt but preserves the previous
  blocked evidence until another outcome supersedes it.
- The test agent must leave the tracked/untracked source tree clean. If it
  changes code during validation, record `BLOCKED_MUTATION`: a prior PASS
  cannot validate a commit subsequently constructed from those changes.
- These protections do not establish real-world Docker access, external model
  entitlement, CI availability or beta release readiness.

## Finding closure: attempt identity, diagnoses, and bounded WIP

The independent PR #298 review identified five findings (two HIGH, three MEDIUM)
against `40abdb0`. The following changes require fresh validation on the new
HEAD and another independent review:

- Every `codex_run` invocation writes into a **new directory**, and a
  successful process with no fresh result is rejected. Prior output remains
  available for audit, not as the answer for a new attempt.
- A PASS must include structured `executions` with command, exit code,
  exact HEAD, scope and an actual nonempty log written beneath a **new
  per-attempt test evidence directory inside the worktree**. Old logs, prose
  claims and changed HEADs cannot authorize PASS. This is an integrity gate,
  not a cryptographic assertion that an agent could never fabricate evidence.
- Test FAIL is checkpointed as `awaiting_diagnosis` **before** the independent
  diagnosis. If diagnosis stops, retry continues with diagnosis rather than
  paying for the same failed tests again.
- A clean, manually advanced Draft PR invalidates evidence from the old HEAD
  and retargets pending post-remediation validation without replaying the
  implementation or discarding previous findings.
- Each remediation **attempt** consumes its budget before dispatch. Interrupted
  WIP is checkpointed and can be resumed only by an explicit retry, without
  testing incomplete source; no more than `MAX_REVIEW_CYCLES` attempts are
  automatically allowed.

A successful local unit-test suite and a current independent review remain
required. This mechanism does not grant Docker permissions or accept absent
integration checks as successful. No merge/deploy authority changes.

## Preventing nonessential sandbox blocks and false PR matches

A CI/workflow-only PR is not an implementation checkpoint. `linked_pr()`
ignores CI/docs/chore/build/test/dependency branches and requires an explicit
closing reference or a recognized implementation branch naming the Issue.
For example, `ci/236-freellmapi-cloud-bounded-sessions-20261022` (PR #288)
does **not** implement the editor-navigation Issue #236.

If an earlier run saved `completed=["tickets","implement"]` using that
misidentified branch, the orchestrator archives its state at
`state-unrelated-pr.json` before starting a fresh, non-CI worktree. It never
silently resets a checkpoint for a legitimate feature PR.

Preflight is now **advisory**, not an unconditional stop: when an optional or
environment-limited capability such as Docker or loopback is unavailable, the
orchestrator records the limitation and instructs the test agent to execute
independent unit, lint, typecheck and build validations first. Mandatory
integration/browser checks that cannot run must still produce
`NOT_RUN`/`BLOCKED_ENVIRONMENT` and block the final approval.
No privileged sandbox escalation or Docker-volume access is authorized.
A failed test phase still checkpoints and requires explicit retry on the same
HEAD. The goal is productive partial validation, **not** bypassing acceptance.

## Interactive human decisions and live agent trace

When executed directly in an **interactive Ubuntu/WSL terminal**,
`python3 scripts/agents/orchestrate.py --execute` now streams live Codex
JSONL events (commands started/finished, file changes, agent messages and
phase completion) while saving full raw logs in unique per-attempt directories
under `target/model-orchestration/issue-N/`. Only visible status summaries
are displayed, not hidden reasoning. Use
`IWRITE_ORCHESTRATOR_NO_LIVE=1` to retain the previous file-only logging.

A tickets-phase `BLOCKED` with an unresolved product policy now returns a
**single explicit question**. The runner persists it as
`pending_human_decision` before displaying it, and asks the human in the
original terminal for a written decision. Answers are persisted in
`human_decisions`, scoped to the Issue, and included verbatim as binding
context for subsequent ticketing and implementation. The agent must reassess
the answer instead of inventing details. A maximum of three human answers
prevents an unbounded question loop.

On `cancelar`, Ctrl+C, EOF, or noninteractive CI: the runner stops without
assuming approval, retaining the pending question for the next interactive
invocation. Neither product decisions nor displayed live events authorize
sandbox bypass, free access to user Docker resources, merge, deploy or
conversion of `NOT_RUN` into PASS.

For Issue #111, seven-day *draft retention* is not equivalent to seven-day
*offline authorization*. The owner must explicitly decide the offline
capability/expiry/revocation policy; the CLI will ask rather than derive
authorization policy from retention time. Answers should ultimately be
documented in the Issue/ADR through the normal human review gate.

## Timeouts for integration-scale slices

The #111 offline-reader slice exhausted the former **840-second (14-minute)**
`implement` budget after executing useful frontend and backend regressions and
beginning isolated Playwright validation. The default budgets now allow 60
minutes for `implement` and `remediate`, 30 minutes for `tests` and
`review`, and 15 minutes for ticketing, diagnosis and closure. Sandbox
permissions, isolated Docker resources and exact-HEAD evidence requirements
are unchanged.

Implementation agents should finish a coherent slice and focused TDD, leaving
expensive broad tests/browser E2E for `tests`. If a phase times out, the
existing implementation exception path attempts a committed/pushed WIP
checkpoint; on retry the new agent must inspect the existing HEAD, commits,
files and evidence and **continue**, not rewrite the implementation. Inspect
the Git worktree and checkpoint after a timeout before considering it saved.
Run `--issue 111` to pin the interrupted task rather than allow issue
selection to switch to a different task.
