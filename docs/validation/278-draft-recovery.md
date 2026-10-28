# #278 — implementação, validação e revisão

Continuação após integrar a #282 e atualizar dependências: [revisão da PR #294](294-integration-review.md). Os resultados abaixo pertencem à implementação anterior à integração.

Data: 22/10/2026. Especificação: [#278](https://github.com/carloshgalves/IWrite/issues/278), fatia da #111 para o piloto #274. Base de comparação: `89766c3221fc92a422d1a8dcc7e666add31327e4`. Revisão da working tree `feat/278-draft-recovery`; nenhuma conclusão aqui aprova o piloto inteiro.

## Resultado observado

A digitação pendente sobreviveu a desconexão, F5 e retorno da conexão/sessão em Chromium e Microsoft Edge. Uma resposta perdida depois do commit foi repetida com a mesma operação, sem outra versão no histórico. Um erro 500 seguido de edição remota preservou os dois textos e exigiu comparação, revalidação e confirmação antes da substituição. Troca de conta e sessão revogada limparam os rascunhos; duas abas conservaram cópias distintas. O download Markdown pelo fluxo real de exportação continha o texto confirmado no servidor.

F5 completamente offline pode mostrar a página de erro do navegador. A recuperação acontece após conexão e autorização confirmadas; o editor não permanece montado à custa do isolamento de sessão. Esta implementação não adiciona PWA nem autenticação offline. Política de retenção, limites e limpeza: [Recuperação local de rascunhos](../draft-recovery.md).

## Validação automatizada

| Verificação | Resultado |
|---|---|
| `npm --prefix web test -- --maxWorkers=1 --reporter=dot` | PASS: 509 testes, 55 arquivos; 89,23% de linhas, acima do gate de 85% |
| Rechecagem focada de sessão entre abas e armazenamento | PASS: 22 testes; inclui anúncio atrasado de outra aba preservando o rascunho novo da conta B |
| Rechecagem focada de guard, recuperação e restauração | PASS: 32 testes |
| `BACKEND_ORIGIN=http://127.0.0.1:18086 CIRCLE_NODE_TOTAL=2 NODE_OPTIONS=--max-old-space-size=512 npm --prefix web run build` | PASS: build, lint e TypeScript; um worker de geração por limite de memória do host |
| Maven: `AuthenticationIntegrationTest`, `RegistrationIntegrationTest`, `SceneContentServiceIntegrationTest`, `SceneContentSaveTelemetryIntegrationTest` | PASS: 78 testes em PostgreSQL 16 novo e isolado |
| Maven package | PASS: pacote executável gerado para E2E |
| Playwright `draft-recovery.e2e.ts`, Chromium | PASS: 6/6, sem retries |
| Playwright `draft-recovery.e2e.ts`, Microsoft Edge 156.0.4314.42 | PASS: 6/6, sem retries |
| `git diff --check` | PASS |
| Teardown | PASS: nenhum container/volume de validação restante; processos próprios encerrados e portas 13001/18086 liberadas |

O backend foi validado na suíte afetada de quatro classes; não se declara execução completa de toda a suíte backend. A stack E2E usou outro PostgreSQL novo, processos próprios da aplicação, identidades sintéticas A/B e senhas efêmeras. Nenhum banco ou container de desenvolvimento foi usado. Cleanup foi registrado antes da criação dos recursos.

Os logs, scripts reproduzíveis e capturas sintéticas desta execução estão em `target/validation-278/`, ignorado pelo Git. A suíte frontend exige permissão para o teste existente de servidor abrir uma porta local. Não há credenciais, cookies ou tokens neste relatório.

## QA de navegador

Ambiente local: `http://localhost:13001`, frontend de produção da working tree e backend empacotado da mesma implementação. Navegadores executados sequencialmente, viewport desktop 1280×720, identidades de teste A/B, somente conteúdo sintético.

| Cenário | Chromium | Edge |
|---|---|---|
| Digitar offline → F5 → voltar online → recuperar → salvar → exportar Markdown | PASS | PASS |
| Commit com resposta perdida → reload → repetir a operação sem duplicar histórico | PASS | PASS |
| HTTP 500 → revisão remota → comparar textos → confirmar substituição | PASS | PASS |
| Conta B após A e retorno a A sem ressuscitar resíduo | PASS | PASS |
| Sessão revogada → limpeza local → login B | PASS | PASS |
| Duas abas da mesma cena conservam cópias distintas | PASS | PASS |

Inspeção das capturas do Edge: aviso de texto somente no dispositivo visível; comparação apresenta rascunho e texto do servidor em campos separados, com ação explícita e instrução de salvar depois. Capturas recortam o painel de recuperação e contêm somente texto sintético. QA humano pós-deploy (#276), leitor de tela e revisão responsiva completa: NOT RUN. Não se declara conformidade WCAG integral.

Recomendação: **GO CANDIDATE para revisão da fatia #278**. A aprovação humana do piloto continua na #274.

## iwrite-review

### Spec

Sem findings pendentes no recorte da #278. Foram conferidos estados de salvamento, persistência por conta/workspace/cena/revisão, notificação local, revisão concorrente, operação idempotente, política de limpeza e recuperação, cenários E2E e alternativa de exportação. PWA, fila offline completa e colaboração offline continuam na #111.

### Engineering

Sem findings pendentes. Persistência e painel de recuperação têm módulos próprios; o fluxo mantém o save e a autorização existentes. Foram corrigidas tipagens de fixtures necessárias ao build: resultados de queries, label de checkbox, prop antiga de TipTap e Blob de download. Essas correções não alteram comportamento de produção. Testes de revisão desatualizada passaram a exigir bloqueio até resolução explícita; mocks são resetados para evitar respostas pendentes contaminando outros testes.

### IWrite invariants

Sem findings pendentes nas superfícies afetadas. `draftScope` é um namespace opaco calculado pelo backend e não é aceito como autoridade. Sessão e acesso continuam validados no servidor; a reconciliação de cache não foi relaxada. A requisição pendente preserva payload, origem, revisão e `operationId`; texto novo durante um save permanece pendente e impede restauração de histórico que o perderia. Snapshots locais usam chaves distintas para não apagar uma nova edição de outra aba. Limpeza não ocorre como efeito colateral de resposta `/me` cancelada nem de anúncio opaco atrasado que poderia apagar trabalho novo da conta B. Conteúdo local não entra em analytics, auditoria ou logs; não há mudança de schema.

Limites conhecidos são explícitos: armazenamento local sem criptografia, retenção de sete dias desde a atualização, quotas e possível remoção pelo navegador, limpeza por logout/sessão inválida observada e necessidade de rede para reautorizar a recuperação.
