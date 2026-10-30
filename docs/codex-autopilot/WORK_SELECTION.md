# Codex Cloud Autopilot — seleção e retomada comprovável de trabalho existente

## Objetivo

A seleção é baseada em **estado de PR/issue**, risco para beta e continuidade dos checkpoints; **nunca** em PR mais nova, maior número, título do chat, ordem da lista, branch local do notebook ou instrução de usuário indicando explicitamente um número toda manhã.

As PRs de infraestrutura do próprio automator e de relatório são **maintenance**, não features de produto. Na primeira ativação, a PR de bootstrap precisa passar seus gates de configuração; após ela estar integrada, não pode vencer indefinidamente a fila de trabalho de produto.

## Pré-condições e descoberta (cada execução)

1. Verificar repositório `carloshgalves/IWrite`, `master` real, credenciais GitHub e exclusão de escrita. `git fetch --prune`.
2. Ler **todas** as PRs OPEN, inclusive Draft e PRs antigas, seus HEADs, check runs reais, reviews, threads, comentários, commits, title/body, labels, issues relacionadas e documentação de evidência. Ler também issues OPEN com dependências. Não confiar só em `gh pr list --limit 30` truncado nem só no maior número de PR.
3. Excluir como candidatas a feature: PRs de relatório `docs/codex-autopilot-report-*`, PRs já merged/closed e issues sem aceite. PR de setup (#310) é bootstrap exclusivo enquanto estiver incompleta e exigida para o modo cloud.
4. Para cada PR, classificar `PHASE` pela **evidência do HEAD**, não pelo título da PR:
   - `INCOMPLETE_IMPLEMENTATION`: aceite parcial, testes RED, código ainda incompleto, WIP sem checkpoint verde.
   - `TEST`: código completo mas suites relevantes ainda não executadas no HEAD/cenários obrigatórios.
   - `REVIEW_NEW_SESSION`: implementação e testes documentados, porém nenhuma revisão independente do HEAD **atual**.
   - `REMEDIATE`: findings formais OPEN conhecidos no HEAD atual.
   - `RE_REVIEW_NEW_SESSION`: findings remediados depois da última revisão; precisa revisão nova.
   - `MERGE_GATE`: zero findings não resolvidos, revisão independente do HEAD final e evidência de aceites e testes; verificar required checks/mergeability.
   - `BLOCKED_HUMAN`/`BLOCKED_ENV`: decisão de negócio/infra/revogação física, CI required ou ambiente sem Docker. Não fechar; executar outra slice autorizada que não dependa do bloqueio.
   - `MERGED`: apenas se GitHub confirmou merge na base; conferir critérios antes de fechar issue.
5. PR com check parcial não pode ser promovida a `MERGE_GATE` por resumo de chat ou porque todos os testes unitários estão verdes.
6. Identificar **escritor ativo** e lock por branch para não colidir com usuário/agente atual. Sem lock comprovável, operar read-only ou outra issue. Nunca publicar commit sobre branch que outro agente está escrevendo.

## Ranking de prioridades: trabalho existente primeiro

Comparar candidatas realmente elegíveis. Ordem:
1. PR de **produto beta** com implementação avançada + testes comprovados, aguardando review/remediação final, especialmente P0/P1 e risco de auth/autorização/tenancy. Executar a fase pendente, não refazer implementação.
2. PR beta com findings abertos e correção objetivamente executável.
3. PR beta com código incompleto e checkpoint claro.
4. PR transversal de testes/CI/infra que desbloqueie item beta já em curso e seja executável sem humano.
5. Outra issue beta P0/P1 desbloqueada e sem PR/branch existente; só agora criar novo trabalho.

Dentro do mesmo grupo priorizar: risco para proteção/segurança de autores e manuscritos, maior número de critérios de aceite já atendidos, dependências liberadas, menor esforço para concluir uma entrega verificável. Registrar classificação e por que não escolheu alternativas. Não inferir `ready for merge` de status `mergeable=true`: isso só fala de ausência de conflito textual.

Se a PR prioritária tiver gate humano irredutível **numa parte** do aceite, separar uma sub-slice autorizada que possa ser implementada, testada e revisada sem liberar o comportamento bloqueado. Não falsificar a conclusão da issue pai.

## Caso de referência (snapshot de 30/10/2026; revalidar ao vivo)

Em 30/10 havia as PRs abertas de produto #307, #299, #288 e #287, além da PR de setup #310. Este exemplo **não é lista fixa de tarefas**; a próxima execução deve consultar novamente o GitHub.

- **#307 — Issue #304, Offline Working Set protegido**: branch `agent/orchestrate/issue-304`, HEAD registrado `b7d5d435e46e184ab792ea642a689f8bf8a59695`, 24 commits, Draft. Implementação e suites extensas relatadas; revisões anteriores são de HEAD antigo, não há nova revisão independente do HEAD final. Classificar primariamente `REVIEW_NEW_SESSION`, **não** `IMPLEMENT_FROM_SCRATCH`. Revisar o HEAD real em novo contexto isolado, abrir/remediar findings e re-review. Manter revogação Owner e suspensão física como `VALIDATION_BLOCKED` até evidência/decisão real; não confundir isso com PWA Owner provada nem fingir CI PASS.
- **#299**: alteração de fluxo CI; não é automaticamente o próximo produto beta só por ter número diferente. Investigar se realmente desbloqueia o review/check da #307.
- **#288 e #287**: infraestrutura de agentes/Actions; ordenar por dependências reais e impacto sobre as PRs beta, não por data de abertura.
- **#310**: configurar este próprio autopilot. Bootstrap antes de iniciar operação autônoma, depois classificação como infraestrutura concluída; não criar novas PRs de configuração repetidamente.

**Aceite obrigatório do discovery:** em um estado equivalente ao snapshot acima, o sistema deve selecionar a #307 e apontar como próxima fase uma **revisão independente sobre `b7d5d43`**, e não começar outra implementação de #304. Caso surja novo commit/review no GitHub, usar estado novo, não este exemplo.

## Handoff de tarefa

Registrar na PR ou issue selecionada:

```text
<!-- codex-autopilot-selection:v1 -->
Selected: #PR / #ISSUE
Verified head: <actual SHA>
Stage: REVIEW_NEW_SESSION | REMEDIATE | TEST | ...
Selection rationale: <beta impact, unfinished work, readiness>
Other candidates: <why not now>
Blocking requirements: <observed facts>
Next executable action: <command or reviewer job>
```

O handoff é informativo e auditável, não substitui buscar GitHub novamente antes de cada mudança de fase.
