# Claude Code orchestration — IWrite

Use `/orchestrate [#issue]` **after** integration. The command is a native Claude Code skill, not a Python launcher; it delegates each phase through eight named project subagents in `.claude/agents/iwrite-*.md`. Read `.agents/skills/orchestrate/SKILL.md` for the binding workflow and `docs/agents/ci-billing-fallback.md` for the CI policy applying to all 25 skills.

| Work | Model / effort |
|---|---|
| Status, bounded logs, Issue/PR reconnaissance, handoff | Haiku Medium |
| Ticket decomposition, tests/docs, closure of known findings | Sonnet Medium |
| Feature coding, difficult regressions, independent semantic/security/spec review | Sonnet High |
| One exceptional unresolved >=4-area normative ADR consultation | Opus High, read-only |

Agent frontmatter requests the model and effort, but user/account settings and quotas may override/deny access. The parent model stays unchanged. Verify the effective route with `/tasks` on first supervised run; do not silently substitute another model or claim quota evasion. XHigh only with explicit human consent.

The workflow selects an already approved Issue or resumes an authorized Draft PR, performs focused TDD and test evidence, publishes Git-first checkpoints, requests two read-only reviews, remediates confirmed findings with regression checks, and ends with a Draft PR **without merge, deploy, public beta changes or closing the Issue**. No autonomous Python executor is installed by this branch.

If Actions fails before runner allocation, report `CI_NOT_RUN` rather than faulty application code or proof of billing. Run proportionate tests on isolated resources with real exit codes, and record unresolved safety/release gates. Never claim unrun E2E PASS.

Run structural tests locally before merging:

```bash
python3 -m unittest discover -s scripts/agents -p test_claude_orchestrate.py
node .agents/validate-skills.mjs
git diff --check
```

A first runtime pilot must be supervised on noncritical approved work; these structural tests do not verify the provider/Claude entitlement.

## Codex CLI extension — PR B

The Codex-specific `$orchestrate` path is implemented by `scripts/agents/orchestrate.py`. It runs separate `codex exec` sessions per bounded phase: Luna Medium for status/handoff, Sol Medium for tickets/tests/known-finding closure, Sol High for coding/reviews/remediation, and Astra High only for an exceptional normative cross-module ADR (xhigh explicit opt-in). It **does not** switch the interactive Codex parent itself and does not circumvent usage quotas.

```bash
python3 -m unittest discover -s scripts/agents -p test_orchestrate.py
python3 scripts/agents/orchestrate.py                        # dry-run
python3 scripts/agents/orchestrate.py --execute --issue 278 # supervised, only if Issue eligible
```

Safety rules: existing Draft PR resumes from validation, not implementation; dirty/stale worktrees stop instead of being overwritten; exact changed files are verified (including nested untracked files) before staging and ordinary Git hooks run; after a remediation commit, regression tests must pass again against the amended HEAD prior to finding closure. No merge, deployment or release authorization. All CI evidence uses `docs/agents/ci-billing-fallback.md`.
