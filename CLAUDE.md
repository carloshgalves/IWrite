@AGENTS.md

# Claude Code — IWrite

Canonical project skills live under `.agents/skills/`; Claude discovery wrappers live under `.claude/skills/`. For automatic model delegation invoke `/orchestrate` and read `.agents/skills/orchestrate/SKILL.md`. Delegation is through `.claude/agents/iwrite-*.md` at explicit model/effort; it does not switch the interactive parent model. Never run Codex subprocesses for a Claude invocation. All phases obey `docs/agents/ci-billing-fallback.md`, privacy, independent review and human merge/deploy gates.
