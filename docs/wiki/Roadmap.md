# Roadmap e estado atual

Esta página descreve **o backlog versionado/rastreado no GitHub**, não substitui decisões estratégicas discutidas fora do repositório.

## Linha canônica de prioridades — auditada em 06/11/2026

Esta Wiki já tinha páginas históricas e uma roadmap de identidade/colaboração. **A ordem corrente de trabalho não é mais determinada apenas pela #142.** Usar:
- [#274](https://github.com/carloshgalves/IWrite/issues/274) para go/no-go do **beta fechado de dez autores individuais** (não confundir com a epic ampla #118);
- [#343](https://github.com/carloshgalves/IWrite/issues/343) como **especificação única do redesign Editorial aprovado**, antes de iniciar trabalho de UI; tickets derivados via `.agents/skills/to-tickets/SKILL.md`;
- [#338](https://github.com/carloshgalves/IWrite/issues/338) para auditoria/QA visual do redesign; [#344](https://github.com/carloshgalves/IWrite/issues/344) para **opção futura** de temas, não quatro implementações agora;
- [#142](https://github.com/carloshgalves/IWrite/issues/142) para identidade/colaboração plena (roadmap de prazo maior), preservando suas dependências de domínio.

**Correções integradas/homologadas:** #337/PR #340 (rascunhos, formulários e rolagem) e #341/PR #342 (não desmontar workspace sob revalidação de sessão). As duas issues foram encerradas. A concorrência atômica #339 **não** foi implementada por essas PRs. O chip de palavras/layout global segue no redesign #343.

**Offline:** #300 (24h), #301 e #302 foram encerradas como históricos absorvidos pelas #304/#305, pois a decisão humana passou para **72h** de autorização, com retenção de rascunhos separada de **7 dias**. PR #307 entregou parcela Owner; o escopo multiusuário e editorial é #308, e evidências adicionais de revogação/suspensão estão em #314/#315. Não declarar toda a #111 concluída.

**Segurança e operação:** #254/PR #330 e #80/PR #334 continuam pendentes (a #334 não constitui gate confiável); #279 HTTPS/hospedagem, #85 backup off-host, #114 privacidade e #276 QA de produção continuam sem evidência suficiente para declarar beta liberado.

A lista abaixo mantém fundações históricas e a sequência estratégica de colaboração. Não transformar seus checkboxes em um segundo checklist de release.

## Fundações concluídas

### Produto de escrita

- livros, seções, capítulos e cenas;
- workspace, outline, TipTap, autosave e focus mode;
- personagens, locais, itens e planejamento de cenas;
- storyboard e kanban;
- notebook;
- metas, streaks e dashboards;
- histórico/restauração de cenas;
- exportação TXT/Markdown/DOCX.

### Integridade e multi-tenancy

- tenant, usuário e timezone;
- isolamento progressivo dos domínios;
- ownership explícito do livro e colaboração base (#54);
- ledger de palavras com idempotência, fingerprint, locking e rollback;
- fundação segura de convites (#55);
- Book Roles persistidos e `BookCapabilityPolicy` centralizada (#205);
- shared Book settings separados de Personal Book Writing Goal (#206);
- Manuscript corrente, outline e hierarchy de Section/Chapter/Scene sob capabilities (#207).

### Identidade

- autenticação real e sessão multi-tenant (#63 / PR #139);
- login/logout/restauração e reconciliação entre abas;
- cadastro público com workspace pessoal (#143 / PR #149);
- fundação de `user_personas` e persona primária.

### IA e observabilidade

- análise opcional de cenas;
- OpenAI e Anthropic via Spring AI;
- auditoria LLM;
- OpenTelemetry automático;
- spans/métricas de negócio;
- logs estruturados correlacionados;
- Grafana, Tempo, Loki e Prometheus/Mimir local;
- Umami;
- MCP mínimo;
- baseline k6 autenticado;
- healthcheck database-aware;
- CI/E2E e gate de cobertura frontend.

## Frente estratégica — identidade e colaboração

Roadmap canônica: #142.

Estado:

- [x] #143 — cadastro público e workspace pessoal;
- [ ] #144 — completar perfil e múltiplas personas. A PR #162 contém trabalho parcial, mas está stale e precisa de rework sobre o `master` atual antes de voltar a ser candidata a merge;
- [ ] #145 — papéis/capabilities granulares por livro, em execução por fatias:
  - [x] #205 — persistir Book Roles e centralizar Book Capability Policy;
  - [x] #206 — separar shared Book settings de Personal Book Writing Goal;
  - [x] #207 — aplicar capabilities ao Manuscript corrente e à hierarquia;
  - [ ] #208 — separar capabilities de exportação, Scene AI e MCP — **ready**;
  - [ ] #209 — aplicar capabilities ao Canonical Planning e Notebook — **ready**;
  - [ ] #210 — restringir consulta e restauração de Scene Versions — **ready**;
  - [x] #211 — Book Contributor Progress quantitativo/privado concluído;
  - [ ] #212 — garantir revogação imediata sob concorrência e reconciliar caches — bloqueada por #208–#210; #211 concluída.
  - [ ] #213 — concluir cutover de grants e convites role-aware — bloqueada por #212;
- [ ] #146 — múltiplos workspaces e troca segura;
- [ ] #147 — aceite de convites e biblioteca compartilhada;
- [ ] #148 — experiências específicas de Editor/Reader e workflows editoriais associados;
- [ ] #57 — entrega/reenvio de convites por email, independente de provedor.

Papéis atribuíveis canônicos de Book são `AUTHOR`, `EDITOR` e `READER`. `LEGACY_COLLABORATOR` é somente compatibilidade de migração e não pode ser oferecido em novos fluxos. Persona, Workspace Role e Book Role permanecem conceitos distintos.

Issues antigas #56 e #58 foram absorvidas pela #147. A #64 foi substituída pela #145.

## Produto e experiência

- #65 — comentários, sugestões e resolução editorial;
- #66 — busca global;
- #67 — PDF e EPUB;
- #68 — capas/anexos em object storage S3-compatible;
- #69 — feed de atividade e activity streak;
- #70 — notificações;
- #71 — consistência contextual/RAG;
- #72 — realtime, somente após fundações assíncronas estarem maduras;
- #110 — importação DOCX/Markdown/TXT/Scrivener;
- #111 — offline e sincronização resiliente;
- #112 — onboarding/templates;
- #113 — séries, universos e cânone;
- #117 — acessibilidade, responsividade e mobile.

## Produto comercial

- #108 — posicionamento, ICP, concorrência e hipóteses de preço;
- #109 — marca definitiva;
- #114 — portabilidade, exclusão e LGPD;
- #73 — planos, limites e medição;
- #74 — billing;
- #115 — API/jobs/outbox/retries;
- #116 — console administrativo e suporte.

Epics de fase:

- #118 — Secure Beta;
- #119 — Public Beta;
- #120 — SaaS Foundation;
- #121 — Commercial Launch;
- #122 — Publishing Suite & Editorial Intelligence.

## Segurança, banco e operação

Epics transversais:

- #81 — Security;
- #88 — Database;
- #95 — Infra/Operação.

Parte da fundação já existe e as issues foram atualizadas para diferenciar **núcleo implementado** de **operação ainda pendente**. Em particular:

- #89 não precisa criar CI do zero; resta governança/branch protection;
- #90 não precisa implementar OTel/Grafana/Loki/Tempo/Mimir do zero; resta operação de produção;
- #93 não precisa implementar `/ping`; resta monitoramento externo e alertas.

## Critério de prioridade

1. segurança, integridade e prevenção de perda de texto;
2. completar identidade/colaboração necessária ao beta;
3. portabilidade e experiência de uso;
4. operação segura com usuários reais;
5. monetização após ativação/retensão serem validadas;
6. recursos avançados como realtime apenas quando houver necessidade comprovada.

## Definição de concluído

Uma entrega relevante só é considerada concluída quando, conforme o escopo:

- migrations aplicam em PostgreSQL real;
- testes focados passam;
- suíte backend relevante passa;
- frontend/testes/build passam quando aplicável;
- isolamento/autorização são testados em features sensíveis;
- `git diff --check` e higiene do diff estão limpos;
- findings reais de review são resolvidos;
- documentação de estado atual é atualizada após o merge.

## Observação sobre a disciplina

A infraestrutura e os entregáveis acadêmicos são históricos. Grafana, Umami, OpenTelemetry, MCP, k6, auditoria e healthcheck continuam no produto porque são capacidades implementadas; o que deixou de existir é a dependência de contas/servidores institucionais.
