---
name: orchestrate
description: Coordinate approved IWrite Issues through native Claude Code subagents and human-gated Draft PR delivery.
disable-model-invocation: true
---

# /orchestrate — Claude Code multi-model delivery

Manual invocation in Claude Code only. Read AGENTS.md, CONTEXT.md, relevant accepted ADRs and `docs/agents/ci-billing-fallback.md`. Reuse `to-tickets`, `implement`, `tdd`, `iwrite-review`, `regression-audit`, `handoff` and the repository human gate. This skill does **not** run a Python/Codex executor.

## Select one eligible Issue or existing Draft PR

- Respect an explicitly named Issue or PR; never replace it silently. Use live GitHub tracker and inspect full acceptance criteria, dependencies, review comments, worktree, branch, HEAD and outstanding findings.
- Prefer resuming an approved Draft PR over a new task. Reject epics, unresolved blockers, unrelated feature expansion, unsupported environments, live data, or work that needs a product decision. An open Issue or high priority alone is not approval to mutate it.
- When selection is unclear, present up to three candidates, then stop without mutations. For a large approved Issue, `to-tickets` may propose up to three narrow vertical tracer bullets and check for duplicates. New product choices and real operational scope require human consent.
- One writer per exclusive worktree. Reconstruct work from Git/PR state after quota exhaustion; do not reimplement an already persisted slice or force-push history.

## Model-aware delegation with Claude Code Agent tool

The interactive parent uses the native Agent tool to delegate named phases to `.claude/agents/iwrite-*.md`, whose `model`, `effort`, `maxTurns` and tool allowlists are explicit. Parent model does not change. Check effective model/effort under `/tasks` during a supervised first run. If an agent/model/tool is unavailable, overridden or quota-blocked, STOP, checkpoint, and report the actual limitation.

| Phase | Named agent | Model / effort |
|---|---|---|
| Issue/PR discovery, logs, status, handoff | `iwrite-route-status` | Haiku Medium |
| Ticket analysis and small known integrations | `iwrite-ticket-planner` | Sonnet Medium |
| Implementation and hard regressions | `iwrite-implementer` | Sonnet High |
| Unit/integration/E2E tests and docs | `iwrite-validator` | Sonnet Medium |
| Independent engineering/security review | `iwrite-review-standards` | Sonnet High |
| Independent Issue/spec fidelity review | `iwrite-review-spec` | Sonnet High |
| Verify closure of known findings on new HEAD | `iwrite-findings-closure` | Sonnet Medium |
| Exceptional normative architecture spanning >=4 areas | `iwrite-architecture-escalation` | Opus High, read-only |

Opus High requires a **concrete unresolved** cross-cutting architectural/ADR question, at least four independent affected areas and no acceptable existing decision; maximum one bounded read-only consultation. Never use it for ordinary logs, tests, implementation or review. Opus XHigh is NOT automatic and requires explicit human authorization.

## Phase contracts and convergence

1. Analyse the approved Issue and acceptance, plan narrow tests; do not invent missing business rules. Checkpoint Git-first, including current HEAD and tests.
2. `implement` uses focused RED/GREEN and preserves authorization, tenant/book roles, autosave idempotency, session/draftScope isolation and Flyway constraints. Commit/push and open/update a **Draft PR** as a human review surface. Never touch the developer's persistent containers/volumes.
3. Validator records real commands, exit codes, positive/negative controls and resource cleanup. If the runner cannot be allocated, classify `CI_NOT_RUN`, perform isolated local checks if possible and list evidence gaps. A passing old SHA is not proof for new HEAD.
4. Pin HEAD and have **two independent read-only reviewers** check engineering/security and spec fidelity. Persist evidence-backed findings by severity and affected code. Reviewer never fixes code or issues unearned merge approval.
5. On confirmed findings, implementer fixes a frozen batch using TDD, commits/pushes a new HEAD, validator reruns affected regressions, and read-only closure reviewer checks the original findings. Materially changed contracts get proportional independent re-review. Maximum two remediation cycles without new human direction. Never hide OPEN/UNVERIFIED findings.
6. Final handoff: Issue, PR, HEAD/base, exact tests and exit codes, findings/resolutions, `CI_NOT_RUN`, blockers, remaining gates, next safe human decision. Stop at Draft PR. **Never merge, mark ready, deploy, close Issue or admit beta users automatically.**

## Security and billing

`docs/agents/ci-billing-fallback.md` applies to **every** skill, wrapper and subagent; runner_id=0 with zero steps is NOT RUN, not proof of billing. No fabricated PASS, no paid runners without permission, no external private manuscript content, invitation tokens or secret values in PR/log. Use only isolated test-owned resources and scoped teardown. Quota interruptions require WIP checkpoint and a truthful handoff, not an unapproved model downgrade.

## First acceptance gate

Run `python3 -m unittest discover -s scripts/agents -p test_claude_orchestrate.py` and `node .agents/validate-skills.mjs`, plus `git diff --check`. These validate structure, **not** actual account model access. Before unsupervised use, complete one supervised low-risk Issue pilot and confirm effective models under `/tasks`; approval remains human.

## Codex CLI executor (separate PR B)

When invoked as `$orchestrate` in Codex, the actual process router is `scripts/agents/orchestrate.py`, never the Claude Agent tool. Run `python3 scripts/agents/orchestrate.py` for selection dry-run; `python3 scripts/agents/orchestrate.py --execute [--issue N]` starts bounded subprocesses under the repository's model-access limits. It does not change the interactive Codex parent model.

| Step | Model / effort |
|---|---|
| Tickets, tests/integrations, finding closure | GPT-6.1 Sol Medium |
| Implementation, regression repair, initial semantic/security review | GPT-6.1 Sol High |
| Handoff/reporting | GPT-6 Luna Medium |
| One exceptional >=4-area normative architecture consult | GPT-6 Astra High; XHigh opt-in only |

The runner refuses dirty/stale pre-existing PR worktrees; it resumes an existing Draft PR at validation/review instead of replaying implementation, and stages only individually inspected paths with normal Git hooks enabled. After each remediation it **reruns regression tests on the new HEAD** before an independent closure review. It never merges, deploys or changes branch protection. If available model entitlement, tools, quota or safe test isolation fail, stop with a persistent WIP and honest NOT_RUN.

Execute unit tests for `scripts/agents/test_orchestrate.py`, the universal skill validator and one supervised dry-run and synthetic pilot before autonomous use. Retarget this PR to `master` after PR A has merged; do not merge PR B against an unmerged feature base.

## Codex blocked-environment handling

The Codex executor has a bounded child-sandbox \`preflight\` and an independent
read-only \`diagnose\` phase. Before tests, check required socket and Docker
capabilities **inside the child sandbox**. \`listen EPERM\`, denied
\`/var/run/docker.sock\`, missing runner entitlement or inability to execute
required checks must be recorded as \`BLOCKED_ENVIRONMENT\`,
\`BLOCKED_QUOTA\` or \`NOT_RUN\`, never silently recast as a source-code defect
or PASS. The test outcome \`FAIL\` routes to independent diagnosis; only a
reproduced product finding permits TDD remediation, followed by new validation.

A blocked HEAD is checkpointed and will not auto-retry. The explicit
\`--retry-blocked\` flag repeats validation after the operator addresses the
environment; it **does not grant additional permissions**. Do not use
\`danger-full-access\`, unrestricted Codex, or a privileged Docker socket as a
silent fallback. Any host-side validation is a separate, authorized manual
operation with test-owned resources, real exit codes, scoped teardown and
human review of evidence; a historical report alone cannot become PASS.

Pending post-remediation validation is committed to state before running tests
so that interruptions resume at validation rather than redoing the fix.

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

## Independent review remediations (PR #298)

Per-attempt Codex output and test logs must be fresh; a zero-exit agent that
does not write a current structured artifact is blocked. Each PASS requires
actual command/exit/HEAD/scope/log records; the log must belong to the current
isolated test attempt and the HEAD must remain unchanged through validation.

Checkpoint a FAIL before diagnosing it. A diagnosis interruption resumes from
the saved failure without rerunning tests. Attempt budgets are consumed before
remediation dispatch, including killed/interrupted attempts. A committed WIP
must not be treated as fully fixed or sent through unrelated tests. No hidden
quota retries, automatic sandbox elevation, merge or deploy.

## Feature-PR identity and advisory capability probes

Never treat `ci/*`, workflow automation, documentation or maintenance PRs
merely mentioning an Issue as implementation of that Issue. An existing Draft
PR may be reused only when it is genuinely the code change; archive previous
mislinked state before starting a new implementation branch.

A denied Docker/socket probe is not permission to skip all tests. Run unit,
lint, build and other available independent checks before reporting what
could not run. A required browser/integration check still blocks the final
PASS when unavailable. No sandbox bypass, Docker escalation or false-green
evidence is permitted.

## Live runs and direct human product decisions

In an interactive WSL terminal, `--execute` shows real-time Codex progress
and prompts for a single human decision when tickets returns BLOCKED for a
product-policy question. Persist the question before asking; persist the
answer (scoped to the Issue) and pass it into downstream agent prompts.
Reassess the answer, do not invent product decisions. Three questions maximum.
Cancel/EOF/non-TTY means a safely resumable stop, **not** approval. No
permission escalation, merge or deploy is authorized by answering a question.
`IWRITE_ORCHESTRATOR_NO_LIVE=1` suppresses live display only.

## Extended work-phase budgets and WIP continuation

Integration-scale work has 60-minute `implement`/`remediate` phases and
30-minute `tests`/`review` phases. Timeouts are still finite and checkpoint
failures are not hidden. After a timeout, inspect whether the WIP commit
actually exists, then resume on the same Issue with `--issue N`. The agent
must preserve existing implementation changes and leave broad E2E for the
tests phase. Do not reimplement or bypass test gates.
