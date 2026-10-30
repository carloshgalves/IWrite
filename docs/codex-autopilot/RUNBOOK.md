# CODEX_CLOUD_AUTOPILOT — preflight, recovery, manual activation (#309)

## Ambiente pronto para publicação

O passo a passo da **conta pessoal** está em `docs/codex-autopilot/CLOUD_ENVIRONMENT.md`. Na UI do Codex: `Work in → Cloud → Select environment → Create environment`; selecionar somente `carloshgalves/IWrite`, privacidade `Only me`. O Install script é `bash scripts/codex_cloud/install.sh`, e a Start skill fica em `docs/codex-autopilot/CLOUD_START_SKILL.md`. Execute `bash scripts/codex_cloud/verify.sh preflight` e, quando possível, `frontend` e `backend`.

Esses arquivos estão na PR #310, **não em master antes do merge**. Para setup provisório, usar a branch `feat/issue309-codex-cloud-autopilot`; depois do merge aprovado, republicar o ambiente baseado em `master`.

**STATUS em 30/10/2026:** ambiente Codex Cloud IWrite selecionável e **piloto parcial executado**; evidências em [PR #310, checkpoint do piloto](https://github.com/carloshgalves/IWrite/pull/310#issuecomment-6532953289). JDK 21, Node 24, Docker, PostgreSQL temporário, proxy/TLS e testes focalizados foram comprovados na master `e0ae013`. Não é validação integral da #310 nem #307. Bloqueios: revisão independente em nova sessão (`CONNECT 403`/timeout), Actions sem passos executados e comprovação de required checks. NÃO ativar a rotina das 06h30 até resolução e revalidação.

## Agenda e execução manual — política atualizada 30/10/2026

Padrão diário **06h30 America/Fortaleza**; teste `once` em **30/10/2026 às 18h55**; execução manual a qualquer hora no mesmo ambiente cloud. Uma tarefa não altera o calendário de outra. Leia `docs/codex-autopilot/SCHEDULING.md` para dedupe, prioridades, `/status`, reset+10 minutos e comprovação de scheduler. A existência do ambiente cloud e do CLI não prova a existência de agendamento nativo; uma Scheduled Task web genérica pode não ter o poder de iniciar a VM do Codex. **Não usar lembrete genérico como substituto**, nem GitHub Actions sem billing.

## Provision cloud first (do not confuse desktop automations)

1. Sign in to the correct personal/business Codex workspace and confirm workspace admin has enabled **Codex Cloud**. Prepare/publish an isolated cloud environment with ONLY `carloshgalves/IWrite`; GitHub connection must have permission to read Issues/PRs, push branch commits, post review comments and merge, subject to GitHub protection.
2. Test **inside the published environment**: `git --version`, `git remote -v`, `git status`, `gh auth status` where gh exists, package toolchain, `docker info`, `docker compose version`, local loopback bind, `git diff --check`. Never paste tokens in logs. Confirm `master` checkout, Python/Java/Node as relevant.
3. Run smoke tests with synthetic fixtures. For Docker, capture names/IDs and register a scoped `trap` teardown before creating test-owned containers and volumes. Test isolated PostgreSQL via existing documented `docker-compose.e2e.yml` when safe and actually needed; no pre-existing database/volume in user workspace. If Docker unavailable, don't install privileged daemons/ignore the limitation: report `NOT_RUN`.
4. Prove GitHub write via checkpoint comment on setup Issue #309; confirm isolated new review session and HEAD review publication. **GitHub can reject self-approval**; independent model session != independent GitHub account. Respect required external approvals and checks, do not weaken settings.
5. Create recurring **cloud** task at **06:30 America/Fortaleza**, not desktop-local worktree. Paste `docs/codex-autopilot/PROMPT.md`; run manually once as a pilot. If your Codex account offers only local scheduled tasks, don't claim the machine can be off: use a verified cloud scheduler product instead.
6. Confirm no other scheduled writer owns the same repo. CRM and IWrite use different accounts/environments, never share secrets/contexts, migration lanes or report branches.

### Smoke de validação — IWrite (sempre em ambiente de teste isolado)

Comandos candidatos, executar apenas quando dependências estiverem instaladas e a sessão cloud tiver privilégios adequados:

```bash
python3 scripts/codex_autopilot_preflight.py
python3 -m unittest discover -s scripts -p 'test_codex_autopilot_gate.py'
./mvnw -s .mvn/local-settings.xml test
(cd web && npm ci && npm test)  # package.json: vitest run --coverage
(cd web && npm run lint && npm run build)
```

Não afirmar que os comandos acima já foram executados. Testes dependentes de PostgreSQL real devem empregar somente Testcontainers/Compose criados para a execução, com teardown `trap` e verificação final. Não remover volume de banco persistente existente nem instalar Docker com privilégio elevado por conta própria.

## Remediação de findings do piloto #310 — próxima validação

No checkpoint de 30/10 havia dois findings OPEN:
- HIGH: `verify.sh backend` entregava `DB_*`, mas `TestDatabaseInitializer` lê `TEST_DB_*` e executa `DROP DATABASE ... WITH (FORCE)`. **Correção proposta na PR #310:** declarar explicitamente `TEST_DB_URL=jdbc:postgresql://127.0.0.1:<porta-aleatória>/iwrite_test`, `TEST_DB_MAINTENANCE_URL=jdbc:postgresql://127.0.0.1:<porta-aleatória>/postgres`, `TEST_DB_USERNAME` e `TEST_DB_PASSWORD` na mesma invocação Maven. Só chamar RESOLVED após rodar cloud real com teste temporário e cleanup comprovado, sem tocar `iwrite-cloud-dev`.
- MEDIUM: bridge `.claude/skills/codex-cloud-autopilot/SKILL.md` faltava, em desacordo com `.agents/validate-skills.mjs`. Foi criada a ponte exata, seguindo o validador. Confirmar em HEAD posterior executando `node .agents/validate-skills.mjs`.

**Sequência de revalidação em checkout limpo da branch #310 (NÃO na master):**

```bash
git fetch origin
git checkout feat/issue309-codex-cloud-autopilot
git status --short
node .agents/validate-skills.mjs
python3 -m unittest discover -s scripts -p 'test_codex_autopilot_gate.py'
python3 -m unittest discover -s scripts -p 'test_codex_cloud_isolation.py'
bash -n scripts/codex_cloud/verify.sh
bash scripts/codex_cloud/verify.sh backend
git diff --check
```

A verificação do modo backend só deve ocorrer depois de confirmar o snapshot de HEAD da branch e que o Docker local gerenciado está autorizado; é **destrutiva apenas na base iwrite_test recém-criada**. O teste sintético usa binários falsos, não substitui PostgreSQL real. Registrar Docker `ps -a` e volumes específicos antes/depois; **não** rodar prune nem `compose down -v` no projeto de desenvolvimento. Se não houver cota, persistir estado e parar.

**Bloqueio REVIEW:** `gh` REST/GraphQL rejeitou requisições e o spawn de Codex CLI em shell encontrou `CONNECT 403`/timeout. O **conector GitHub existente** comprovou leitura/escrita de comentários, mas isso não comprova ability de criar uma nova sessão Codex. Testar **uma tarefa cloud nova e separada** ou o produto **Code Review** do Codex para revisão no HEAD da PR. Não tentar repetir `codex exec` em loop, nem abrir proxy irrestrito, nem assumir que o token da CLI funciona dentro da sandbox. Se o produto não disponibilizar uma sessão independente, `BLOCKED_REVIEW` e outra issue elegível; jamais substituir por autorrevisão ou ignorar revisão formal exigida na branch protection.

## Revisão R310 — 3 novos findings (30/10/2026)

Evidência do revisor independente em [PR #310](https://github.com/carloshgalves/IWrite/pull/310#pullrequestreview-5718522423), HEAD `f18df1c`. O resultado original foi **FAIL**, apesar de 1084/1084 testes backend, skills PASS, 14 testes de gate e 2 testes sintéticos de isolamento. As remediações abaixo estão publicadas na branch, mas não podem ser declaradas RESOLVED sem novo teste e re-review **do HEAD atualizado**.

- **R310-01 (MEDIUM):** gate aceitava `/pull/10` como evidência de `/pull/1`, SHA `z*40`, exit `False` e thread `False`. Corrigido com parsing exato de HTTPS `github.com/carloshgalves/IWrite/pull/{N}`, SHA hexadecimal estrito e tipos `type(x) is int`. Regressões negativas incluídas em `scripts/test_codex_autopilot_gate.py`.
- **R310-02 (MEDIUM):** Docker removia container mas deixava volume anônimo. Novo `verify.sh` usa `--mount type=tmpfs,destination=/var/lib/postgresql/data,tmpfs-size=1073741824` (não volume persistente), confirma `.Mounts.Type=tmpfs`, registra rótulo único por execução e usa `docker rm -fv` com recuperação por nome + verificação de propriedade quando `docker run` falha depois da criação. Inclui testes sintéticos para sucesso, falha Maven, falha parcial na criação, mount incorreto e falha de cleanup. **Validar REALMENTE** os volumes e container antes/depois; não tocar em `iwrite-cloud-dev_pgdata`.
- **R310-03 (MEDIUM):** janela entre gate e merge. Agora `scripts/codex_autopilot_merge.py` codifica o contrato `expected_head_sha` na operação de mutação; `scripts/test_codex_autopilot_merge.py` simula HEAD trocando entre a verificação e a chamada, e exige rejeição atômica. O conector GitHub efetivo suporta esse argumento, e a política/prompt o tornaram obrigatório.

**Reteste em nova tarefa cloud, checkout da branch #310, antes de afirmar PASS:**

```bash
node .agents/validate-skills.mjs
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts -p 'test_codex_autopilot_*.py'
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts -p 'test_codex_cloud_isolation.py'
bash -n scripts/codex_cloud/verify.sh
bash scripts/codex_cloud/verify.sh backend
git diff --check
```

As verificações de Docker/Java/Maven devem ser feitas na cloud publicada. Os testes com fake Docker NÃO provam ausência de volumes reais. Se a limpeza falhar, classificar FAIL mesmo que Maven retorne 0. A revisão técnica do HEAD novo deve vir de sessão independente, não de um agente que fez a remediação.

**Bloqueios remanescentes externos:** o spawn de revisor com `fork_turns=none` foi exposto mas falhou por `Selected model is at capacity`; trata-se de capacidade, não prova de impossibilidade permanente. `gh` CLI REST/GraphQL foi bloqueado; usar conector GitHub autorizado. Actions `runner_id=0, steps=[]` permanece `CI_NOT_RUN`. Branch protection/required checks não puderam ser consultados pelos endpoints disponíveis (403); **não inventar gates aprovados e não ativar agenda 06h30** sem evidência da precondição real.

## Retomada: prova de continuidade

A seleção deve ler `docs/codex-autopilot/WORK_SELECTION.md`. No piloto, verificar que, havendo PR com implementação e testes já registrados e ausência de review independente no HEAD final (exemplo histórico #307), o orquestrador seleciona `REVIEW_NEW_SESSION` com checkout da **branch da PR** e preserva commits e testes. Nunca usar o número da PR como regra permanente.

## Failure classes and response

| Failure | Action |
|---|---|
| Quota 5h/weekly exhausted | Commit/push checkpoint if still possible; STOP; no polling, no model/account hopping, no API billing workaround; future run only if actually scheduled |
| Cannot read exact reset time | No self-scheduling, no invented time; fixed 06:30 fallback + manual Run now |
| API reset time reliable + schedule tool available *inside subscription* | Create exactly one `once` wake-up reset+10min, de-dupe on stored automation ID; if schedule permission rejected, stop attempting and use fallback |
| GitHub no authentication/write | BLOCKED_GLOBAL; no edits that cannot be persisted, concise task result for user |
| No `gh` CLI | Use supported GitHub app/API and validate equivalent permissions; no token in source/log |
| Worktree from notebook absent | Clone new ephemeral workspace and checkout remote branch/HEAD; worktree is NOT persisted state |
| PR old base / merge conflict | Merge base into feature branch safely (no rebase/force-push), fix, revalidate exact new HEAD. Stop affected PR when semantic conflict unclear |
| Another writer/branch lease | Do not overwrite, skip to disjoint issue. Parallel reviewer strictly read-only |
| Actions billing/runner absent | Distinguish CI_NOT_RUN via runner and steps; run isolated cloud equivalents, record missing checks; no bypass required checks |
| Docker / loopback EPERM | Try minimum cloud-supported test path once; no elevated permissions or existing DB use. Record command for operator run and pursue another eligible issue |
| Reviewer cannot start independent session | BLOCKED_REVIEW; don't self-approve; another eligible issue |
| Finding unresolved LOW/HIGH | Fix/retest/re-review; never merge. If repeated 2 rounds with no progress, checkpoint + next issue |
| Flyway migration collision or sensitive tenant issue | Serialize lane, collect invariants; no production operations. Dependency blocked -> other beta task |
| Issue requires domain, VM, payment, API key, business decision | HUMAN_ACTION and precise question; don't select issue as active coding task; pick other feasible beta item |
| No beta coding eligible | IDLE; report useful work done and exact human blockers; no speculative product feature |

## Reporting & issue closure

At run start create/reuse **one** documentary Draft PR `docs/codex-autopilot-report-YYYYMMDD-runID` and update incrementally (not just after the 10% quota threshold). Contents: chosen issue rationale, rejected candidates, initial/final HEAD, tests and real exit codes, PRs merged, findings, code's micro/macro impact for beta, missing acceptance criteria, estimated active hours/session counts with confidence, next actions, UX/engineering suggestions linked to concrete evidence, CI and environment gaps.

Issues may close only after all their acceptance criteria are evidenced and linked PRs really merged, with ZERO unresolved findings and updated docs; parent beta milestone `#274` never auto-closes based only on child code merges. Comment with closure/merge SHA before closing.

## Manual trigger (same engine)

Open Codex Cloud in the correct account and published cloud environment. Paste the contents of `docs/codex-autopilot/PROMPT.md` with an added first line `CODEX_CLOUD_AUTOPILOT — MANUAL_RUN`; do not start a separate workflow. A scheduled task and a manual run must serialize on the same repository, and must reuse existing PR state.

## Limitations that need an observed first pilot

This repository config alone does **not** create a Codex cloud environment, grant GitHub access, create a provider schedule, read subscription quota or guarantee additional sessions. A native model switch depends on exposed agent/session model+effort controls. The optional **Agents API** supports automations and per-session model/reasoning, but is billed separately at API pricing; default is NEVER use an API key for this workflow unless separately authorized.

Review on exact HEAD with independent Codex context; formal GitHub approval may require a distinct permitted GitHub user under branch protection. A required CI check that never received a runner remains a blocker even if cloud local tests pass. Do not infer current published deployment or beta readiness from merged code.
