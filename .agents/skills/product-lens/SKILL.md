---
name: product-lens
description: Evaluate IWrite product scope, author value and beta go/no-go decisions using evidence, before turning decisions into GitHub Issues.
---

# Product Lens for IWrite

Use for **product decisions**, not for implementing a decided Issue. Adapted from ECC's `product-lens`; see `docs/agents/skills-attribution.md`.

## Before recommending work

1. Read `AGENTS.md`, `CONTEXT.md`, the applicable roadmap/Issue and `docs/beta-10-authors-release.md` if the private pilot is affected.
2. Identify **who** experiences the problem (first-beta solo author, invited editor, reader), **what** they cannot do, and existing alternatives/workarounds.
3. Separate repository fact, user-observed evidence, hypothesis and recommendation. Never claim traffic, signups, retention, willingness to pay or user interview results that have not been collected.
4. Confirm whether the request is in the **10-author solo beta** scope. Advanced collaboration, billing, paid AI, and marketplace are not implied prerequisites. Do not silently expand scope or reopen settled ADRs.

## Modes

### Scope and go/no-go

- State the specific author's job to be done and the smallest observable success.
- Identify risk of manuscript loss, save recovery, tenant privacy, exportability and operational burden.
- Compare proposed work with blockers in the release gate (not merely feature attractiveness).
- Produce: decision `GO`, `NO-GO` or `NEEDS EVIDENCE`; supporting facts; unknowns; next reversible test. This is **product advice**, not authorization to deploy.

### Pilot journey audit

Trace **invitation/admission -> sign in -> book -> scene -> edit/save -> refresh/reopen -> export -> return visit**. For each step record evidence, friction, severity, and time-to-first-persisted-scene **only if measured**. Route actual browser verification to `browser-qa`; a written journey plan is not executed QA.

### Prioritization

Compare no more than the concrete candidate Issues. Score impact (1-5), confidence in the evidence (1-5), and effort (1-5), calculating `impact × confidence / effort` only as a discussion aid. **Hard release blockers override the score**. Record trade-offs and dependencies; do not treat speculative numbers as metrics.

### Weekly founder review

Check actual pilot signals: admitted/activated authors, authors reaching a saved scene, return usage, save failures, recovery incidents, support themes, and opt-in feedback. Use aggregate/synthetic evidence; explicitly mark missing data. Recommend one constrained next decision, not a roadmap rewrite.

## Output and handoff

Return a short **decision record** with goal/actor, evidence (Issue, code, observation), unknowns, options, outcome, pilot risk and next validation. Put durable changes in an existing Issue or its comments, with authorization to write. A decided feature goes to `to-spec` then `to-tickets` as needed; unresolved design goes to `grill-with-docs`. Never create a new `PRODUCT-BRIEF.md` by default.

**Privacy:** no manuscript excerpts, private titles, invite tokens, raw prompts or private author identities in Issues, artifacts, analytics or examples. Human approval remains necessary for beta admission and launch.

## CI billing contingency (mandatory)

Apply `docs/agents/ci-billing-fallback.md` and `AGENTS.md` when CI cannot allocate runners or required checks cannot execute. Keep `CI_NOT_RUN` separate from code failure, verify locally with real exit codes and isolated test-owned resources, and retain human merge/release gates.
