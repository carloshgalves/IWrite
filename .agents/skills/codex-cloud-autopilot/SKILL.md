---
name: codex-cloud-autopilot
description: Autonomous beta-prioritized GitHub Issue/PR orchestration for IWrite pessoal; resume, implement, independent review, remediate, conditional merge, close issues and report. Explicit opt-in.
---

# Codex Cloud Autopilot

Schedule policy: **daily 06:30 America/Fortaleza**, single pilot **30/10/2026 18:55**, manual at any time; all modes share the exact workflow and writer lock. Read `docs/codex-autopilot/SCHEDULING.md`. Consult actual Codex `/status` in interactive TUI if available; when quota <=10% and a supported cloud scheduler is confirmed, dedupe and schedule one restart at the last blocking reset+10min. Otherwise checkpoint and fallback to next 06:30/manual, no false claim of a scheduled Codex task.

Requires explicit `CODEX_CLOUD_AUTOPILOT`, repository `carloshgalves/IWrite`, writable GitHub and published **Codex Cloud** environment. Read `AGENTS.md`, `CONTEXT.md`, current `docs/codex-autopilot/POLICY.md` and `docs/codex-autopilot/RUNBOOK.md`, `docs/codex-autopilot/WORK_SELECTION.md`, plus project `docs/wiki/Quality-and-Review.md` and issue/spec/ADR.

**Mandatory CI/billing fallback:** Read and obey `docs/agents/ci-billing-fallback.md` for every selected Issue, PR and validation phase. Distinguish `CI_NOT_RUN`/`VALIDATION_BLOCKED` from a passing check; preserve actual run evidence and keep required unavailable gates pending. The general autopilot conditional-merge path does **not** override the policy's human gate when CI or another required check is unavailable; never auto-merge, deploy, lower branch protection or incur paid runner/API charges as a fallback.

**Work continuously across engineering phases within this user's authorization, not across new business decisions.** Always resume actual PR/branch/checkpoint before a new issue. Choose only codeable beta priorities, skip infrastructure/cost/domain/deploy/human-action issues. Review must run in a fresh independent Codex context; iterate findings to ZERO OPEN, re-review final HEAD and merge using merge commit only when full gate passes. Admin-close eligible child issues, log out-of-scope improvements as issues, produce documentary PR with progress and estimates.

**Mandatory selection and cost audit (#318):** read `docs/codex-autopilot/MODEL_ROUTING_AND_BUDGETS.md` and `WORK_SELECTION.md`. Each candidate needs one of `BETA_REQUIRED`, `BETA_SECURITY_BLOCKER`, `BETA_ENABLER`, `POST_BETA`, with separate urgency-for-beta and technical-risk scores. An unproven HIGH in post-beta collaboration is NOT a beta launch blocker. Use `scripts/codex_autopilot_selection.py` as an offline schema/ranking aid after factual GitHub discovery; never pretend it independently verified a vulnerability. Record requested and *observed effective* model/effort per agent, and observed usage/remaining quota when available, or explicit UNKNOWN. Before starting a new agent, run `scripts/codex_autopilot_telemetry.py --evidence-json <current-receipts> --can-dispatch-phase <PHASE>`; if denied, checkpoint and stop launching that phase. Validate with `scripts/codex_autopilot_telemetry.py`. Avoid >1 full test-suite run per suite+HEAD; one diagnosed transient retry maximum. Budget limits soft per phase, never initiate paid API. Any model switch needs actual agent creation controls/receipt, not only text in a prompt.

Start by confirming repo, base `master`, GitHub access, service/test capabilities in the *cloud* sandbox and whether an existing PR/issue has active writer. At any blocker not related to quota, record and work next independent eligible item. If quota exhausted, checkpoint if possible, stop; wake after reset+10m only via verified in-account schedule otherwise fixed 06h30.

Subagents/CLI sessions: use the cheapest **available** model for status/docs, a stronger current code model for medium/high programming, isolated high reasoning for review/security, and special high/xhigh only for an evidenced hard architecture problem. A model name in this skill is not evidence of routing. Never incur API charges using API keys by surprise.

Before any technical merge, verify the factual gate via `scripts/codex_autopilot_gate.py` and invoke the GitHub mutation with `expected_head_sha` equal to the tested and independently reviewed SHA, `merge_method=merge`, or no merge. Follow `scripts/codex_autopilot_merge.py` and POLICY.md. A SHA check without the mutation precondition is forbidden. Never bypass required checks/protections or treat CI_NOT_RUN as PASS.

When no eligible tasks remain, report `IDLE`, and leave no generated fake issue. Never claim a release or production deployment was approved by code merge.
