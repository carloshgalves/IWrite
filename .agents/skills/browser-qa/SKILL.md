---
name: browser-qa
description: Run evidence-backed browser QA for IWrite's private writing beta, distinguishing observed UI behavior from plans, automated tests and human release approval.
---

# Browser QA for the IWrite Private Beta

Adapted from ECC's `browser-qa`; see `docs/agents/skills-attribution.md`. Complements, **never replaces**, Playwright CI/E2E and the human release gate at `docs/beta-10-authors-release.md`.

## Preconditions and safety

- Read `AGENTS.md`, the relevant Issue/PR, `docs/beta-10-authors-release.md`, and the browser E2E scenarios under `web/e2e/`.
- Use a **local isolated test environment or authorized staging**, synthetic manuscripts and separate test identities A/B. Do not run mutating journeys against production or real authors' manuscripts.
- Never start/publish the development Compose stack as a public deployment; never reuse an existing developer database for Docker-backed tests. Follow `docs/agents/docker-test-lifecycle.md`.
- Do not save screenshots, HARs, traces, console logs or Issues containing private text, session cookies, raw identifiers, credentials or tokens.
- Browser access and test environment **must actually exist**. A plan or prior CI run is not proof of current deployed behavior.

## Target journey — 10 individual writers

1. **Entry/admission:** user A has approved account access; user B is isolated; failure/expired session behavior is clear. Follow current closed-beta account limits; do not assume collaboration is required.
2. **Write:** create a book/scene, use the editor and long-scene scroll, toolbar, focus mode, outline selection and keyboard controls.
3. **Persist/recover:** save -> reload -> reopen; simulate network interruption where safe; inspect pending/conflict/error indications and whether a stale write silently overwrites newer text. Verify real persistence, not only optimistic UI.
4. **Export:** export supported TXT/Markdown/DOCX, verify the result against **synthetic** content; do not claim PDF/EPUB exists.
5. **Responsive and accessible:** inspect small/mobile, tablet and desktop viewports (e.g. 375, 768, 1440px); keyboard focus, labels and layout overflow. Automated accessibility scanners may assist, but do not prove full accessibility.
6. **Boundary cases:** invalid login, server-side denial, network failure, user B opening A's known book URL, cross-tab/logout and a long-scene save. Check errors without exposing resource existence if contract requires non-enumerability.

## Evidence and verdict

Record per scenario: environment URL **without tokens**, revision/commit, browser/viewport, test identity alias, steps, **observed** result, expected result, evidence location (redacted) and Issue number for failures. Do not invent timings, Core Web Vitals, console counts, screenshot comparisons or network measurements.

Use verdicts: `PASS` (executed and observed), `FAIL` (reproduced), `BLOCKED` (prerequisite absent), `NOT RUN` (no execution), or `INCONCLUSIVE` (evidence insufficient). Summarize release recommendation as `GO CANDIDATE` or `NO GO`; **only an authorized human can approve the pilot release**. Cite CI results only as prior automated evidence, never as substitute for post-deploy manual/browser verification.

When a defect is found, use `diagnosing-bugs` -> `tdd` -> `iwrite-review`; new automated coverage should use the highest stable seam already adopted by the repo.

## CI billing contingency (mandatory)

Apply `docs/agents/ci-billing-fallback.md` and `AGENTS.md` if CI cannot allocate a runner or checks are unavailable. Record `CI_NOT_RUN` versus a real test failure; use safe isolated local validation with real exit codes, preserve human merge/release gates and never fabricate green checks.
