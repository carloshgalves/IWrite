# #355 — seleção e navegação de cenas (continuação local)

13/11/2026. Branch `agent/orchestrate/issue-355`, checkpoint/HEAD
`20088c585a8609706aa5d9efe4c23974a614f809`, PR existente [#383](https://github.com/carloshgalves/IWrite/pull/383).
Esta evidência descreve o **diff local sem commit** sobre esse checkpoint, não valida
o commit isolado nem conclui a Issue. Sem commit, push, escrita no tracker, merge ou deploy.
Não foi invocado `orchestrate` nem alterado seu estado.

## Contrato e trabalho identificado

Lidos AGENTS, CONTEXT, arquitetura, ADRs, regras de qualidade/CI, #355 e comentários,
parent #343 e comentários, PR #383 e o checkpoint
`issue-355-writing-controls.md`. Skills aplicadas: `implement`, `tdd`,
`frontend-a11y` e `iwrite-review`.

Os controles editoriais de escrita já existiam e foram preservados. A seleção de
cenas ainda usava cores fixas e o restante da #355 incluía histórico/revisões,
outros estados/painéis e validação integrada/visual. Esta fatia aplica os tokens
existentes à árvore de seções/capítulos/cenas, ações, formulários estruturais,
preview de arraste e loading/empty/error locais do outline. Mantém os mesmos
breakpoints e disposição de painéis do workspace; ações internas permitem reflow.
Não acrescenta histórico nem muda endpoints, payloads, capabilities ou regras de escrita.

A árvore tem nome acessível e região de scroll focalizável, seleção com
`aria-current`, foco visível, alturas de controles por token e movimento reduzido.
Os handlers e sensores de seleção/reordenação continuam existentes; testes unitários
não comprovam arraste, teclado nativo, layout ou contraste no navegador.

## Findings corrigidos com RED/GREEN

- **Medium — desmontagem da árvore no modo foco:** perdia texto estrutural não
  submetido, capítulos recolhidos e scroll. O teste falhou porque o input saía do
  DOM; a árvore agora fica montada e oculta, fora da apresentação e da árvore de
  acessibilidade durante o foco. O editor mantém sua identidade.
- **Medium — refetch reabria o capítulo selecionado:** uma nova projeção de
  contagem reabria ancestrais recolhidos manualmente. O teste espera a nova
  projeção visível antes de verificar o recolhimento. A expansão automática agora
  acompanha mudança de seleção ou de localização na estrutura, em vez de cada refetch.
- **Medium — revelação inicial com árvore oculta:** durante a correção do foco,
  reproduzida a ausência de revelação quando o outline carregava oculto. A árvore
  recebe sua visibilidade para repetir a revelação ao sair do foco; uma cena já
  revelada não toma novamente o scroll manual.

Os testes com TipTap real, árvore real, draft store e restauração de scroll
passaram sem alterar a persistência: refetch mantém range/cursor/foco/scroll e
rascunho estrutural; troca A → B cancela o debounce de A, não grava em B e mantém
o rascunho de A. Ao retornar, a recuperação continua **explícita**, após a projeção
de acesso, com scroll da cena restaurado. Não foi criada persistência de cursor
entre instâncias/cenas, nem recuperação automática de texto pendente.

## Validação realmente executada

Node local `v22.23.4`, dependências já instaladas. Comandos a partir da raiz,
salvo indicação. Logs locais ignorados em `target/issue-355/navigation-*.log`.

| Verificação | Resultado / exit |
| --- | --- |
| RED da linha de cena: seleção/foco editorial e reflow | 2 falhas, 3 passes / 1 (`navigation-red.log`) |
| GREEN da linha | 5 passes / 0 (`navigation-green.log`) |
| RED de preservação no foco | Falha pela desmontagem / 1 (`navigation-state-red.log`) |
| RED de refetch aguardando nova contagem | Falha pelo capítulo reaberto / 1 (`navigation-refetch-red.log`) |
| GREEN das duas regressões de estado | 2 passes / 0 (`navigation-state-green.log`) |
| RED de revelação após árvore inicialmente oculta | Falha por scroll zero / 1 (`navigation-hidden-red.log`) |
| GREEN de visibilidade/seleção | 5 passes / 0 (`navigation-hidden-green.log`) |
| Regressões finais de outline, workspace e scenes | **317 passes / 28 arquivos**, exit 0 (`navigation-final-tests.log`) |
| ESLint da árvore e arquivos de workspace alterados | exit 0 (`navigation-lint.log`) |
| TypeScript de produção + fixture do checkpoint | exit 0 (`navigation-production-types.log`) |
| TypeScript integral, incluindo testes | exit 2: os dois erros já documentados no checkpoint (`navigation-types.log`) |
| `npm run build` em `web/` | exit 0 (`navigation-build.log`) |
| `git diff --check` | exit 0 |
| CI | **CI_NOT_RUN** para o diff sem commit; sem run atribuído a estas alterações |
| Docker/PostgreSQL/Playwright | **NOT_RUN** nesta continuação; nenhuma tentativa de contornar o sandbox |

```sh
PATH=/home/usuario/.nvm/versions/node/v22.23.4/bin:$PATH \
  web/node_modules/.bin/vitest run --root web --maxWorkers=2 \
  web/src/features/outline web/src/features/workspace web/src/features/scenes

# Em web/, com o mesmo Node no PATH:
./node_modules/.bin/eslint src/features/outline/components \
  src/features/workspace/components/book-workspace.tsx \
  src/features/workspace/components/book-workspace.test.tsx \
  src/features/workspace/components/scene-navigation-writing.test.tsx \
  src/features/workspace/components/workspace-local-placeholder.tsx
./node_modules/.bin/tsc --noEmit --incremental false
npm run build

# Da raiz; configuração local já existente, que exclui testes:
web/node_modules/.bin/tsc --project target/issue-355/tsconfig.check.json
git diff --check
```

Erros integrais herdados: `catalog/draft-choices.test.tsx:7` (cast incompleto de
`CatalogDraft`) e `workspace/components/book-workspace.test.tsx:364` (`exact`
não pertence a `ByRoleOptions`; a linha original era 341 e apenas se deslocou).
O build PASS e a tipagem de produção não anulam essa falha da tipagem integral.
Não foram executadas a suíte completa com cobertura ou validações backend.
Nenhum recurso Docker foi criado, usado ou removido por esta continuação.

## Revisão local e limites

Revisão própria pelos três eixos de `iwrite-review`, sem delegação e **sem alegar
revisão independente**:

- **Spec:** a fatia de navegação foi mantida; os controles de escrita não foram
  reimplementados. Os aceites globais da #355 continuam parciais.
- **Engineering:** findings de estado acima corrigidos e cobertos; sem finding
  adicional confirmado no diff. Testes de preservação usam TipTap real e aguardam
  a projeção observável, sem substituir o editor por um mock. As asserções antigas
  de remoção da árvore no foco foram atualizadas para ausência de visibilidade.
- **IWrite invariants:** sem finding adicional confirmado. Backend e fluxo de
  persistência não foram alterados: revisão otimista, idempotência, guard de cena,
  draftScope, revogação e sessão mantêm seus contratos e regressões unitárias.
  Isso não equivale a comprovação integrada de autorização/concorrência no servidor.

## Arquivos desta continuação

Em `web/src/features/outline/components/`:
`chapter-item.tsx`, `collapse-chevron-button.tsx`, `inline-create-form.tsx`,
`outline-drag-overlay.tsx`, `outline-sidebar-parts.tsx`, `outline-sidebar.tsx`,
`scene-row.tsx`, `section-item.tsx`, `outline-selected-scene.test.tsx`,
`scene-row.test.tsx`.

Em `web/src/features/workspace/components/`:
`book-workspace.tsx`, `workspace-local-placeholder.tsx`, `book-workspace.test.tsx`
e o novo `scene-navigation-writing.test.tsx`. Mais este documento de evidência.

## Trabalho restante

- Aplicação editorial ao histórico/revisões, com preview, seleção e estados de
  restauração, preservando as decisões explícitas sobre texto pendente.
- Demais superfícies de cena ainda com estilos fixos: estado sem seleção,
  metadados/planejamento, análise e recuperação/conflito. Confirmar a divisão de
  escopo com as demais entregas da #343 antes de ampliar esta fatia.
- Revisão independente do diff e QA humano com screenshots sintéticos, inclusive
  zoom **real** de 200%, árvore longa, controles estruturais e larguras reduzidas.
- Validação externa autorizada de navegador/sessão, autosave integrado,
  recuperação/exportação e escrita longa para o novo diff. O relato do operador
  de Playwright 5/5 no host pertence somente à fixture e ao checkpoint `20088c5`.
- Corrigir a tipagem integral herdada e executar os gates pertinentes de CI e
  cobertura antes da integração. Merge, release e encerramento da Issue seguem
  pendentes de decisão humana.

## Publicação posterior ao registro local — 13/11/2026

O documento acima descreve corretamente as condições **no momento da execução local**:
o HEAD ainda era `20088c585a8609706aa5d9efe4c23974a614f809` e o diff ainda não estava
commitado. Posteriormente, o mantenedor verificou a lista exata de 15 arquivos,
executou `git diff --cached --check`, criou o commit
`7c6ed01764c589acbc7b7d85ca62fd869f687e53` e publicou-o na branch
`agent/orchestrate/issue-355`, que é a fonte da [Draft PR #383](https://github.com/carloshgalves/IWrite/pull/383).
Essa atualização do relatório é **documental** e não implica reexecução das suítes
na nova revisão, aprovação visual ou homologação da Issue #355.

### Revisão estática externa à execução inicial

A revisão independente do diff publicado comparou os componentes alterados ao
checkpoint `20088c5`: preservação do componente `OutlineSidebar` ao entrar em foco,
controle de expansão baseado no caminho selecionado e vinculação de revelação à
visibilidade da árvore. Nenhum defeito funcional adicional foi confirmado por
inspeção estática. A afirmação de “sem commit/push” no cabeçalho precisava ser
contextualizada por este adendo. Permanecem pendentes os testes reais de browser
para **esta** segunda fatia, revisão visual de 200% e validação integrada; os
317 testes são evidência da execução local anterior descrita acima, não foram
reexecutados durante esta revisão documental.
