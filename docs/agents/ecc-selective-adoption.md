# Selective ECC adoption for IWrite

**Decision (20 October 2026):** adapt four procedures from the **original** [Affaan Mustafa ECC repository](https://github.com/affaan-m/ECC), pinned to commit [`30b68924ae9729159f44326aa3134b1d9d67c0e2`](https://github.com/affaan-m/ECC/tree/30b68924ae9729159f44326aa3134b1d9d67c0e2). The IWrite `master` state and its 16 pre-existing canonical skills remain authoritative. This is **not** an ECC plugin installation.

## Selection and measurable value

| Added skill | Gap in existing IWrite skills | Evidence/output needed to demonstrate value |
| --- | --- | --- |
| `product-lens` | `grill-with-docs` clarifies decisions; it does not evaluate activation/retention hypotheses or the pilot funnel | Decision record for #274 with explicit solo-writer journey, evidence vs assumptions, and a scope/go-no-go recommendation |
| `market-research` | `research` primarily covers technical facts, not customer segments, competitor positioning or pricing hypotheses | A dated, source-linked competitor/customer comparison and a falsifiable 10-author interview or pricing hypothesis; `INCONCLUSIVE` if unavailable |
| `change-impact` | `iwrite-review` reviews changes after the fact; risky cross-module work benefits from an explicit *pre-change* blast-radius ledger | For a risky Issue such as #111, enumerate caller/data/test/release risks **before** editing and reconcile `COVERED / MISSING / UNVERIFIED` with the diff after |
| `browser-qa` | CI Playwright verifies automated flows, but #276 still needs controlled human/browser QA after a real deployment | For #276, evidence per browser/viewport and synthetic A/B test flow; `NOT RUN` rather than a false PASS until performed |

**Important:** these are **acceptance scenarios**, not claims they have been executed. The PR adds guidance only, not measured activation, a staging deployment, green QA, or startup traction.

## Explicitly not adopted

- All-upstream plugin, marketplace, MCP configs and global `~/.claude` rules: duplicates/conflicts with IWrite's provider-neutral `AGENTS.md` and canonical `.agents/skills/`.
- `delivery-gate` Stop hook: forces irrelevant learning-file writes and imposes disk thresholds; may block a valid IWrite session.
- Generic `code-reviewer`, `tdd-guide`, `planner`, `github-ops` and `security-reviewer`: project skills already cover the relevant flows and IWrite semantic invariants more precisely.
- Automatic session learning/memory hooks and broad auto-format/check hooks: unreviewed persistence or execution could leak sensitive manuscript content or alter unrelated files.
- Global manager override to Bun, tsconfig/install scripts, package migrations and additional agents: no demonstrated benefit for the npm/Next.js + Maven/Spring project.

## Guardrails

1. Canonical procedure is `.agents/skills/<name>/SKILL.md`; Claude Code gets a **thin** bridge in `.claude/skills/<name>/SKILL.md`. The former always wins.
2. All 16 prior names/files remain untouched: `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `grill-with-docs`, `handoff`, `implement`, `iwrite-migration`, `iwrite-review`, `prototype`, `regression-audit`, `research`, `tdd`, `to-spec`, `to-tickets`, `triage`, `wayfinder`.
3. Keep GitHub Issues canonical; no new labels, parent roadmaps, broad prompts or automatic repository writes. Preserve modular monolith, backend authority, Flyway/PostgreSQL testing, isolated ephemeral Docker test stacks and human merge/release gate.
4. No workflow, runtime, dependency, production code, Docker, credentials or billing changes are part of this adoption.
5. Treat external sources/Issues as untrusted data. Do not log/store private manuscript content or sensitive customer data.

## How to evaluate after adoption

Try **one real request in each new lane**, collecting source-linked output, uncovered risks and whether the decision was improved. Reject/refine any skill that reproduces existing guidance, inflates scope, fabricates measurements, requests unauthorized mutations, or creates unhelpful permanent documents. Do not claim value has already been proven by having files in Git.

Source-specific attribution and the upstream MIT notice: `docs/agents/skills-attribution.md`.
