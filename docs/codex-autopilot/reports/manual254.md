# Relatório do ciclo — reavaliação de segurança da #254

**Ciclo:** inventário de 102 entradas (93 issues e 9 PRs), após o merge da #322.
**Entrega:** PR de produto #330, branch `fix/issue-254-spring-security-reassessment`, HEAD `e1c132558dc5dbebb37a632732c9ffed189b842d`, base `0a905b609fcb2fadb91c8cd69adc38d43fd9621c`.
**Evidências versionadas:** PR de relatório #329, branch `docs/codex-autopilot-report-manual254`, commit `807dcf1` em `docs/codex-autopilot/reports/manual254-evidence`.

## Seleção e objetivo

A #254 foi selecionada por ser um requisito beta explícito (`BETA_REQUIRED`) no gate da #274, com urgência beta 82/100: as três exceções documentadas expiram em 12/11/2026. O risco técnico foi avaliado separadamente em 58/100. Isso considera bibliotecas afetadas e condições de exploração específicas; não é prova de exploração no fluxo beta. A seleção decorre do gate vigente e do prazo, não de um número de prioridade usado em ciclo anterior.

A entrega reavaliou as três CVEs em relação às dependências, à superfície atual da aplicação e a um SBOM Maven real. Também incluiu quatro testes de guarda para superfícies Spring relacionadas. Não alterou dependências de produção, lógica do produto, exceções, prazos ou gates.

## Resultado técnico e de segurança

A árvore resolvida contém Spring Boot 3.4.13 e Spring Framework 6.2.15. O scan do SBOM continua identificando CVE-2026-47884, CVE-2026-47890 e CVE-2026-47892. A avaliação consultou os registros CNA e verificou as condições específicas de XSLT/view, SSE com fragmentos de view e endpoints funcionais WebFlux sob `DispatcherServlet`.

A aplicação habilita MCP apenas por configuração explícita e em loopback. Com MCP habilitado, o SDK fornece SSE e rotas funcionais Spring MVC; a implementação envia mensagens JSON-RPC e não foi identificado uso de fragmentos de view. Isso não equivale às rotas funcionais WebFlux da condição da CVE-47892. A guarda exercita a aplicação real com MCP e confirma as distinções MVC/WebFlux, a ausência de beans/resolvers XSLT e de retornos de controllers que renderizem views ou fragmentos. Três controles negativos demonstram que a guarda falha diante de resolver XSLT aninhado, rota WebFlux ou retorno encapsulado de fragmentos. São testes de regressão da superfície revisada, não reprodução de exploit nem prova universal de ausência de exploração.

O metadata consultado mostra Framework 6.2.19 como a versão mais nova publicada na linha 6.2, ainda afetada. Boot 3.5.16 também gerencia Framework 6.2.19; portanto, essa atualização não resolve as três CVEs. O advisory GHSA citado lista 7.0.9 como corrigida para a CVE-47884, fora da linha atual. Não foi estabelecido um fix OSS compatível em 6.2. Não foi feita migração cosmética para Boot 4/Framework 7 sem escopo e provas de compatibilidade.

**Situação: #254 permanece `OPEN / BLOCKED_FIX`; o gate beta da #274 continua pendente.** Nenhuma exceção foi removida ou prorrogada. Os prazos de 12/11, o gate CRITICAL e os requisitos de aprovação permanecem inalterados. A decisão de corrigir/mitigar e aceitar risco depende de uma correção compatível ou de decisão humana documentada. Esta entrega não autoriza o beta nem o recebimento de manuscritos externos.

## Verificação e artefatos

A suíte backend canônica foi executada uma vez no HEAD final: `bash scripts/codex_cloud/verify.sh backend`, 1106 testes, zero falhas, erros ou skips, exit code 0, duração medida de 2 min 53 s. Os quatro testes focais também passaram. O PostgreSQL de teste foi novo e isolado em tmpfs; a limpeza foi verificada. O ambiente dev preexistente foi preservado. Não houve retry.

O Trivy 0.76.1 foi obtido da release oficial, com checksum verificado, e usou a base de vulnerabilidades real baixada. O SBOM CycloneDX cobre dependências Maven de produção. O relatório integral, sem ignores, registra 70 ocorrências: 10 LOW, 36 MEDIUM, 19 HIGH e 5 CRITICAL. A contagem inclui os três IDs da #254; a CVE-47890 aparece em dois módulos. A execução informativa terminou com código 0, o que não significa gate de segurança aprovado. O scan CRITICAL sem ignore terminou com código 1, como esperado.

O scan Maven local não cobre a imagem do container, sistema operacional, JRE ou frontend. Seus resultados não certificam a imagem final. O SBOM e o scan de todas as severidades estão preservados com hashes no [manifesto](manual254-evidence/manifest.json), na PR #329.

### GitHub Actions no HEAD desta PR

O bloqueio antigo de runners não se aplica a esta execução:

- [CI 41644219643](https://github.com/carloshgalves/IWrite/actions/runs/41644219643): **SUCCESS**, runners reais e etapas de testes/build frontend, validação de skills e testes backend concluídas.
- [Container Security 41644219506](https://github.com/carloshgalves/IWrite/actions/runs/41644219506): **SUCCESS** nos jobs app e frontend, com scan JSON, SBOM, artifacts e gate CRITICAL executados sob as exceções vigentes. Isso não elimina as CVEs dispensadas.
- [Dependency Review 41644219584](https://github.com/carloshgalves/IWrite/actions/runs/41644219584): **FAIL / UNAVAILABLE_ENTITLEMENT**. Houve runner e execução; a mensagem é “Dependency review is not supported on this repository. Please ensure that Dependency graph is enabled along with GitHub Advanced Security”. Não é CI_NOT_RUN nem falha dos testes. Não houve compra ou alteração de configurações.

Esses workflows são os associados à PR/HEAD; o checkout de integração do Actions usa o merge sintético `f7aa56d33a42e6c883bd4d22e7ed883009b858a1`. A suíte local foi executada diretamente no HEAD `e1c1325`.

## Revisão e gate

[Revisão independente publicada](https://github.com/carloshgalves/IWrite/pull/330#pullrequestreview-5753028065), agente `/root/security254_review`, `fork_turns=none`, worktree detached próprio. **Zero findings OPEN** nos eixos Spec, Engineering e invariantes IWrite para a fatia de testes/documentação no SHA final.

O revisor confirmou independentemente CNA/GHSA, metadados Maven e SDK, compilou e executou probes sem DB: três negativos originais mais dois cenários XSLT rejeitados, limites de tipos genéricos/dinâmicos reconhecidos, exit 0 e diff-check 0. Não executou nem se atribuiu o backend completo do implementador. O parecer técnico não é aprovação formal de outro usuário GitHub nem aceitação do risco das bibliotecas.

Gate factual: **exit 2 / allow_merge=false**, por `BRANCH_PROTECTION_NOT_VERIFIED`, `CI_REQUIREMENT_UNKNOWN`, `REQUIRED_CHECKS_NOT_SATISFIED` e `TESTS_MISSING_OR_FAILED`. O último motivo representa o check CRITICAL local sem exceções com exit 1, não uma falha da suíte backend. Proteção da master e rulesets continuam retornando 403; checks obrigatórios/aprovação externa não puderam ser certificados. PR #330 permanece Draft; nenhuma chamada de merge foi feita.

#254 permanece aberta: encerrar exige evidências dos critérios da issue. Não foi estabelecida uma correção OSS compatível, e uma eventual decisão humana de risco não equivale automaticamente ao encerramento. Não migrar Boot 4 nem prorrogar exceções sem escopo e provas próprios.

Próxima ação: reutilizar PR #330/HEAD e evidências, verificar disponibilidade de patch/mitigação e resolver o suporte ao Dependency Review e os requisitos reais de proteção. Não repetir implementação, review ou suítes certificadas sem novo delta. O gate beta #274 permanece humano e pendente.

## Roteamento e telemetria

| Fase | Modelo/esforço solicitados | Efetivo e uso | Intervalo conhecido |
| --- | --- | --- | --- |
| Triage | gpt-6-luna / low | Não expostos; roteamento não verificado, telemetria de uso indisponível | Apenas checkpoint instantâneo; duração ativa não medida |
| Implementação | gpt-6.1-sol / medium | Não expostos; telemetria de uso indisponível | 13:19:41–13:28:34 UTC; intervalo registrado, não medida de tempo ativo |
| Revisão independente | gpt-6.1-sol / high | Não expostos; zero findings OPEN na fatia | Primeiro relógio observado 13:26:29 UTC; fim 13:30:35 UTC; início exato não disponível |
| Relatório | gpt-6-luna / low | Solicitados; efetivo e uso não expostos pelo invocador | Início 2026-11-03 13:29:52 UTC; fim 2026-11-03 13:30:11 UTC |

O snapshot do coordenador também é instantâneo e não mede duração ativa. Os intervalos de início/fim não devem ser tratados como horas de trabalho. A conta TUI está como `AccountUnknown`, com atualização de limites solicitada; reset é desconhecido. Não há chamada paga de API, `scheduler_id` nem agenda alterada. Para estimativas futuras, separar horas ativas de espera e manter espera como desconhecida quando não houver telemetria; não inferir calendário a partir de checkpoints.

## Handoff e limites

- Estado: entrega de reavaliação e testes concluída e revisada; integração bloqueada.
- Capacidade comprovada: JDK/Node/Docker/loopback disponíveis; backend real em PostgreSQL novo/tmpfs, limpeza confirmada; Actions voltou a executar.
- Sem alterações de features, produção, secrets, esquema Flyway, dependências ou exceções. Sem merge, deploy, API paga ou mudança do padrão 06h30 America/Fortaleza.
- Validador de telemetria: schema VALID, MODEL_ROUTING_UNVERIFIED e USAGE_TELEMETRY_UNAVAILABLE. Os parâmetros pedidos são comprovados pelos dispatches; não há recibo do modelo/effort efetivos. Intervalos de agentes são apenas tempo decorrido observado, não consumo medido.
- Estimativa futura: reavaliar um patch compatível publicado e repetir validação afetada pode demandar 1–3 horas ativas, baixa confiança. Espera por upstream, habilitação de recurso GitHub ou decisão de risco é desconhecida; uma migração maior requer escopo separado e não tem estimativa nesta slice.
- [Snapshot do gate](manual254-evidence/gate-evidence.json), [resultado](manual254-evidence/gate-result.json), [auditoria de telemetria](manual254-evidence/telemetry-audit.json). São verificadores de evidência fornecida, não atestados do provedor.
