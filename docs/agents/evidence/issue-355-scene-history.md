# #355 — histórico e revisões de cenas no padrão Editorial

13/11/2026, worktree `orchestrate-355`, branch `agent/orchestrate/issue-355`.
Base desta continuação: `33e23389982f2afb881008f591fdc2a2a47f08e3`, também HEAD
da [Draft PR #383](https://github.com/carloshgalves/IWrite/pull/383) consultada.
Este documento registra **alterações locais sem commit**, sobre essa base.
Não houve commit, push, alteração de tracker/checkpoints de orquestração, merge
ou deploy. Não foi invocado `orchestrate`, nem houve delegação a subagentes.
**A Issue #355 continua parcialmente entregue.**

## Fontes e escopo

Lidos AGENTS, CONTEXT, arquitetura, ADRs, qualidade, política de CI,
[#355](https://github.com/carloshgalves/IWrite/issues/355) e comentários,
[#343](https://github.com/carloshgalves/IWrite/issues/343) e comentários,
discussão/reviews da PR #383, referência Editorial e as evidências
[dos controles](issue-355-writing-controls.md) e
[da navegação](issue-355-scene-navigation.md).
Skills: `implement`, `tdd`, `frontend-a11y`, `regression-audit`, `iwrite-review`.

As duas fatias anteriores foram preservadas. Esta fatia aplica os tokens já
existentes ao histórico, lista paginada, seleção, prévia e estados de restauração.
O diálogo nativo tem nome/descrição, foco inicial, Escape e retorno ao acionador
com `preventScroll`; lista e prévia são regiões focalizáveis. A versão selecionada
usa `aria-current`; foco, controles, superfícies e alertas usam tokens semânticos.
O painel permite quebra de textos longos e scroll em alturas/larguras reduzidas.
A tipografia do manuscrito e sua instância não mudam por navegar no histórico.

O diálogo suspende sua camada nativa quando algum ancestral fica `hidden` ou
`inert`, seguindo o mecanismo já utilizado pelo catálogo. Reabre somente após a
retirada desses bloqueios, conservando seleção/foco/scroll em testes de componente.
Isso evita que a camada nativa escape da apresentação controlada pelo guard de
sessão; não introduz outra regra de autorização.

Preservados endpoints, payloads, revisão otimista, `operationId` e as escolhas
explícitas `RESTORE`, `SAVE_AND_RESTORE`, `DISCARD_AND_RESTORE`. O backend permanece
responsável por autorizar e criar os snapshots de segurança imutáveis. Não há
alteração Java, SQL, API, tipos de domínio, permissões ou schemas. O frontend
valida o snapshot de conteúdo retornado **antes** de confirmar uma mutation:
ID da cena, revisão inteira segura e não inferior à solicitada, conteúdo
string/null e contagem inteira não negativa. Isso usa o contrato existente;
uma restauração sem mudança de conteúdo pode devolver a mesma revisão.

A restauração aguarda a prévia selecionada disponível. Enquanto a operação está
pendente, seleção e fechamento ficam desabilitados e o estado é anunciado. Uma
resposta que chega após novo conteúdo local não o sobrescreve nem elimina seu
rascunho; informa que é necessário comparar com o servidor. Descarte continua
exigindo escolha explícita e não pode concorrer com save em andamento. Rede,
409 e resposta incompleta não confirmam restauração nem descartam o texto local.

## RED/GREEN e controles negativos

Logs locais sanitizados em `target/issue-355/history-*.log`, ignorados pelo Git,
dentro da worktree. Node `v22.23.4`, dependências já instaladas. Não houve download,
serviço pago, acesso a manuscritos de autores ou mudança de sandbox.

| Verificação | Resultado / exit |
| --- | --- |
| RED do painel: nome/tokens, foco, prévia e escolha pendente | 4 falhas, 2 passes / **1**, `history-panel-red.log` |
| GREEN inicial do painel | 6 passes / **0**, `history-panel-green.log` |
| RED de respostas inválidas, recorte determinístico | 2 falhas, 10 ignorados / **1**, `history-response-red-focused.log` |
| RED de edição recebida durante restore | 1 falha, 13 ignorados / **1**, `history-late-edit-red.log` |
| Baseline GREEN antes dos negativos | 28 passes / 3 arquivos / **0**, `history-baseline.log` |
| Regressão final após restaurar os quatro controles | **339 passes / 29 arquivos / 0**, `history-final-tests.log` |
| `npm run lint` integral em `web/` | **0**, `history-lint.log` |
| TypeScript de produção + testes alterados + fixtures/E2E | **0**, `history-types-scoped.log` |
| TypeScript integral | **2**, os mesmos dois erros herdados; `history-types-full.log` |
| `npm run build` em `web/` | **0**, `history-build.log` |
| Playwright `--list`, novo arquivo | 5 cenários descobertos / **0**, `history-browser-list.log`; **não executa navegador** |
| `git diff --check` | **0** |
| Browser real, sessão/backend integrados e PostgreSQL/Docker | **NOT_RUN** |
| CI deste diff local | **CI_NOT_RUN**; sem commit/run atribuível; nenhuma causa financeira inferida |

A primeira execução ampla de RED com revisão `NaN` entrou em atualizações
repetidas no código anterior e foi interrompida (exit **130**,
`history-response-red.log`). O recorte RED acima foi então executado com término
normal. O caso `NaN` passa na suíte final com a validação de resposta. Um ensaio
intermediário de seleção também revelou a ausência de geometria `Range` no
jsdom: a fixture de teste passou a fornecer os métodos ausentes, como os testes
TipTap já existentes. A suíte final terminou sem erros não tratados. Nenhuma
dessas tentativas intermediárias é contada como PASS.

Cada controle negativo mudou **uma garantia por vez**, executou o teste indicado
e restaurou o arquivo original em `finally`. Todos retornaram exit **1** pelo
comportamento pretendido; nenhum controle permanece no diff:

| Controle temporário | Sinal observado |
| --- | --- |
| Remover validação numérica da revisão recebida | `malformed manual-save response...` falha: ausência do erro esperado, pois o fluxo aceita o save incompleto; `history-negative-revision-validation.log` |
| Remover comparação do conteúdo local após restore | `content arriving locally...` falha: a resposta substitui o texto novo em vez de apresentar a proteção; `history-negative-late-edit.log` |
| Desligar suspensão do diálogo por ancestrais | 2 falhas em `native dialog suspends...`: `open` permanece true sob `hidden` e `inert`; `history-negative-modal-suspension.log` |
| Enviar revisão 0 na restauração | `restore sends the accepted revision...` falha: request recebido com 0, esperado 3; `history-negative-expected-revision.log` |

As provas de componentes mantêm TipTap, QueryClient, armazenamento local e
restauração de scroll reais; somente HTTP e métodos nativos/geométricos ausentes
do jsdom são substituídos. Cobrem paginação/refetch mantendo versão selecionada,
range/cursor, identidade e rascunho; escolha explícita; save seguido de restore
usando a revisão confirmada; no-op; erro de rede/409; respostas inválidas; edição
durante a operação; loading/empty/error e suspensão da apresentação. Os testes
preexistentes de autosave, troca de cena, recovery, sessão/cache e read-only
também passaram na regressão ampliada.

### Comandos reproduzíveis

Com `/home/usuario/.nvm/versions/node/v22.23.4/bin` no `PATH`, a partir da raiz:

```sh
web/node_modules/.bin/vitest run --root web --maxWorkers=2 \
  web/src/features/outline web/src/features/workspace web/src/features/scenes
web/node_modules/.bin/tsc --project target/issue-355/tsconfig.history.json
git diff --check
```

Em `web/`:

```sh
npm run lint
./node_modules/.bin/tsc --noEmit --incremental false
npm run build
./node_modules/.bin/playwright test editorial-history.e2e.ts --config playwright.editor.config.ts --list
```

`tsconfig.history.json` é configuração local ignorada: estende o recorte de
produção já existente (`tsconfig.check.json`), inclui o E2E novo e acrescenta via
`files` os dois testes alterados/novos. Não altera a configuração do produto.
Os erros integrais herdados são `catalog/draft-choices.test.tsx:7` (cast incompleto
para `CatalogDraft`) e `workspace/components/book-workspace.test.tsx:364`
(`exact` em `ByRoleOptions`). Esses arquivos não foram alterados.

## Revisão local e findings

Revisão própria do diff contra `33e2338`, pelos três eixos de `iwrite-review`.
**Não é revisão independente**, nem aprovação visual/humana da PR.

- **Spec:** aplicado Editorial ao histórico sem reimplementar controles ou árvore.
  Paginação/preview e decisões sobre texto pendente preservados. Sem finding
  funcional aberto nesta fatia; aceite integral da #355 ainda parcial.
- **Engineering:** corrigido **Medium**, painel sem nome/gestão de foco e versão
  sem indicação acessível de seleção. Diálogo, regiões e foco têm regressões de
  componente; foco preso pelo navegador nativo e layout real ainda precisam E2E.
  A revisão manteve o scroll externo do painel disponível para evitar clipping
  de mensagens/ações em alturas pequenas. Sem outro finding confirmado no diff.
- **IWrite invariants:** corrigido **High**, resposta incompleta podia confirmar
  save/restore e remover rascunho; a validação ocorre antes de sucesso da mutation.
  Corrigido **High**, callback de conteúdo novo durante restore podia ser
  sobrescrito pela resposta atrasada; agora preserva conteúdo/rascunho e avisa.
  Ambos reproduzidos em RED/GREEN, com controles negativos. Respostas de restore
  para uma cena já abandonada também não escrevem erro/estado da cena corrente.
  Sem finding adicional confirmado; contratos/autorização do servidor não foram
  modificados nem comprovados por mocks HTTP.

## Arquivos desta continuação

- `web/src/features/scenes/components/scene-version-history-panel.tsx`
- `web/src/features/scenes/components/scene-version-history-panel.test.tsx`
- `web/src/features/scenes/components/scene-editor.tsx`
- `web/src/features/scenes/components/scene-history-writing.test.tsx` (novo)
- `web/e2e/editorial-history.e2e.ts` (novo)
- `web/e2e/fixtures/editor-caret/app/history/page.tsx` (novo)
- `web/playwright.editor.config.ts`
- Este documento (novo).

## Limitações e trabalho restante para encerrar #355

- Executar os cinco novos E2E no navegador em ambiente autorizado: foco preso,
  Escape/retorno, seleção longa, scroll e larguras 1440/820/410/320. O arquivo novo
  e a fixture estão preparados; `--list` e typecheck **não** provam sua execução.
  Não repetida tentativa de loopback nem `--retry-blocked`: os registros de #355
  e PR #383 confirmam `BLOCKED_ENVIRONMENT` no sandbox atual. Nada foi contornado.
- Fazer QA humano com screenshots sintéticos, teclado, leitor de tela, contraste,
  movimento reduzido e **zoom real de 200%**. Largura reduzida não equivale a zoom.
  Regressões do navegador da segunda fatia também continuam pendentes.
- Executar sessão/revogação, autosave/restauração com backend, recuperação,
  exportação e escrita longa integrados para o diff final. Backend/DB, E2E real,
  suíte integral com cobertura e testes Docker são **NOT_RUN** nesta continuação.
  Não foi criado, reutilizado ou removido qualquer recurso Docker pelo trabalho.
- Completar as demais superfícies/estados ainda pendentes na #355: cena sem
  seleção, metadados/planejamento, análise e recuperação/conflito, coordenando o
  recorte com outras entregas de #343 antes de ampliá-lo.
- Resolver a tipagem integral herdada, realizar revisão independente do diff
  final e cumprir CI/required checks e revisão visual humana antes da integração.
  Nenhum PASS de checkpoint anterior é adotado como prova de browser do diff novo.
  A PR permanece Draft; merge/deploy/fechamento da Issue exigem os gates próprios.

## Correção isolada do finding de teclado — 14/11/2026

Continuação exclusivamente do [finding da PR #383](https://github.com/carloshgalves/IWrite/pull/383#issuecomment-6870397956).
HEAD preservado em `33e23389982f2afb881008f591fdc2a2a47f08e3`. Não houve
commit, push, merge, deploy, escrita no GitHub, orquestração ou delegação.
As alterações e os backups anteriores foram preservados. Uma cópia adicional
dos oito arquivos locais iniciais, patch e manifestos SHA256 ficou em
`target/issue-355/history-focus-c3l1s42j/`; os logs desta correção usam somente
esse diretório novo. Este adendo não substitui os resultados históricos acima.

### Diagnóstico e correção

O contexto de erro original do host está em
`target/issue-355/playwright-history/editorial-history.e2e.ts-n-23c6c-hanging-its-range-or-scroll/error-context.md`.
O teste aguardava Restaurar habilitado e Fechar focado antes de Shift+Tab. O
botão continuava sem `disabled` durante a falha. A ordem DOM com a prévia pronta
é Fechar → região de versões → 24 botões de versão → região da prévia →
Restaurar. Não há outro controle depois de Restaurar nesse estado; as escolhas
de texto pendente só são montadas após ação explícita.

A lacuna confirmada é a ausência de tratamento das extremidades: o componente
usava apenas `showModal()`, que torna o fundo inerte, para obter também um ciclo
de Tab/Shift+Tab. A [navegação HTML](https://html.spec.whatwg.org/multipage/interaction.html#sequential-focus-navigation)
permite transferir foco aos controles do navegador quando acabam os candidatos;
o [padrão APG de diálogo modal](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/)
descreve o ciclo primeiro/último exigido pelo teste. O destino exato do foco no
host anterior **não foi registrado**: saída para a interface do navegador é
compatível com a evidência e o padrão nativo, não uma medição de `activeElement`
daquele run. Não foi executado navegador para tentar confirmar essa inferência
dentro do sandbox.

O painel agora trata somente Tab nas extremidades, usando `document.activeElement`
e os controles atuais no DOM. Exclui `:disabled`, tabIndex negativo e ancestrais
`hidden`/`inert`. Calcula os destinos a cada evento: antes da prévia pronta o
último destino é a região da prévia; depois é Restaurar; com escolhas pendentes
é Cancelar. Durante restauração, as regiões continuam navegáveis. A navegação
interna e atalhos com Ctrl/Alt/Meta continuam nativos. O foco de destino permite
revelar o controle ao navegar por teclado em telas pequenas.

Não se mudou abertura/suspensão, fechamento por Escape/botão, retorno com
`preventScroll`, TipTap, conteúdo, rascunhos, revisão, payloads, decisões de
restauração ou autoridade do backend. Consultas assíncronas não tomam o foco
de Fechar ao habilitar Restaurar, comprovado com promises controladas.

O E2E conserva as asserções de foco nas duas extremidades e agora também percorre
toda a ordem interna nos dois sentidos com teclado, fecha por Escape, reabre e
fecha por Enter em Fechar. Captura JSON sanitizado de `activeElement`, índice,
tabIndex, disabled, bloqueios, foco do documento e estado `open`/`:modal` em cada
etapa relevante. A captura não move foco nem registra conteúdo textual. Seleção,
identidade e scroll do editor continuam exigidos. Os quatro casos de largura
foram preservados. Essa instrumentação ainda precisa executar no host.

### Validação desta correção

Node local `v22.23.4`; nenhum pacote instalado ou recurso Docker criado/utilizado.
Comandos da raiz, com o Node no PATH, salvo indicação de `web/`:

| Comando / evidência no diretório novo | Resultado / exit |
| --- | --- |
| `vitest run --root web web/src/features/scenes/components/scene-version-history-panel.test.tsx`, antes da correção (`red-focus.log`) | **3 falhas, 10 passes / 1**; o foco permanece em Fechar/Cancelar, sem ciclo da aplicação |
| Mesmo arquivo + `scene-history-writing.test.tsx`, após correção e controles negativos (`final-green.log`) | **27 passes, 2 arquivos / 0**, sem skip |
| Remover temporariamente exclusão de `:disabled` (`negative-disabled.log`) | **2 falhas, 11 passes / 1** |
| Fixar temporariamente último destino em Restaurar (`negative-static-boundary.log`) | **2 falhas, 11 passes / 1** |
| Em `web/`: `npm test -- --maxWorkers=2` (`vitest-full.log`) | **exit 1**: 72 arquivos / 812 testes passaram; `server.test.mjs` falhou no setup com `listen EPERM 127.0.0.1`, 6 testes não executaram e houve 1 erro não tratado |
| Em `web/`: `npm run lint` (`final-lint.log`) | **0**, integral |
| `web/node_modules/.bin/tsc --project target/issue-355/tsconfig.history.json --incremental false` (`final-types.log`) | **0**, produção e recorte de testes/fixture/E2E |
| Em `web/`: Playwright de histórico com `--list` (`browser-list.log`) | **0**, 5 casos descobertos; nenhum navegador executado |
| `git diff --check` | **0** |
| Playwright real, backend/DB, novo build, QA humano e zoom real | **NOT_RUN** nesta correção |
| CI do diff sem commit | **CI_NOT_RUN**, sem run atribuível; nenhuma causa financeira inferida |

Os controles negativos alteraram uma garantia por vez e restauraram o arquivo
em `finally`, com igualdade de bytes verificada. O GREEN final ocorreu depois
da restauração de ambos. jsdom não implementa tabulação nativa nem top layer:
RED/GREEN prova o tratamento da aplicação, não reproduz a interface do Chromium.
A suíte integral **não é PASS** e não estabeleceu o gate de cobertura. Não se
adicionou `skip`, exclusão, timeout maior ou mock de socket; os seis casos ficaram
sem execução porque o hook não abriu loopback. Não foi repetida essa tentativa.

### Revisão adversarial própria

- **Spec:** sem finding acionável no recorte. A assertiva original foi mantida,
  com exigência adicional de ordem interna e reabertura; outras fatias intactas.
- **Engineering:** sem finding acionável após revisão e controles negativos.
  Verificados destinos dinâmicos, carregamento, foco real no componente,
  desabilitação, escolhas condicionais, atalhos e preservação dos testes.
- **IWrite invariants:** sem finding acionável no diff incremental. Nenhuma
  alteração na persistência; regressões reais de TipTap, seleção/scroll,
  restauração segura e rascunhos passaram. Backend integrado não foi comprovado.

Não é revisão independente nem homologação do navegador. O finding está corrigido
no componente, com confirmação no Chromium **pendente**. Para repetir no host,
em `web/`, usando uma saída nova que preserve os artefatos anteriores:

```sh
./node_modules/.bin/playwright test editorial-history.e2e.ts \
  --config playwright.editor.config.ts --workers=1 \
  --output ../target/issue-355/playwright-history-focus-host
```

Esse comando não foi executado nesta sessão. Os controles de foco não usam
`focus()` no E2E para obter o destino esperado após Tab/Shift+Tab. O 4/5 anterior
continua sendo relato do host para o código anterior, nunca PASS deste diff.
