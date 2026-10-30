# IWrite Agent Guide

This file is the entry point for coding agents working in IWrite.

## Source of truth

The current branch code is the source of truth for implemented behavior. Current product documentation lives in `README.md` and `docs/wiki/`. Academic delivery documents are historical evidence only and must not be treated as current architecture, infrastructure, or roadmap requirements.

Before making a non-trivial change, read the relevant parts of:

1. `CONTEXT.md` for canonical domain vocabulary;
2. `docs/wiki/Architecture.md` for the current system shape;
3. `docs/wiki/Architectural-Decisions.md` for settled trade-offs;
4. `docs/wiki/Quality-and-Review.md` for testing and semantic review rules;
5. the originating GitHub Issue, including comments and dependencies.

Do not reopen an architectural decision merely because another design is fashionable. Revisit an ADR only when new evidence creates concrete friction or invalidates an assumption.

## Product and architecture invariants

- IWrite is a modular monolith. Do not introduce microservices without a separately approved architectural decision.
- The backend is authoritative for identity, active tenant/workspace context, authorization, word count, progress, and persistent mutations.
- The browser must never become authoritative for `userId`, `tenantId`, workspace membership, book role, or effective capability.
- Persona is descriptive. It never grants access.
- Workspace role and book role are different concepts.
- Book access is contextual and revocable.
- Cross-tenant and cross-book access must not leak resource existence when the current contract requires non-enumerability.
- Mutations that can be retried must preserve idempotency semantics where the domain requires them.
- Concurrency-sensitive flows must not silently overwrite newer state.
- Flyway is the only schema evolution mechanism. Never mutate production schema ad hoc.
- Critical database invariants belong in PostgreSQL constraints when practical, not only in application code.
- OpenTelemetry, Grafana/Tempo/Loki/Mimir, Umami, Spring AI, MCP, k6, auditing, and health checks are current product capabilities. Old academic accounts or hosts are not dependencies.
- MCP must remain a thin layer over existing domain services and authorization.
- AI providers are adapters. Product behavior must remain provider-neutral where the existing architecture requires it.

## Privacy and secrets

Never put manuscript text, full prompts/responses, passwords, cookies, raw invitation tokens, API keys, or secrets into logs, traces, analytics, audit records, Issues, PR descriptions, test snapshots, or research notes unless a narrowly scoped test fixture explicitly requires synthetic content.

When showing diagnostic output, redact credentials and private content.

## Working from Issues

GitHub Issues are the canonical tracker. Respect parent/child scope, dependencies, acceptance criteria, and explicit out-of-scope sections.

For large work, prefer vertical tracer-bullet tickets: each ticket should deliver a narrow end-to-end behavior through every layer it needs, instead of splitting work into disconnected `backend`, `frontend`, `database`, and `tests` tickets.

Do not silently expand an Issue. If implementation reveals additional work, keep the current change focused and record the follow-up separately.

See `docs/agents/issue-tracker.md`.

## Testing rule

Test at the highest stable seam that can actually prove the invariant.

Examples:

- UI/user journey: Playwright or frontend behavior test;
- HTTP contract/authorization: controller/integration test;
- domain rule: service/integration test through a stable interface;
- Flyway migration, FK, unique constraint, lock, query plan, or PostgreSQL-specific behavior: real PostgreSQL at the database seam.

Do not force a database invariant through HTTP merely to claim the test is more end-to-end. Conversely, do not test internal implementation details when a stable public seam proves the same behavior.

For defects, add a regression test at the seam that reproduces the real bug pattern whenever such a seam exists.

## Docker resources created for tests

Database-backed or Docker-backed tests must run against fresh, isolated infrastructure created specifically for that validation run. Do not point tests at an already-running developer database, an existing PostgreSQL container, an existing Compose stack, or any other pre-existing Docker container/volume/network.

- Provision a new database/container stack for the run before executing the test. A unique Testcontainers instance or an isolated Compose project created for that run is acceptable; reusing a long-lived local service is not.
- Any Docker container, volume, or network created specifically for a test, review, benchmark, migration validation, or other temporary verification is ephemeral and must be removed from the developer machine when that verification finishes.
- Register cleanup before creating the resource so the failure path is covered too; use `trap`/`finally`/test-framework teardown as appropriate.
- For Docker Compose test stacks, use an isolated project name and fresh test-owned storage, then finish with the matching `docker compose ... down -v --remove-orphans`.
- For direct `docker run`, prefer `--rm` for containers and explicitly remove every volume created for the test.
- Never use broad cleanup such as `docker system prune` or `docker volume prune` as a substitute for scoped teardown.
- Never delete a container, volume, database, or other resource that existed before the verification. Scope cleanup using the Compose project, labels, or exact resource IDs/names captured when the test creates them.
- Framework-managed resources such as CI service containers or Testcontainers are valid only when they are fresh for that run and their lifecycle manager removes them afterward; reusable Testcontainers are not allowed for test-only infrastructure.
- Before declaring database/Docker-backed validation complete, verify that no container or volume created by that validation remains.

Detailed examples and failure-safe patterns live in `docs/agents/docker-test-lifecycle.md`.

## Required validation before completion

Run the smallest relevant feedback loop throughout implementation, then the appropriate broader checks before declaring work complete.

Typical checks include:

```text
Backend:   ./mvnw -s .mvn/local-settings.xml test
Frontend:  cd web && npm test
Build:     cd web && npm run build
Lint:      cd web && npm run lint   (when relevant)
Diff:      git diff --check
```

Use PostgreSQL-backed migration/integration tests for schema work. Use E2E for critical identity, collaboration, cache/session, offline/concurrency, and other user-visible cross-layer flows when risk justifies it.

A green suite is necessary but not sufficient. Review semantic invariants using `docs/wiki/Quality-and-Review.md` and the `iwrite-review` skill.

## Git discipline

- Work on a feature/fix branch unless the user explicitly requests otherwise.
- Do not force-push, reset destructively, or rewrite shared history without explicit authorization.
- Do not merge merely because tests pass.
- A coding skill may prepare commits/PRs, but repository writes must still follow the active user instruction and repository policy.

## Local skills

Project-specific and adapted engineering skills live under `.agents/skills/`. This directory is the canonical source of skill behavior.

Claude Code discovers thin provider-native bridges under `.claude/skills/`. Those bridge files must only load the matching canonical `.agents/skills/<name>/SKILL.md`; do not duplicate the procedure there. If a bridge and its canonical skill ever disagree, `.agents/skills/` wins.

Recommended flows:

```text
unclear design -> grill-with-docs -> to-spec -> to-tickets -> implement -> iwrite-review
clear issue    -> to-tickets (if too large) -> implement -> iwrite-review
bug            -> diagnosing-bugs -> implement/fix -> iwrite-review
external fact  -> research -> decision/spec
uncertain UI   -> prototype -> spec/tickets
session handoff -> handoff
product/10-author beta scope -> product-lens -> to-spec (if approved)
market/customers/pricing -> market-research -> product-lens
cross-module risky change -> change-impact -> implement -> iwrite-review
frontend interaction/a11y -> frontend-a11y -> tests -> browser-qa
private beta go/no-go -> production-audit -> human release gate
post-deploy private-beta UX -> browser-qa -> human release gate
post-deploy smoke -> canary-watch -> production-audit (if major risk)
first-author outreach -> market-research -> marketing-campaign -> product-lens
```

These skills are guidance for engineering work. They do not replace the architecture, GitHub Issues, tests, ADRs, or human product decisions.


## Claude Code multi-model delivery

The explicit `/orchestrate` command uses `.agents/skills/orchestrate/SKILL.md` to delegate eligible approved Issues to native Claude Code subagents in `.claude/agents/iwrite-*.md`. It preserves TDD, independent review, issue/PR checkpoints, Draft PR handoff and human merge/deploy gates. Implementation never uses an autonomous Python executor in this branch. See `docs/agents/model-orchestration.md` and `docs/agents/ci-billing-fallback.md`.

## Mandatory CI/billing fallback for every skill

Every skill, wrapper, subagent and orchestration phase must apply `docs/agents/ci-billing-fallback.md` whenever CI is unavailable, including suspected billing/runner exhaustion. `runner_id=0` plus zero steps is **CI_NOT_RUN**, not a failed code test and not proof of a billing cause. Run proportionate local verification with exit codes in isolated resources, report gaps, and preserve human merge/release gates. This global rule applies even where a skill does not repeat its text.

## Codex executor — optional extension

The Codex-specific `$orchestrate` path uses `scripts/agents/orchestrate.py` to launch bounded, separate Luna/Sol/Astra sessions, with workspace guards and Draft PR handoff. It is independent of Claude Code's native Agent delegation. See `docs/agents/model-orchestration.md`; never merge or deploy automatically.


## Explicit CODEX_CLOUD_AUTOPILOT mode (Issue #309)

The standard interactive/no-merge human-gated instructions above remain the **default**. The owner separately authorized the **explicit opt-in** `CODEX_CLOUD_AUTOPILOT` for this repository's **published Codex Cloud environment only**, in scheduled or manual runs. The authoritative opt-in contract is `docs/codex-autopilot/POLICY.md`, routing skill `.agents/skills/codex-cloud-autopilot/SKILL.md` and runbook `docs/codex-autopilot/RUNBOOK.md`. This permits the coordinator to automatically cross **engineering** phases and merge **eligible, independently reviewed, zero-open-finding** PRs via merge commits into `master`, without asking for new approval between phases. The standalone Codex CLI executor and human-gated workflows are unchanged and should not be mistaken for this Cloud mode.

Never infer authorization to bypass GitHub branch protections, CI required checks, security or tenant invariants, existing Flyway migration serialization, approved specs, human decisions, production deploy/release, bills, secrets, customer/manuscript data or infrastructure purchasing. The gate `scripts/codex_autopilot_gate.py` is a defensive evidence checker; it does not discover facts itself or create scheduling. Use cloud checkpoints in GitHub; never rely on notebook worktrees or unpushed work. Quota percentage/reset and model/effort switches are conditional on actually available Codex platform capabilities, not assurances from an instruction.

## Codex Cloud personal environment (#309)

The repository-backed setup is `scripts/codex_cloud/install.sh`, `scripts/codex_cloud/verify.sh`, and `docs/codex-autopilot/CLOUD_START_SKILL.md`; setup checklist: `docs/codex-autopilot/CLOUD_ENVIRONMENT.md`. These files **do not prove a cloud environment was published or tests ran**. Use only the private personal Codex environment and fresh test-owned PostgreSQL containers, never pre-existing database/volumes or production credentials. Missing cloud capabilities mean NOT_RUN, not PASS.
