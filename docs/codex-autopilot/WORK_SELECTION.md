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

## Classificação obrigatória de release por candidata (#318)

A fonte de escopo é a [Issue #274](https://github.com/carloshgalves/IWrite/issues/274): **beta fechado para dez autores individuais**, com escrita e segurança próprias. Colaboração completa #145–#148, Scene AI e funcionalidades editoriais pós-beta **não são automaticamente requisitos do piloto**. O finding HIGH de exportação de #208 justifica uma investigação de segurança, mas não promove todo o épico #145 a escopo de release.

**Toda candidata**, inclusive PR já em andamento, precisa ter exatamente uma classe, registrada com `release_authority_url`, `release_rationale` e sinais verificáveis:

- `BETA_REQUIRED`: critério de aceite/gate explicitamente exigido por #274 para o piloto atual (incluindo backup/restore #85 quando há slice testável, segurança/dependências #254, estabilização de login/editor #245/#247, admissão #275, recuperação #278, deploy #279 em suas partes executáveis).
- `BETA_SECURITY_BLOCKER`: falha concreta **comprovadamente alcançável pelas contas, papéis, endpoints e configuração que o beta realmente disponibilizará**, com reprodução em HEAD atual, impacto, falta de mitigação e link da issue. É a única exceção que pode promover uma **slice específica** de uma iniciativa pós-beta acima das tarefas do beta. **Se o risco for comprovado somente para papéis/flows futuros, fica `POST_BETA`** apesar da severidade HIGH.
- `BETA_ENABLER`: não é requisito final diretamente, mas entrega uma dependência técnica necessária e **documentada** de item BETA_REQUIRED. Não basta ser útil ao produto em geral.
- `POST_BETA`: colaboração/editorial/IA que não é exigida por #274 nem apresenta exceção de segurança atual comprovada. Permanecer rastreada, não iniciar enquanto houver trabalho beta elegível.

**Pontuações independentes** em cada candidato: `beta_urgency_score` (0..100, distância até um gate real do beta + impacto no usuário do piloto) e `risk_score` (0..100, impacto/probabilidade técnica). Ambas precisam de justificativa com evidência; **nunca usar só HIGH para converter risco em urgência**. O ranking aplica primeiro a classe de release validada, depois continuidade de PR existente, estágio, urgência beta e finalmente risco. PR parcial pós-beta não derrota tarefa beta exigida apenas pelo investimento anterior; registrar decisão de excepcionalidade quando necessária.

Para exceção `BETA_SECURITY_BLOCKER`, fornecer `security_evidence`: `reachable_by_beta_accounts=true`, `reproduced_on_current_master=true`, `master_sha` 40-hex, `finding_issue_url`, `affected_surface`, `reproduction_summary`, `impact_on_beta` e `mitigation_status`. O script sintético verifica **somente o contrato/formato**, jamais a veracidade da exploração; revalidar a prova em GitHub/testes antes da seleção. Uma claim sem prova completa é reclassificada `POST_BETA`, e o rebaixamento é registrado, não ocultado.

Regras operacionais: **não exigir compra/deploy/host** de issues #279 e #85; identificar slices isoladas que podem ser executadas com fixtures. Não fechar épico beta por causa da conclusão de uma slice. Se não houver candidatos de beta elegíveis, uma issue pós-beta documentada pode avançar, mas relatório deve dizer que houve essa exceção de fila vazia.

Teste determinístico sem rede: `python3 -m unittest discover -s scripts -p 'test_codex_autopilot_selection.py'`. Validador/ranqueador offline: `python3 scripts/codex_autopilot_selection.py --inventory-json <arquivo-json-sanitizado>`. Este segundo comando **não substitui** descoberta/checagem ao vivo e não carrega prioridades fixas de issue.

## Ranking de prioridades: trabalho existente primeiro

Comparar candidatas realmente elegíveis. **Primeiro respeitar as quatro classes de release acima**; dentro de cada classe:
1. PR existente da classe com implementação avançada, testes comprovados, revisão/remediação/merge final pendentes; executar fase, não refazer.
2. PR da classe com findings abertos e correção objetivamente executável.
3. PR da classe com implementação parcial e checkpoint claro.
4. Issue da classe com aceite e dependências prontas; criar slice vertical.
5. Quando não há nenhuma tarefa beta elegível, avaliar `POST_BETA` documentada, sem alegar urgência para #274.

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
