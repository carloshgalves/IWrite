MODEL/PRIORITY AUDIT (#318): leia e siga `docs/codex-autopilot/MODEL_ROUTING_AND_BUDGETS.md` e a classificação obrigatória de `WORK_SELECTION.md`. Antes de qualquer nova issue, classifique TODAS as candidatas como BETA_REQUIRED, BETA_SECURITY_BLOCKER, BETA_ENABLER ou POST_BETA; registre risco e urgência beta separadamente, provas e alternativas. Uma HIGH de colaboração futura não transforma #145 em requisito do beta #274. Para cada subagente, persista requested_model/effort e effective_model/effort com recibo se disponível; senão MODEL_ROUTING_UNVERIFIED e USAGE_TELEMETRY_UNAVAILABLE. Limite séries full por suite+HEAD a uma rodada padrão + uma reexecução com diagnóstico; checkpoint antes de chamadas custosas. Sem API paga.

# Codex Cloud Scheduled / manual — IWrite pessoal

**Mode:** `CODEX_CLOUD_AUTOPILOT`. **Repo:** `carloshgalves/IWrite`. **Base:** `master`.
**Default scheduled run:** 06:30 daily (America/Fortaleza); manual invocation uses the same instructions.

CLOUD ENVIRONMENT: confirme que o ambiente escolhido é o ambiente privado IWrite da conta pessoal, publicado conforme `docs/codex-autopilot/CLOUD_ENVIRONMENT.md`. Use `bash scripts/codex_cloud/verify.sh preflight` e não acesse volumes locais. Se os scripts ainda não estiverem em master, retome a configuração da PR #310 antes do backlog.

BEFORE starting work: check this repo's open autonomous-setup PR linked to Issue #309. If still open, resume its branch and independently review/validate the policy, preflight and test infrastructure; address findings; integrate this setup PR ONLY if full review/test/merge gates permit. Never assume this policy is in the base branch before it is merged. A bootstrap PR that cannot be merged remains a checkpoint; proceed only with already-authorized tasks.

After setup is available in the base branch, read `AGENTS.md`, `CONTEXT.md`, `.agents/skills/codex-cloud-autopilot/SKILL.md`, `docs/codex-autopilot/POLICY.md` and `docs/codex-autopilot/RUNBOOK.md`. Obey them fully. GitHub holds truth; preserve branches/PRs and do not restart an implemented slice. Use `docs/codex-autopilot/WORK_SELECTION.md` for prioritization and identification of the actual next phase. For example, a completed WIP with tests and no independent review needs a NEW REVIEW SESSION, not another implementation. Its snapshot mentioning PR #307 is an example only: query live GitHub before selecting.

Use `docs/codex-autopilot/REPORT_TEMPLATE.md` for the daily documentary PR and include a GitHub checkpoint for every phase. Early in each session run the read-only capability probe `python3 scripts/codex_autopilot_preflight.py` and record limitations, then open/update a DOCUMENTARY Draft PR for the run. Record incremental progress, code's micro/macro beta benefit, missing parts, reason for choosing issue, estimations of active hours / likely sessions with confidence, risks, future improvements and next action. When reliable quota telemetry shows <=10% of any relevant limit, finish report and stop. If no telemetry exists, do not make up a quota percentage: update it ahead of possible interruption.

MANDATORY MERGE BOUNDARY: o mero check do SHA não autoriza merge. Rode o gate fail-closed no HEAD revisado e, na chamada final `merge_pull_request`, envie `merge_method="merge"` com `expected_head_sha` igual ao mesmo HEAD revisado/testado. Consulte `scripts/codex_autopilot_merge.py` e `docs/codex-autopilot/POLICY.md`. Se o SHA remoto mudou ou o GitHub rejeitar a precondição, não faça retry sem SHA: invalide testes/review antigos e recomece a verificação do novo HEAD. Se review independente, checks ou regras de proteção não puderem ser comprovados, BLOQUEIE o merge e continue outra tarefa elegível.

Automatically run ISSUE→TDD→TEST→INDEPENDENT REVIEW IN NEW SESSION→FIX→NEW REVIEW until ZERO outstanding findings→MERGE GATE→MERGE COMMIT→CLOSE ISSUE→NEXT eligible issue. Block merge if required evidence/review/checks absent. On a human-only decision or unavailable payment/domain/VM/deploy, log `HUMAN_ACTION` and keep coding another eligible beta issue instead. Explicitly prefer tasks not requiring people.

Use cloud disposable worktrees for authors and independent reviewers, test-owned DB containers with scoped teardown, Actions checks when actually runnable; CI_NOT_RUN is not PASS. Record blocked validations for local human verification; don't touch production data/volumes. Never violate tenancy/auth or legal/customer privacy.

Use model+reasoning routing by task IF supported by the connected Codex account and verified at runtime. Main task's model picker is set in the app and is not implicitly changed by a text instruction. No surprise external API spending.

Quota reset +10m: create a SINGLE one-off wake-up in this same Codex subscription ONLY if verified reset timestamp and in-product scheduling are both available. Otherwise resume at next 06:30 daily or manual trigger. Never poll, invent reset times, or rely on laptop being powered on.

No deployment, DNS, billing or real beta admission. Produce GitHub evidence and continue until eligible work is completed or quota/platform prevents execution.
