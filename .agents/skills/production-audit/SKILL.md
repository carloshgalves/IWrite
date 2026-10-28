---
name: production-audit
description: Evidence-based release readiness and risk assessment for the 10-author private beta, using actual deployment and recovery evidence.
---

# Production Audit for IWrite

Adapted from the original ECC `production-audit` procedure (source revision in `docs/agents/skills-attribution.md`). It evaluates **whether real writers can safely use the deployed app**, not whether a PR merely passes tests. It is distinct from `iwrite-review` (diff) and `browser-qa` (user journeys).

## Preconditions

Read `AGENTS.md`, `docs/beta-10-authors-release.md`, Issue #274 and its current children/blocks, `docs/wiki/Architecture.md`, relevant ADRs, CI status and the target release commit. The **current code and fresh operational evidence** override stale checkboxes or general ECC templates.

## Audit evidence matrix

For every item report `PASS / FAIL / NOT RUN / BLOCKED`, evidence pointer, owner and severity. Do not infer PASS from `README` claims or a local-only green suite.

1. **Exposure and identity:** HTTPS, session/CSRF/CORS policy, restricted beta admission enforced server-side, isolation between real accounts/workspaces/books, dev/demo modes disabled, secrets outside images/logs and DB not publicly exposed.
2. **Manuscript integrity:** autosave and revision conflicts, offline/network interruption handling, visible save failure, reliable reload/export of actual persisted state, no silent corruption or cross-user disclosure.
3. **Backup and recovery:** off-host backups, independently verified restoration into a fresh isolated database, RPO/RTO decisions and Flyway upgrade compatibility. A backup without an exercised restore is `NOT RUN`.
4. **Release and rollback:** immutable image/commit, deploy/rollback runbook, previous image retained, schema compatibility, smoke test on the target environment and explicit human go/no-go.
5. **Security and operations:** dependency/CVE exceptions checked for deployed versions, P0/P1 issues, production health/alerts, log redaction, incident contact, privacy/consent, deletion/export procedures, and beta support capacity.
6. **Product gate:** beta scope is ten *individual* writers first; no invented collaboration/billing/paid-AI requirement. Confirm accessibility/usability issues have recorded status, and `browser-qa` #276 has real post-deploy evidence.

## Verdict

Return a table of verified items and gaps mapped to existing Issues, then **NO GO**, **NEEDS EVIDENCE**, or **GO CANDIDATE**. Any credible manuscript loss, account boundary failure, unavailable restore or public exposure is a blocker; never average it away using an overall score. A `GO CANDIDATE` is **not permission to deploy**: only the authorized human makes release/admission decisions.

This is a read-only audit unless the user separately authorizes a particular environment check. Never change secrets, start production containers, mutate author content, trigger restoration, open paid services or publish a release through this skill. Synthetic data only for test evidence; Docker tests must use fresh test-owned infrastructure and scoped cleanup.

## CI billing contingency (mandatory)

Apply `docs/agents/ci-billing-fallback.md` and `AGENTS.md` when CI cannot allocate runners or required checks cannot execute. Keep `CI_NOT_RUN` separate from code failure, verify locally with real exit codes and isolated test-owned resources, and retain human merge/release gates.
