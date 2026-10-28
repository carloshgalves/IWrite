---
name: change-impact
description: Map the verified code, data, authorization, API, tests and release blast radius of risky IWrite changes before implementation, then reconcile it with the PR diff.
---

# Change Impact for IWrite

Adapted from ECC's `change-impact`; see `docs/agents/skills-attribution.md`. This is a **read-only analysis by default**, not a replacement for `codebase-design`, `iwrite-migration` or `iwrite-review`.

## When

Use for authentication, Book Roles/Capabilities, cross-tenant access, cache/session changes, manuscript save/history, Flyway migrations, API shape changes, infra and release operations, and any cross-module change with unclear dependencies. Skip for small obvious changes when the existing Issue and test seam already cover the risk.

## Before editing

1. Read `AGENTS.md`, `CONTEXT.md`, originating Issue/PR, relevant ADRs, architecture and `docs/wiki/Quality-and-Review.md`.
2. Trace **real** routes/callers/consumers and data flows from code, search, imports, SQL and tests; do not guess by directory name.
3. Capture a concise impact table:
   - **Entry point and consumers:** UI, API, domain service, background/MCP and external integration if genuinely present.
   - **Identity/authority:** server-derived user/workspace, Book Role/Capability, revocation, non-enumerability.
   - **State/data:** PostgreSQL/Flyway, historical rows, locks, constraints, idempotency, autosave revision, session/cache.
   - **Contracts:** request/response, error states, export/version compatibility.
   - **Proof:** highest stable test seam and which regression would expose the failure.
   - **Operations:** rollout ordering, backup/restore, rollback limitations, relevant deploy gates.
4. Mark every uninspected caller or unexecuted test `UNVERIFIED`. Do not claim all consumers were traced unless evidence supports it.
5. If a new product/domain decision is required, stop and route to `grill-with-docs` or `to-spec`; do not infer authority from a generic ECC template.

## After implementation

Compare declared blast radius to **the actual PR diff**, tests and docs. Report: `COVERED`, `MISSING`, `EXTRA SCOPE`, or `UNVERIFIED` for each material risk. Missing rollback/recovery for an irreversible schema/deployment step is a blocker, not a minor note. Route specific migrations to `iwrite-migration`, review findings to `iwrite-review`, and weak green-test claims to `regression-audit`.

## Output

Provide an evidence-linked impact ledger inside the originating Issue/PR or current answer. No separate speculative `docs/impacts/` tree, no infrastructure mutation, no broad refactor and no merge/deploy from this skill. All tests requiring Docker must use **fresh isolated** infrastructure with scoped cleanup under `docs/agents/docker-test-lifecycle.md`.

Do not disclose private manuscript data, personal author information or secrets during analysis.

## CI billing contingency (mandatory)

Apply `docs/agents/ci-billing-fallback.md` and `AGENTS.md` if CI cannot allocate a runner or checks are unavailable. Record `CI_NOT_RUN` versus a real test failure; use safe isolated local validation with real exit codes, preserve human merge/release gates and never fabricate green checks.
