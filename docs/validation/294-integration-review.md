# Revisão da integração #294 / #282

Datas: 26–27/10/2026 (America/Fortaleza). PR: [#294](https://github.com/carloshgalves/IWrite/pull/294). Spec: [#278](https://github.com/carloshgalves/IWrite/issues/278), no piloto [#274](https://github.com/carloshgalves/IWrite/issues/274). Dependência integrada: [#282](https://github.com/carloshgalves/IWrite/pull/282), implementação da [#275](https://github.com/carloshgalves/IWrite/issues/275).

Ponto fixo da revisão: `104155ab5f05a2675657d3c3500b366398a263f1`, comparado com `master@43607aff10d677b83638be93df92b19d0c3529d0`. O merge tem como primeiro pai a implementação `453d84b`; o diff próprio da feature tinha 27 arquivos. A revisão anterior no GitHub era estática: os testes de [278-draft-recovery.md](278-draft-recovery.md) precedem essa integração.

## Spec

Sem findings de desvio de escopo pendentes. O recorte permanece o da #278: texto pendente por conta/workspace/cena, revisão de origem, confirmação do backend, recuperação reautorizada, idempotência e escolha explícita em conflitos. Não há expansão para PWA, autenticação offline ou colaboração. O cadastro preserva `invitationToken` na entrada e `draftScope` na resposta; o mesmo namespace é retornado pelo login e por `/me`. `draftScope` continua sendo apenas um namespace derivado no servidor; não autoriza uma requisição.

A validação de cadastro agora também exercita criação de cena, offline/F5/recuperação, confirmação de save e limpeza no logout sob uma conta admitida por convite, verificando a estabilidade de `draftScope` no cadastro, `/me` e novo login.

## Engineering

**Medium — corrigido: seed de convites não executava.** Em [`tools/seed-beta-e2e.sql:6`](../../tools/seed-beta-e2e.sql#L6), o bloco `DO $ ... $;` da #282 tinha delimitadores inválidos. O passo negativo do workflow E2E falhava por sintaxe, não pela proteção do banco de destino, e o passo positivo também não podia preparar convites. A correção mínima restaura `$$`.

Evidência red → green em PostgreSQL 16 novo por execução: antes, `syntax error at or near "$"`; depois, a execução fora de `iwrite_e2e` produz a exceção esperada sem abrir inscrições nem criar grants, e a execução em `iwrite_e2e` cria três grants não consumidos, com hash de 64 caracteres e expiração futura. O teste usa a V39 real e uma tabela `users` mínima para sua FK; a migração completa é validada separadamente pela suíte backend. O workflow já contém o controle negativo que detecta essa regressão.

No E2E estendido de cadastro, uma execução Edge também revelou uma sincronização ausente no próprio teste: o editor já estava visível, mas a URL ainda não continha `sceneId`. O reload voltava ao workspace sem cena selecionada e a espera pela recuperação expirava. O teste agora aguarda explicitamente a URL da cena antes de capturá-la e desconectar. Não foi alterado código de produto para esse caso.

## IWrite invariants

**High — corrigido: respostas negadas de uma sessão encerrada apagavam rascunhos novos.** Dois caminhos compartilhavam a falha de ownership assíncrono:

- [`QueryProvider:48`](../../web/src/components/providers/query-provider.tsx#L48): uma mutation iniciada em A podia entregar `401` depois do login B. O handler global encerrava B e chamava `clearDrafts`, apagando seu texto pendente. Agora consulta a geração existente antes de tratar expiração; uma mutation antiga rejeitada também não reseta as queries da nova sessão. A limpeza de respostas bem-sucedidas obsoletas permanece coberta.
- [`SceneEditor.saveSceneContent:644`](../../web/src/features/scenes/components/scene-editor.tsx#L644): após logout/login na mesma conta, um `401/403/404` atrasado apagava todas as cópias da cena, incluindo texto digitado na nova sessão. O caminho de erro e a reconciliação final agora respeitam o epoch capturado pela requisição, como o caminho de sucesso já fazia.

Evidência red → green: um teste de comportamento com `QueryProvider` real e login B perdeu o rascunho de B; três testes do editor perderam a cópia nova após logout/relogin. Todos falharam com lista de rascunhos vazia antes da correção. Depois, preservam a cópia nova e a sessão/UI correspondente. Controles de expiração atual, logout, respostas obsoletas bem-sucedidas, troca de conta, autosave, revisão e restauração continuam na suíte focada.

**Medium — corrigido: login/cadastro apagavam o cache da nova biblioteca.** O `onSettled` global considerava a mutation de autenticação obsoleta depois que seu próprio `applyNewSession` avançava a geração. Se a biblioteca carregasse antes desse callback, seus dados eram resetados sem novo fetch. Em [`session.ts`](../../web/src/features/auth/session.ts), login e cadastro agora declaram `establishesSession`; o handler global reconhece que essas mutations já reconciliaram a identidade e não contêm uma projeção antiga de domínio a purgar.

O primeiro Edge terminou com 15/16 aprovados: o cenário entre abas parou antes de abrir a segunda aba, na biblioteca ainda carregando após login. A investigação reproduziu deterministicamente, tanto no login quanto no cadastro, a perda de uma query da nova identidade carregada durante a navegação. Ambos os testes ficaram vermelhos com cache `undefined` e verdes após a correção. Os artifacts iniciais foram preservados separadamente; os navegadores foram repetidos sobre o build corrigido.

## Validação desta continuação

Ambiente: Java 21.0.12.1, Node 22.22.1, PostgreSQL 16.14 e Edge 156.0.4314.50. Backend/frontend executados em processos locais exclusivos; não se declara validação das imagens Docker da aplicação.

Scripts e logs reproduzíveis locais: `target/validation-294/` (ignorado pelo Git). Somente identidades e manuscritos sintéticos. Dependências frontend reinstaladas com `npm ci` a partir do lockfile integrado; o diretório anterior ainda continha versões anteriores de React Query e PostCSS.

| Verificação | Resultado |
|---|---|
| TDD de sessão/cache/guard | PASS: 46 testes / 3 arquivos, incluindo as duas regressões de autenticação |
| TDD de editor/save/restauração | PASS: 56 testes / 3 arquivos |
| Seed SQL: banco recusado e banco E2E | PASS: falha esperada sem mutação; três convites válidos |
| Suíte frontend completa | PASS: 517 testes / 55 arquivos; 89,26% de linhas |
| Lint | PASS |
| Build de produção | PASS: build, lint integrado e TypeScript |
| Backend focado e package | PASS: 178 testes, zero falhas/erros/skips, PostgreSQL 16.14 novo; cleanup confirmado |
| Tentativa anterior de suíte backend completa | INTERROMPIDA: 999 testes / 115 classes concluídos sem falha registrada; não é PASS da suíte completa |
| Playwright Chromium (build final) | PASS: 16/16, sem retries |
| Playwright Edge (teste de URL sincronizado) | PASS: 16/16, sem retries; cleanup confirmado |
| Cadastro Chromium após sincronizar URL | PASS: 3/3, incluindo setup, em stack nova; cleanup confirmado |
| Diff e teardown final | PASS: `git diff --check`; nenhum container/volume de validação, processo Java/navegador ou listener nas portas 13001/18086 restante |

O backend focado abrange autenticação e tenant efetivo, cadastro e rollback, admissão/V39, ownership concorrente de sessão, save idempotente, telemetria do save, concorrência de conteúdo e isolamento da hierarquia do manuscrito. A execução completa anterior foi interrompida com o ambiente; ao retomar, não havia processos, containers ou volumes dessa execução.

Uma execução encadeada de navegadores terminou por sinal `143`, antes do resultado final do Edge; não foi contada como PASS. O único container remanescente foi identificado pela label exata da execução e removido; processos e portas próprios já estavam encerrados. A execução Edge independente acima utilizou outro banco novo e concluiu os 16 testes. As tentativas e seus artifacts foram preservados separadamente.

Cada execução de banco cria seu próprio PostgreSQL 16 com porta efêmera quando necessária, armazenamento `tmpfs`, label exclusiva e trap de cleanup registrado antes da criação. Não utiliza banco, container, volume ou Compose preexistente. O script verifica a ausência dos containers/volumes da execução ao terminar. Os testes de navegador usam processos próprios de backend/frontend, senhas efêmeras e banco novo por navegador.

A inspeção das capturas do Edge confirmou o aviso de texto apenas no dispositivo, a comparação em campos separados e a escolha explícita antes de substituir a revisão. Sem outros findings confirmados pendentes nos três eixos, no recorte revisado.

Não houve merge ou deploy. Esta revisão técnica não substitui QA humano pós-deploy (#276), restore/rollback (#279/#85) ou aprovação do piloto (#274).

## Continuação após a integração da #298 — 27/10/2026

Worktree inicialmente limpa, `HEAD` e branch remota em `52b64d1608f17c9fc44cf1c4dc20134882174bd8`, divergência `0/0` após fetch. Merge **sem squash**, sem conflitos, reset ou force-push: `c0a6bad1f6b68330c5d752244c194e56a485e2ba`, pais `52b64d1` e `origin/master@3a455a85c44024f88ba506b848aafac467fa9d68` (#298 integrada).

O delta trazido da master tem 44 arquivos de ferramentas/documentação de agentes. `git diff 52b64d1 c0a6bad -- src web tools .github pom.xml` é vazio. A implementação da #278 e as correções anteriores foram preservadas. Os 517/178 testes e E2E registrados acima são histórico; os resultados abaixo foram novamente executados sobre o merge, antes deste checkpoint de testes/documentação. O **SHA publicado, a execução E2E posterior ao checkpoint, os checks e o parecer atual ficam registrados na PR #294**; não se atribui automaticamente evidência de outro SHA ao HEAD final.

### Impacto reconciliado com o diff

| Superfície e fluxo verificado | Estado e prova nesta continuação |
|---|---|
| Login/cadastro/`me` → `AuthSessionService` → `SessionGuard` | COVERED: namespace opaco derivado de usuário + tenant; `invitationToken` de entrada e `draftScope` de saída preservados. Autenticação e resolução de tenant na seleção backend. Namespace não é autoridade. |
| Troca A/B, logout/revogação → geração de mutations/epoch local → limpeza de cache e rascunhos | COVERED: testes com QueryProvider real, guard/reconciliação e controles negativos de respostas atrasadas. UI protegida continua oculta durante revalidação. |
| Editor → armazenamento síncrono → reload → acesso à cena → recuperação | COVERED: escopo conta/workspace/livro/cena, retenção/quota, cópias distintas entre abas, falha 500 e recuperação. Nenhuma fila offline/PWA adicionada. |
| Autosave/manual → SceneService → autorização sob lock → revisão/fingerprint/ledger/histórico | COVERED: seleção backend, testes de editor e E2E de resposta perdida, conflito explícito, restauração e exportação Markdown. Retry conserva requisição imutável. |
| Cadastro → admissão transacional → V39 | COVERED: upgrade V38→V39 com dados legados, constraints, rollback e registro; seed aceito só em banco E2E. Nenhuma migration nova na #278 nem nesta integração. |
| Skills/bridges → ferramentas de orquestração da master | COVERED: 40 testes Python e validador de 25 skills/bridges; controle negativo do gate de evidência. Execução real de providers/quotas não foi exercitada (UNVERIFIED). |
| Release, imagens da aplicação, scan de segurança, backup/restore e ambiente implantado | UNVERIFIED nesta continuação. Os testes usam processos locais, não validam imagens/produção. Gates #274/#276/#279/#85 continuam separados; não houve deploy. |

Não há passo novo irreversível de schema ou necessidade nova de rollback causada pelo merge. O contrato existente de armazenamento local sem criptografia, retenção de sete dias, quota e limpeza permanece em `docs/draft-recovery.md`. Não foi feita auditoria completa de callers MCP/IA nem da suíte backend inteira; não se declara cobertura dessas superfícies por associação.

### Execuções e resultados anteriores ao checkpoint

Scripts, comandos e logs locais: `target/validation-294-master/` (ignorado pelo Git), separados das evidências anteriores em `target/validation-294/`. Java 21.0.12.1, Node 22.22.1, PostgreSQL 16.14, Edge 156.0.4314.50; somente identidades/conteúdo sintéticos.

| Verificação real | Exit code e resultado |
|---|---|
| `python3 -m unittest discover -s scripts/agents -p 'test_*.py'`, com `PYTHONDONTWRITEBYTECODE=1` na rechecagem | 0; 40 testes, inclusive após restaurar o controle negativo |
| `node .agents/validate-skills.mjs` | 0; 25 skills / 25 bridges |
| `npm --prefix web test -- --maxWorkers=1 --reporter=dot`, execução final com loopback permitido e `NODE_OPTIONS=--max-old-space-size=384` | 0; 517/517, 55 arquivos, 89,26% de linhas (`frontend-restored.log`) |
| `npm --prefix web run lint` | 0 |
| Build com `BACKEND_ORIGIN=http://127.0.0.1:18086 CIRCLE_NODE_TOTAL=2 NODE_OPTIONS=--max-old-space-size=512 npm --prefix web run build` | 0; produção, lint integrado e TypeScript |
| Maven `package`, seleção abaixo, PostgreSQL novo | 0; 178 testes, zero falhas/erros/skips, cleanup confirmado |
| Seed beta: banco errado e banco E2E, PostgreSQL novo | 0; recusa antes de mutação e três grants sintéticos válidos, cleanup confirmado |
| Chromium completo após sincronizar o teste de troca A/B | 0; 16/16, sem retries, cleanup confirmado |
| Edge completo antes de ajustar o prazo da entrada inicial | 1; 15/16. NÃO é PASS. Falha na biblioteca inicial, antes da abertura da segunda aba. Cleanup confirmado. |
| Diff | 0; `git diff --check`; nenhuma mutação temporária de produto retida |

Seleção Maven: `AuthenticationIntegrationTest,AuthenticatedTenantResolutionIntegrationTest,*Registration*,BetaAdmission*,AuthControllerSessionOwnershipConcurrencyTest,SceneContentServiceIntegrationTest,SceneContentSaveTelemetryIntegrationTest,ManuscriptContentSaveConcurrencyIntegrationTest,ManuscriptHierarchyTenantIsolationIntegrationTest`, com `-o -s .mvn/local-settings.xml -Dmaven.repo.local=/home/carlos/dev/IWrite/.m2/repository -Dspring.test.context.cache.maxSize=2` e limites de heap de 192/384 MiB. Não foi executada novamente a suíte backend inteira.

A primeira tentativa frontend terminou com exit 1: 510 aprovados, um timeout de navegação e seis casos impedidos por `listen EPERM` no sandbox. A rechecagem dos dois arquivos passou 9/9 com loopback permitido; depois a suíte completa passou 517/517, sem alterar produto ou aumentar seus timeouts.

### Regression audit e revisão adversarial

Cada controle temporário teve baseline focada exit 0, negativo exit 1 **pelo motivo pretendido**, restauração e novo exit 0. O JSON dos quatro controles frontend e seus logs ficam no diretório local de validação.

| Garantia enfraquecida temporariamente | Sinal vermelho observado |
|---|---|
| Remover filtro de geração de mutation no handler global de 401 | `401 atrasado de A...`: rascunho de B apagado, lista vazia |
| Remover epoch do erro de save antigo | Três casos `a delayed 401/403/404...`: cópia da nova sessão apagada |
| Remover filtro de escopo da leitura local | `survives a new reader...`: outra conta/workspace recebe a cópia |
| Gerar requisição nova no lugar de repetir a pendente | `500 then reload...`: `operationId` divergente |
| Aceitar PASS da ferramenta sem registros estruturados | `test_exact_pass_is_required`: ausência da exceção esperada |

O seed executado no banco errado também foi um controle negativo real, com verificação de política fechada e zero grants. Não se declara auditoria por mutação de todos os invariantes backend, telemetria e constraints; estes foram exercitados pela seleção de integração, não pelos quatro controles frontend.

**Spec:** nenhum novo desvio confirmado. Escopo #278 preservado, incluindo limites de recuperação e reautorização; release do piloto continua na #274.

**Engineering — Medium, sincronização E2E corrigida:** a ausência de editor em `draft-recovery.e2e.ts` também era verdadeira durante carregamento de sessão. A asserção de limpeza podia ocorrer antes de B ser confirmado; o retorno a A também precisava aguardar o editor real para provar ausência de resíduo. Agora ambas as esperas positivas são explícitas. A tentativa inicial Chromium teve 14/16, incluindo esse falso vermelho; a execução posterior completa passou 16/16. Não houve correção de produto para esse caso.

**Engineering — prazo da entrada inicial corrigido e diagnóstico focado verde:** o teste entre abas falhou antes de abrir a segunda aba, em tentativas Chromium/Edge. Sem outra suíte concorrente, houve uma execução focada 3/3 e uma completa Chromium 16/16, mas o Edge ainda excedeu os cinco segundos iniciais. Instrumentação temporária mediu CSRF + login em 5,079 s, resposta 200 de login e início de GET da biblioteca; registrou somente método/caminho/status/tempo. As duas esperas da entrada inicial agora têm prazo explícito de 20 s, igual ao usado na reconciliação entre abas. O teste completo conserva orçamento de 60 s, sem sleeps/retries ou mudanças de autenticação/cache. A cópia diagnóstica com os prazos corrigidos passou 2/2 no Edge em outra stack nova: GET da biblioteca respondeu 200 em 1,189 s, e a troca entre abas concluiu. A instrumentação e a cópia foram removidas. A suíte completa posterior e sua conclusão pertencem ao registro do HEAD final na PR; não presumir PASS completo desta alteração a partir do resultado focado.

**Engineering — Low, documentação corrigida:** `Architecture.md` ainda dizia V38; agora informa V39, correspondente ao schema real e ao upgrade executado.

**IWrite invariants:** nenhum novo defeito de produto confirmado no recorte inspecionado. Geração/epoch, autoridade do backend, revisão, requisição imutável, privacidade e limpeza continuam preservados. As falhas E2E e suas tentativas permanecem registradas, sem reinterpretá-las como uma suíte verde ou aprovação independente.

Cada execução Docker usa `--rm`, `tmpfs`, label exclusiva, porta efêmera e trap antes da criação. Cleanup só atua no ID/label criado pela própria execução; nenhum banco/container/volume preexistente é alvo de teste ou teardown. A ausência dos recursos é verificada no encerramento, inclusive em falhas. Os resultados do checkpoint publicado e a inspeção de CI, com o respectivo SHA, devem ser consultados na PR #294 antes da decisão humana de merge. QA humano pós-deploy, restore/rollback e aprovação do piloto permanecem pendentes em suas Issues.
