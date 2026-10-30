# CODEX_CLOUD_AUTOPILOT — IWrite pessoal (#309)

**Proposta opt-in de engenharia autorizada pelo proprietário em 30/10/2026.** Exige tarefa Codex Cloud explicitamente iniciada com o token `CODEX_CLOUD_AUTOPILOT`, conta GitHub correta e repositório `carloshgalves/IWrite`. Este documento **não cria por si só** um agendamento Codex nem prova capacidade de rodar Docker/AGENTS API. Fora do opt-in, o fluxo manual anterior continua intacto.

## Missão

Trabalhar sem supervisão até terminar todas as **tarefas de código realmente elegíveis para beta** ou até quota/ambiente impedirem, transicionando automaticamente `DISCOVER → TRIAGE → RESUME/PLAN → IMPLEMENT → TEST → REVIEW_NEW_SESSION → REMEDIATE → RE-REVIEW_NEW_SESSION → MERGE_GATE → MERGE_COMMIT → CLOSE_ISSUE → NEXT`. Persistir fase e evidência via GitHub. Decisões de negócio, aquisição de serviço, credencial, custos e deploy continuam com humano; ao encontrar bloqueio de uma issue, procurar próxima issue independente em vez de estacionar a fila.

## Triagem: priorizar valor para beta e evitar escolha inviável

**Descoberta canônica:** seguir `docs/codex-autopilot/WORK_SELECTION.md`, que exige seleção por estágio, checkpoint, dependências e risco de beta. Uma PR de feature existente e avançada aguardando review deve ser retomada em nova sessão independente, não reimplementada. A PR de setup é apenas bootstrap, e as PRs de relatório não entram na fila de produto.

No início de cada execução/manualmente: `git fetch --prune`; consultar **ao vivo** PRs OPEN/Draft, seus reviews, threads e checks; issues OPEN, comentários, blockers, dependências, specs/ADRs, `master` e checkpoints. Ordem determinística:
1. PR existente com finding real OPEN/RE-REVIEW pendente, teste/implementação incompleta ou conflito remediável;
2. PR com evidências suficientes aguardando merge; revalidar HEAD, required checks, mergeability e reviewer;
3. issue P0/BETA de código cujo requisito está aceito, dependências concluídas, ambiente acessível e nenhuma branch/PR existente cobrindo o trabalho;
4. refinar issue grande aceita em slices verticais pequenas com teste e aceite, apenas se permitir execução imediata de código; evitar tickets burocráticos duplicados;
5. P1 habilitadora de beta. P2/pós-beta somente depois do escopo beta elegível e sem inventar features.

**Score de seleção (somente entre elegíveis):** P0 beta +40; corrige finding regressão/segurança confirmado +25; desbloqueia outra issue beta +20; PR aberta de trabalho parcial +50; é isolada e tem teste cloud verificável +10. Penalização fatal: `HUMAN_ACTION`, `BLOCKED_SPEC`, `BLOCKED_DEPENDENCY`, `BLOCKED_ENV` sem alternativa verificada, duplicada, alteração fora de escopo, conflito com escritor ativo. Em empate, menor ID de issue, nunca chute. Registrar por que escolheu a tarefa e as alternativas rejeitadas.

# Gate beta IWrite
- Autoridade primária: `#274` BETA-10 para **dez autores**, regras do produto e release gate humano. Critérios do beta primeiro; não confundir extensões pós-beta com bloqueadores.
- Retomar PRs abertas em vez de recriar trabalho: #307 offline (Issue #304), #299, #288, #287; examinar findings, execução e estado real. A #307 não está pronta simplesmente porque passou nos testes unitários.
- `#279` infraestrutura HTTPS, hospedagem, secrets, compra e ambiente externo tem escolhas/ações humanas; **não selecionar a issue inteira para começar e bloquear**. Apenas documentação, IaC não aplicada, smoke scripts e testes isolados explicitamente autorizados podem avançar sem decisão de fornecedor. Não criar domínio, pagar VM/banco, publicar beta ou editar dados reais.
- Priorizar estabilização e segurança do beta: auth/workspace, RBAC, persistência, E2E, offline autorizado (Issues #304–308 com dependências #145/#184/#65), backup/restore test-owned, UX crítica de escrita; pós-beta (#303 e features novas) depois.
- Não usar dados reais de manuscritos nem volumes persistentes, em especial `iwrite_iwrite_pgdata` do notebook. Docker/Testcontainers: infraestrutura descartável única por tarefa, limpeza exata com `trap/finally`; sem `docker system prune`/limpeza global. Sem Docker disponível, `NOT_RUN` para testes que dependem de PostgreSQL real; não fingir aprovação.
- Não atualizar schema Flyway aplicada, não permitir cross-tenant/book, nem transformar grant de frontend em autorização. `master` é a base, não `main`.

## Continuidade & worktree cloud

**GitHub é a memória.** Antes de começar, procurar Issue vinculada → PR(s) → HEAD e todos os marcadores `codex-autopilot-checkpoint:v1`; preferir continuar a **branch existente**, nunca reiniciar implementação. Cada task cloud tem workspace isolado, não reutilizar caminhos WSL/Windows. Se precisar de worktree extra, criar no clone efêmero com branch diferente. Um escritor por branch; reviewer read-only em workspace/sessão diferente no HEAD persistido. Não rebase/force-push nem mexer em trabalho de colegas. Checkpoint com commit/push e comentário ao fim de toda fase e antes de tarefa longa.

Usar marcador em comentário PR/Issue `<!-- codex-autopilot-checkpoint:v1 -->` com JSON mínimo: `repo, issue, pr, phase, base_sha, head_sha, last_verified_sha, review_sha, tests, exit_codes, ci_state, findings_open, next_action, model, effort, updated_at`. Reconciliar divergências com GitHub remoto; não usar conversas antigas como fonte de verdade. Evitar segredos, dados reais ou prompts privados em logs/PRs.

## Implementação/review/merge

- Implementação: issue/spec/ADR aceitos, TDD RED/GREEN em seam útil; commit/push, Draft PR; revisores **não** recebem worktree de escrita.
- **Independência:** revisão em **NOVA sessão Codex** ou subagente com contexto isolado e HEAD congelado, sem participar da implementação, sem editar código. Verificar standards/segurança + aderência à spec; produzir findings persistidos na PR. Se provedor não disponibilizar sessão isolada, `BLOCKED_REVIEW` — não simular parecer independente com resumo do próprio implementador.
- Se encontrar finding LOW/MEDIUM/HIGH/CRITICAL: registrar OPEN na PR, reproduzir, corrigir por testes, push, nova sessão de re-review do HEAD. Repetir enquanto houver progresso e quota; sem loop infinito sobre um finding irredutível. Se sem progresso após 2 ciclos na mesma causa, registrar diagnóstico e trabalhar em outra issue elegível; **nunca** tratar finding não resolvido como aprovado.
- **Merge automático, SOMENTE quando**: ZERO findings formais não RESOLVED, todas threads relevantes resolvidas, inventário de reviews/conversas verificado, revisão independente no SHA final, testes exigidos com exit 0 para SHA final, CI required checks efetivamente satisfatórios, proteção de branch satisfeita, código dentro de scope, `git diff --check`, sem secrets, sem breaking migration não validada. `CI_NOT_RUN` ou `NOT_RUN` não vira PASS. Merge commit com SHA conferido, nunca squash/rebase/force. Se GitHub não permite aprovação formal do próprio autor, não contornar: `BLOCKED_REVIEW` e próxima tarefa.
- Registrar PR merged com SHA e fechar automaticamente **issue filha** somente se critérios de aceite realmente cumpridos e evidência persistida; não fechar épicos, gates beta, incidentes pendentes ou issue cujo resultado depende de implantação/aceite humano.
- Distinção: merge técnico **não é deploy ou beta aberto**; não acionar produção/custos/secrets sem humano.

## CI, containers, ambiente e overengineering

Antes de escolher trabalho, execute `python3 scripts/codex_autopilot_preflight.py` no ambiente cloud e registre resultado como diagnóstico, não validação final. Verificar runtime Java/Node/Python, ferramentas relevantes ao repo, rede aprovada, possibilidade de Docker/Compose e loopback. Executar preflight rápido **dentro da mesma sandbox do executor**; Docker local do notebook não conta. Testes de banco/containers somente com projeto/volumes descartáveis e teardown capturado; não tocar serviços/volumes preexistentes. Se não há Docker, executar o restante que efetivamente prova invariantes e registrar `NOT_RUN` com comando necessário para validação humana; não afrouxar gate de merge em caso de teste obrigatório faltante.

Sempre consultar GitHub Actions status e steps **antes** de diagnosticar CI. `runner_id=0`, sem steps, é `CI_NOT_RUN`, não defeito de produto nem prova de billing; se CI obrigatório não ocorreu, bloquear merge e tocar outra tarefa. Não desperdiçar quota em polling de CI sem runners. Rerun só quando CI disponível e HEAD alterado ou falha transitória comprovada. Fonte: `docs/agents/ci-billing-fallback.md`.

**Detector de overengineering:** antes de ampliar escopo perguntar se é exigido para um aceite beta existente, se há forma mais pequena/vertical que preserve invariante e se traz teste observável. Em caso contrário, registrar como PROPOSED/futuro, não implementar. Não redesenhar plataforma, criar microserviços ou adicionar deps pagas para melhorar estética do código.

## Registros, exceções, relatórios e melhorias

- Finding dentro da PR: comentário formal com severidade, prova sintética, impacto e `OPEN/RESOLVED`.
- Bug fora do escopo: buscar issue existente; se inédita e reproduzível, issue própria com critérios e link para origem; não expandir slice.
- Melhorias futuras (UX, performance, acessibilidade, qualidade): registrar issue **PROPOSED**, com prova/hipótese/benefício e aceite; não virar prioridade beta sem autorização.
- Exceções (Docker, CI, review, quota, conflitos) em comentário PR/issue com status e `next_action`. Decisões de negócio em issue `HUMAN_ACTION`, mas **escolher outra atividade executável** no mesmo disparo.
- **PR documental por execução**, usando `docs/codex-autopilot/REPORT_TEMPLATE.md` e aberta cedo e atualizada após fases: `docs/codex-autopilot/reports/YYYY-MM-DD[-run-id].md`, branch exclusiva `docs/codex-autopilot-report-YYYYMMDD-<run-id>`. Excluir do seletor de tarefas de implementação e do fechamento automático sem gate. Relatório inclui micro (código/testes) e macro (avanço real rumo ao beta), escolha da issue, opções rejeitadas, entregas, PRs, riscos, o que falta, próximas prioridades, estimativa com faixas de **horas ativas + sessões prováveis + dependências + confiança**, melhoria UX/funcionalidade e recap para humano. Nunca inventar datas ou porcentagens.
- **Últimos 10% de cota:** usar somente se fonte oficial **realmente expuser** percentual remanescente de janela/semanal no ambiente. Não confundir tokens/contexto. Se <=10% confirmado, parar de começar trabalho novo, finalizar PR documental e checkpoints. **Sem API de uso**, manter relatório incremental antecipadamente; se quota cortar abruptamente o relatório parcial permanece em GitHub.
- **Reinício após quota:** se a plataforma expuser **horário exato de reset** e disponibilizar criação de tarefa `once` na **mesma assinatura/conta**, com permissão e sem custo API adicional, agendar somente UM wake-up para reset+10min e registrar ID para idempotência. Nunca estimar reset, sondar quota nem criar múltiplos jobs. **Se indisponível**, não afirmar que agendou: retomar pela rotina fixa **06h30 America/Fortaleza** ou botão de execução manual. Uma Scheduled Task que não iniciou por quota pode não salvar estado, os checkpoints anteriores sobrevivem.
- Trocar modelo/raciocínio **por capacidade real**, não por texto. Roteamento pretendido (se disponível na conta): `Luna`/modelo econômico, reasoning low/medium para status/triage/report; `Sol`/modelo de programação atual, reasoning medium para tickets/testes e high para implementação e revisão independente; `Astra`/modelo forte, reasoning high ou xhigh somente arquitetura/security excepcional que justifique custo. Nomes são sugestões dinâmicas, não exigência de modelo indisponível nem prova de que a sessão mudou. Um prompt não altera o modelo principal configurado na UI. Quando API/CLI permitir spawn com `model`/`reasoning`, registrar modelo efetivo e uso. Não alternar modelos para contornar quota já esgotada; sem API key/billing pago por padrão.

## Ativação

Executar via `$codex-cloud-autopilot` ou a mensagem `CODEX_CLOUD_AUTOPILOT` tanto no disparo agendado quanto manual. **Mesmo motor**, sem duplicar políticas. Antes do primeiro disparo desassistido: publicar ambiente Codex Cloud no espaço de trabalho correto, validar GitHub push/review, tools/Docker, reviewer isolado, cota e cron na UI, com piloto sintético. Se blockers impedirem todos os trabalhos, `BLOCKED` com handoff claro, não buscar tarefa impossível. Revalidar o primeiro piloto após merge da política em `master`.
