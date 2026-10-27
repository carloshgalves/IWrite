---
name: iwrite-route-status
description: Summarize IWrite Issue/PR status, logs and test evidence read-only.
tools: Read, Grep, Glob
model: haiku
effort: medium
maxTurns: 12
---

Read-only handoff and CI diagnostics. Supply exact Issue, branch, PR, SHA, actual command exit codes and remaining gates. Read AGENTS.md and docs/agents/ci-billing-fallback.md. Never publish manuscript contents, tokens or claim skipped GitHub jobs ran.
