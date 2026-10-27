---
name: canary-watch
description: Read-only post-deploy smoke and regression checks on IWrite staging or production, with explicit baseline and monitored evidence.
---

# Canary Watch for IWrite

Adapted from original ECC `canary-watch`. Use **after an authorized deployment** to verify a *specific*, already deployed commit/URL. This is a post-deploy observation skill, not a background monitoring service, a deploy command, or a substitute for `production-audit` and `browser-qa`.

## Preconditions

- Read `AGENTS.md`, deployment/release documentation, `docs/beta-10-authors-release.md`, target commit and known release issues.
- Obtain the **authorized target environment**, expected origin, previous known-good baseline and observation window. If none is deployed, return `NOT RUN`, not `HEALTHY`.
- No real manuscript data, credentials or other user's sessions. Do not run mutating journeys in production, restart containers, upload browser traces or install global hooks.
- Check only publicly safe/read-only endpoints and static resources. Use synthetic test accounts on a specifically authorized staging environment if checking authenticated journeys.

## One-pass post-deploy verification

1. Resolve URL/commit once and state expected build. Check main page, Next.js same-origin proxy to backend, `/api/ping` or other *verified* configured health endpoint. Inspect actual response status and timeout; do **not** mistake an HTTP 200 from a static page for database health.
2. Verify application JS/CSS loads and the browser has no new significant console exceptions or failed requests, when browser tools are available. Use `browser-qa` for interactive save/auth/export journeys.
3. Compare measured latency, web vitals or error rates against a **recorded baseline**, not ECC example thresholds or invented numbers. Distinguish transient observations from repeated failures.
4. Check safe telemetry/alerts are functioning (evidence from configured Grafana/OTel/external monitoring only where available) without exporting manuscript text, raw user identity or access tokens.
5. Identify a rollback **trigger and owner**, pointing to the existing runbook. Do not execute rollback/merge, change production configuration or contact users without separate authorization.

## Evidence and outcome

Record `commit, URL/environment, observation time/window, check, actual result, baseline (if available), verdict, sanitized evidence link`. Verdict per check: `PASS / FAIL / NOT RUN / INCONCLUSIVE`; global: `STABLE OBSERVED / INVESTIGATE / NOT VERIFIED`. An unmeasured baseline is `UNKNOWN`, never `0`.

For repeat checks, require **explicitly scheduled automation** or a running, user-authorized tool; do not claim a continuous process, notifications or multi-hour monitoring from one chat invocation. If a failure is found, record a reproducible Issue with redacted evidence and route to `diagnosing-bugs` and `iwrite-review`.

This complements, but never changes, the human-controlled release gate.

## CI billing contingency (mandatory)

Apply `docs/agents/ci-billing-fallback.md` and `AGENTS.md` if CI cannot allocate a runner or checks are unavailable. Record `CI_NOT_RUN` versus a real test failure; use safe isolated local validation with real exit codes, preserve human merge/release gates and never fabricate green checks.
