# IWrite Local Skills

Project-specific engineering skills live in `.agents/skills/` and are versioned with the repository. This directory is the canonical source of skill behavior.

## Installed skills

- `domain-modeling` — maintain precise IWrite domain vocabulary and durable decisions;
- `grill-with-docs` — resolve ambiguous product/design branches before implementation;
- `to-spec` — synthesize resolved discussion into a durable GitHub Issue spec;
- `to-tickets` — split large specs into dependency-aware vertical tracer bullets;
- `implement` — implement approved work with IWrite-specific guards and validation;
- `tdd` — red/green development at the seam that actually proves the invariant;
- `regression-audit` — verify that green tests really pin important guarantees by using targeted temporary negative controls;
- `iwrite-review` — three-axis review: spec, engineering quality, IWrite semantic invariants;
- `iwrite-migration` — Flyway/PostgreSQL changes validated against legacy states, integrity and operational risk;
- `diagnosing-bugs` — reproduce, minimize, hypothesize, instrument, fix, regress;
- `research` — primary-source research persisted in `docs/research/`;
- `handoff` — durable checkpoint for a fresh agent/context;
- `prototype` — disposable UX/behavior evidence before production implementation;
- `codebase-design` — module/seam design guidance adapted to Spring/Next conventions;
- `wayfinder` — decision mapping for large uncertain initiatives;
- `triage` — Issue/PR triage that preserves the repository's current label taxonomy.
- `product-lens` — evidence-based product scope, 10-author journey and go/no-go recommendations;
- `market-research` — dated competitor/customer evidence and testable pricing hypotheses;
- `change-impact` — pre-change blast-radius ledger and post-diff reconciliation;
- `browser-qa` — controlled browser evidence for private-beta UI, save/recovery and accessibility;
- `production-audit` — evidence-based private-beta launch readiness and recovery/security gates;
- `canary-watch` — read-only post-deploy smoke checks with explicit baselines;
- `frontend-a11y` — preventive React/TipTap keyboard, focus and semantic accessibility review;
- `marketing-campaign` — truthful consent-based outreach to the first writers.

## Claude Code discovery bridges

Claude Code discovers project skills under `.claude/skills/`, while the repository keeps provider-neutral procedures under `.agents/skills/`.

Each `.claude/skills/<name>/SKILL.md` is therefore a thin bridge: it tells Claude Code to read `AGENTS.md` and then load the matching canonical `.agents/skills/<name>/SKILL.md` in full. The bridge must not copy or independently evolve the procedure. Claude-only invocation metadata (`disable-model-invocation: true`) is mirrored where the canonical skill requires manual initiation.

When adding or renaming a canonical skill, add or rename the matching Claude bridge in the same change. If a bridge and the canonical skill ever conflict, `.agents/skills/` is authoritative.

## Not vendored intentionally

The repository does not copy entire upstream skill catalogs. The eight selected ECC workflows now cover concrete beta and startup needs, while broad provider-specific installations, autonomous production hooks, unrelated frameworks, paid billing operations, and speculative agent orchestration remain excluded until a justified, separately reviewed requirement exists.

## Workflow entry point

Agents should start with `/AGENTS.md` and use `docs/agents/README.md` for the default flows.

Attribution for adapted upstream ideas is recorded in `docs/agents/skills-attribution.md`. The selective ECC rationale, screened alternatives and validation scenarios are in `docs/agents/ecc-selective-adoption.md`. No global ECC plugin, hooks or MCP configuration is installed.
