# #355 — fatia local de controles de escrita

13/11/2026. Branch `agent/orchestrate/issue-355`; base, `origin/master` local e HEAD: `3ed117cabc391ee36f418170c4400ded7221cd8a`. Alterações sem commit, push ou PR. **Não conclui a #355.**

## Contrato e escopo

Lidos #355 e comentários, parent #343, coordenação #338, dependência #350 (concluída), AGENTS, CONTEXT, arquitetura, ADRs de editor/concorrência e regras de qualidade/CI. Skills aplicadas: `implement`, `tdd`, `frontend-a11y` e `iwrite-review`.

A única fatia implementada aplica tokens Editorial ao cabeçalho, controles de foco, superfície de escrita, barra TipTap e indicadores de salvamento. A barra permite reflow das ações e mantém overflow controlado da formatação; o indicador de erro deixa de ser truncado. Negrito/itálico têm nomes acessíveis e os controles de formatação expõem estado pressionado. `useEditorState` observa seleção e disponibilidade de desfazer/refazer somente dentro da barra, sem reidratar o documento nem emitir alterações de conteúdo.

As chaves do editor, callbacks de preservação da seleção, fonte/tamanho/entrelinha do manuscrito, dono do scroll e máquina de persistência permanecem os existentes. Os indicadores apresentam o estado recebido do pai. Não há mudança em backend, capabilities, revisão otimista, idempotência, recuperação, exportação ou contratos de dados. A fixture visual não é prova desses contratos.

Seleção de cenas, painel de histórico/revisões e demais superfícies da #355 ficam para próximas fatias. Não foi criado ticket nem alterado o tracker.

## Evidência local

Logs sanitizados estão em `target/issue-355/`, ignorado pelo Git, **dentro desta worktree**. A pasta solicitada `/home/usuario/Projetos/GitHub/IWrite/target/model-orchestration/issue-355` está fora das raízes graváveis do sandbox; não foi escrita. Node 22.23.4 foi usado do NVM local. Dependências do lockfile foram instaladas com `npm ci --offline --cache /tmp/iwrite-355-npm-cache --ignore-scripts --no-audit --no-fund` (exit 0), usando uma cópia temporária do cache existente. Nenhum download pago ou alteração no cache original.

| Verificação | Resultado observado |
| --- | --- |
| RED de nomes/estado acessível da barra | 3 falhas, 6 passes, exit 1 (`tdd-red.log`) |
| GREEN da barra | 9 passes, exit 0 (`tdd-green.log`) |
| RED com TipTap real: mover cursor de negrito para texto comum sem editar | estado pressionado ficou desatualizado; 1 falha, 8 ignorados, exit 1 (`selection-red.log`) |
| GREEN com TipTap real + barra | 18 passes, exit 0; seleção muda estado sem `onChange` (`selection-green.log`) |
| Regressões finais focadas | **94 passes / 8 arquivos**, exit 0 (`focused-final.log`): autosave, troca de cena, erro/conflito, recovery, restore, cursor, read-only, scroll, Tab e controles |
| ESLint dos arquivos TS/TSX alterados | exit 0 (`lint-final.log`) |
| Tipagem de produção + fixture/E2E novo | exit 0 (`types-scoped.log`), configuração em `target/issue-355/tsconfig.check.json` |
| Tipagem integral do projeto | exit 2 (`types.log`): erros em arquivos preexistentes e não alterados `catalog/draft-choices.test.tsx:7` (cast incompleto de `CatalogDraft`) e `workspace/components/book-workspace.test.tsx:341` (`exact` em query RTL) |
| Compilação Tailwind do CSS real | exit 0 (`css.log`); classes dos tokens, raio da barra, fonte editorial e altura de controles geradas |
| Playwright focado | **BLOCKED_ENVIRONMENT / NOT_RUN**, processo exit 1: sandbox rejeita localhost com `connect EPERM 127.0.0.1:3100` (`browser.log`); nenhum teste de navegador executou |
| `git diff --check` | exit 0 |
| CI | **CI_NOT_RUN**; sem PR, run URL, runner ou steps para inspecionar; nenhuma causa financeira inferida |

Comando final de regressão, a partir da raiz, com o binário Node no PATH:

```sh
web/node_modules/.bin/vitest run --root web \
  web/src/features/scenes/components/scene-content-save-toolbar.test.tsx \
  web/src/features/scenes/components/scene-content-scroll.test.tsx \
  web/src/features/scenes/components/scene-editor-save.test.tsx \
  web/src/features/scenes/components/scene-editor-recovery.test.tsx \
  web/src/features/scenes/components/scene-editor-restore.test.tsx \
  web/src/features/scenes/editor/tiptap-editor.test.tsx \
  web/src/features/scenes/editor/tiptap-editor-editable.test.tsx \
  web/src/features/scenes/editor/tab-keymap.test.ts
```

Outros comandos: `web/node_modules/.bin/tsc --project target/issue-355/tsconfig.check.json`; em `web/`, `./node_modules/.bin/tsc --noEmit --incremental false`, `./node_modules/.bin/tailwindcss -c tailwind.config.ts -i src/app/globals.css -o ../target/issue-355/editorial.css` e ESLint nos arquivos alterados. Tentativa de navegador em `web/`: `DEBUG=pw:webserver E2E_BROWSER_EXECUTABLE=/opt/google/chrome/chrome ./node_modules/.bin/playwright test --config playwright.editor.config.ts --output ../target/issue-355/playwright`.

Não foram executados build, suites completas, testes de banco ou stack integrada, conforme o escopo autorizado. Nenhum recurso Docker foi criado, usado ou removido.

## Revisão independente e pendências

Revisão somente leitura por agente independente, seguida de nova revisão após correções:

- **Spec:** nenhum finding no escopo delimitado; os aceites completos da #355 continuam pendentes.
- **Engineering:** dois findings médios da fixture corrigidos: altura inline para não depender de classe fora do scan Tailwind e assertion de scroll não zero; teclado usa ação habilitada e Tab real, em vez de tentar focar Refazer desabilitado. Nova revisão sem findings acionáveis.
- **IWrite invariants:** nenhum finding; identidade do editor, autoridade do backend, persistência e handlers de seleção preservados. A regressão com TipTap real cobre a atualização da barra ao mover a seleção sem mutação do manuscrito.

A fixture nova prepara cinco cenários de navegador (seleção/scroll/foco e larguras 1440/820/410/320), mas **não foi executada**. Reflow real, escrita longa no navegador, sessão integrada, zoom real 200%, exportação e screenshots sintéticos com revisão humana permanecem **NOT_RUN**. Largura reduzida não equivale a prova de zoom real. CI local e suite de componentes não substituem esses gates nem autorizam release. Merge/deploy/encerramento da Issue permanecem fora desta entrega.
