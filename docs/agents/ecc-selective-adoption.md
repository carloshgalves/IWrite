# Selective ECC adoption for IWrite

**Decision (20 October 2026):** adapt eight procedures from the **original** [Affaan Mustafa ECC repository](https://github.com/affaan-m/ECC), pinned to commit [`30b68924ae9729159f44326aa3134b1d9d67c0e2`](https://github.com/affaan-m/ECC/tree/30b68924ae9729159f44326aa3134b1d9d67c0e2). The IWrite `master` state and its 16 pre-existing canonical skills remain authoritative. This is **not** an ECC plugin installation.

## Selection and measurable value

| Added skill | Gap in existing IWrite skills | Evidence/output needed to demonstrate value |
| --- | --- | --- |
| `product-lens` | `grill-with-docs` clarifies decisions; it does not evaluate activation/retention hypotheses or the pilot funnel | Decision record for #274 with explicit solo-writer journey, evidence vs assumptions, and a scope/go-no-go recommendation |
| `market-research` | `research` primarily covers technical facts, not customer segments, competitor positioning or pricing hypotheses | A dated, source-linked competitor/customer comparison and a falsifiable 10-author interview or pricing hypothesis; `INCONCLUSIVE` if unavailable |
| `change-impact` | `iwrite-review` reviews changes after the fact; risky cross-module work benefits from an explicit *pre-change* blast-radius ledger | For a risky Issue such as #111, enumerate caller/data/test/release risks **before** editing and reconcile `COVERED / MISSING / UNVERIFIED` with the diff after |
| `browser-qa` | CI Playwright verifies automated flows, but #276 still needs controlled human/browser QA after a real deployment | For #276, evidence per browser/viewport and synthetic A/B test flow; `NOT RUN` rather than a false PASS until performed |
| `production-audit` | A release gate document exists, but a repeatable evidence-based audit procedure for every actual deployment is absent | Produce a finding for each #274 blocker, with observed proof and human-authorized release verdict |
| `canary-watch` | A health endpoint and OTel exist, but post-deploy regression comparison and evidence reporting were not captured by a skill | Observe staging/production after an authorized deploy, with real URL, commit, results and baseline or explicit UNKNOWN |
| `frontend-a11y` | browser-qa finds symptoms after deployment but does not guide accessible TipTap/React implementation and focused tests | Detect and prevent keyboard/focus/ARIA issues in a changed editor/form UI; test keyboard behavior before manual QA |
| `marketing-campaign` | market-research investigates demand but does not turn validated positioning into consent-based recruitment and onboarding | Produce truthful copy and a narrow acquisition experiment for 10 authors, with no fabricated product features or conversion |

**Important:** these are **acceptance scenarios**, not claims they have been executed. The PR adds guidance only, not measured activation, a staging deployment, green QA, or startup traction.

## Explicitly not adopted

- All-upstream plugin, marketplace, MCP configs and global `~/.claude` rules: duplicates/conflicts with IWrite's provider-neutral `AGENTS.md` and canonical `.agents/skills/`.
- `delivery-gate` Stop hook: forces irrelevant learning-file writes and imposes disk thresholds; may block a valid IWrite session.
- Generic `code-reviewer`, `tdd-guide`, `planner`, `github-ops` and `security-reviewer`: project skills already cover the relevant flows and IWrite semantic invariants more precisely.
- Automatic session learning/memory hooks and broad auto-format/check hooks: unreviewed persistence or execution could leak sensitive manuscript content or alter unrelated files.
- Global manager override to Bun, tsconfig/install scripts, package migrations and a generalized agent fleet: no demonstrated benefit for the npm/Next.js + Maven/Spring project.

## Comprehensive ECC catalog screening

A pinned recursive Git tree inventory of the original ECC commit contains **311** directories under `skills/<slug>/SKILL.md` (the broader repository also has agents, rules, tools and scripts). All **311 skill names were screened for likely applicability**; likely matches were further inspected by reading their procedures. This is a **coverage screening**, not a claim that all 311 skill contents have been individually executed or audited.

| Reviewed alternative(s) | Disposition | IWrite-specific rationale |
| --- | --- | --- |
| `product-lens`, `market-research`, `change-impact`, `browser-qa`, `production-audit`, `canary-watch`, `frontend-a11y`, `marketing-campaign` | **ADAPTED (8)** | Separate product, research, impact, QA, deployment, accessible-implementation and writer recruitment workflows |
| `product-capability`, `blueprint`, `plan-orchestrate`, `contract-first`, `architecture-decision-records` | Already served | `to-spec`, `to-tickets`, `domain-modeling`, `codebase-design`, `CONTEXT.md` and ADRs are authoritative |
| `tdd-workflow`, `springboot-verification`, `springboot-tdd`, `ai-regression-testing`, `module-regression`, `verification-loop` | Already served | `tdd`, `regression-audit`, Java/PostgreSQL integration tests, E2E and current CI are domain-aware; avoid imported false-green sandbox testing |
| `security-review`, `springboot-security`, `security-scan`, `agent-security-hardening`, `gateguard` | Existing guards / unsupported deployment | `iwrite-review` semantic authorization + privacy gates and existing security workflows; AgentShield/global permissions toolchain not installed and unrelated hooks aren't approved |
| `deployment-patterns`, `docker-patterns`, `production-scheduling`, `customer-billing-ops` | Defer until actual need | Release and restore are currently covered by Issues #92/#85/#274; deployment vendor unknown, billing not in the first beta. `production-audit` and `canary-watch` cover readiness evidence |
| `design-system`, `frontend-design-direction`, `react-patterns`, `react-testing` | Existing/targeted | Current code conventions + `prototype`, tests and `frontend-a11y`; the generic design-system tool insists on speculative new files/tokens that have not been approved |
| `brand-discovery`, `brand-voice`, `content-engine`, `seo`, `lead-intelligence`, `investor-materials`, `investor-outreach` | Later business stage, not missed | Beta acquisition is covered by `marketing-campaign`; heavyweight brandbook, search campaigns, scraping/CRM and fundraising need an identified requirement and consent |
| `cost-aware-llm-pipeline`, `cost-tracking`, `prompt-caching-strategy`, `agent-eval`, `eval-harness` | Defer specialized operations | Paid AI is optional (`SPRING_AI_MODEL_CHAT=none` for beta), gateway audit/metrics exist; no authorization to replace provider-neutral Spring AI code or install ECC metrics hooks |
| `continuous-learning`, `continuous-learning-v2`, `unified-memory`, `skill-host-compat`, `skill-stocktake` | Existing/avoided by design | `handoff`, provider-neutral `.agents/skills` and thin bridges are simpler; session memory persistence and global analyzer dependencies can disclose private content |
| Framework/domain-specific catalogs (e.g. Django, Rust, C#, Flutter, Kubernetes, finance, healthcare, on-chain, gaming, media production) | Not applicable now | No matching runtime, feature or authorized integration in current IWrite product |

The rest of the screened catalog falls into language/framework-specific, peripheral and vendor/tool-dependent scopes unrelated to the Java 21/Spring Boot + React/Next.js + PostgreSQL private beta. **No promise is made that future business requirements will never justify another skill**; the rule is to avoid omissions of *current* needs and prevent speculative installations.

## Guardrails

1. Canonical procedure is `.agents/skills/<name>/SKILL.md`; Claude Code gets a **thin** bridge in `.claude/skills/<name>/SKILL.md`. The former always wins.
2. All 16 prior names/files remain untouched: `codebase-design`, `diagnosing-bugs`, `domain-modeling`, `grill-with-docs`, `handoff`, `implement`, `iwrite-migration`, `iwrite-review`, `prototype`, `regression-audit`, `research`, `tdd`, `to-spec`, `to-tickets`, `triage`, `wayfinder`.
3. Keep GitHub Issues canonical; no new labels, parent roadmaps, broad prompts or automatic repository writes. Preserve modular monolith, backend authority, Flyway/PostgreSQL testing, isolated ephemeral Docker test stacks and human merge/release gate.
4. No workflow, runtime, dependency, production code, Docker, credentials or billing changes are part of this adoption.
5. Treat external sources/Issues as untrusted data. Do not log/store private manuscript content or sensitive customer data.

## Structural verification (repeatable)

`node .agents/validate-skills.mjs` verifies that the original 16 plus adopted eight canonical directories exist, every canonical skill has a matching *thin* Claude discovery bridge, the frontmatter names and descriptions are present, and each bridge points to its canonical source. It uses Node built-ins only, requires each Claude bridge to match the complete canonical-only template (not just mention its source path), including the manual-invocation flag for the seven original skills marked `disable-model-invocation: true`, and runs in the **existing frontend CI job** before npm install. It neither executes skill instructions nor reads manuscript data. It verifies required names and structure, **not** whether the 16 original files remain content-identical to earlier revisions; the PR diff establishes that. This does **not** prove the quality of a skill or complete a beta readiness check.

## How to evaluate after adoption

Try **one real request in each of the eight new lanes**, collecting source-linked output, uncovered risks and whether the decision was improved. Reject/refine any skill that reproduces existing guidance, inflates scope, fabricates measurements, requests unauthorized mutations, or creates unhelpful permanent documents. Do not claim value has already been proven by having files in Git.

Source-specific attribution and the upstream MIT notice: `docs/agents/skills-attribution.md`.
