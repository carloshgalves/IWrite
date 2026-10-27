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
