# Issue #348 — evidência de revisão e validação

Base: `0028c59` (`master` após PRs #360 e #361). Revisão local de 07/11/2026, antes da PR. A [referência aprovada](./editorial-approved-2026-11-06.webp) orienta cores, superfícies e tipografia.

## Antes e depois

| Antes, baseline #347 | Depois, build da #348 |
| --- | --- |
| [Biblioteca vazia neutra](../agents/evidence/issue-347/desktop-biblioteca-vazia.png) | [Biblioteca vazia Editorial](./issue-348-library-editorial.png) |

Ambas mostram a rota real `/library` em 1440 × 900 com sessão e lista vazia sintéticas. A tela nova troca o canvas neutro por papel creme, os painéis por marfim e os títulos da interface por serif. A ação primária usa o token marrom-noz quando habilitada; a captura registra seu estado desabilitado semântico. A estrutura e os textos reais da Biblioteca foram mantidos.

O mockup aprovado mostra **Personagens**, com lista/ficha, modal aberto e cabeçalho completo. Essas áreas não aparecem na Biblioteca: a composição do catálogo pertence à #350 e o cabeçalho de livro com navegação, contador e exportação pertence à #349. A #348 entrega os tokens e componentes comuns que essas fatias poderão consumir. O mockup também contém dados de demonstração e decoração que não foram codificados.

## Revisão adversarial

Uma leitura independente de todos os arquivos alterados identificou quatro pontos acionáveis; todos foram corrigidos antes da validação final:

- `Select` ainda recebia classes zinc nos formulários de Itens, Caderno e Cenas. Os usos agora preservam apenas tipografia local e deixam cor, borda, foco e disabled para a primitiva.
- A borda de `Button` secundário e do link da Biblioteca usava o separador sutil. Ambos agora usam `border-line-strong` para delimitar controles.
- `Button` secundário e ghost não definiam estado disabled completo. As três variantes agora têm estado disabled coerente e sem hover ativo.
- O teste de `ThemeProvider` só reaplicava o mesmo estado. Agora ele altera efetivamente o atributo raiz e comprova que um rascunho sintético no filho permanece. Há apenas um tema nesta issue; troca entre temas diferentes não foi executada.

Nos eixos de revisão `Spec`, `Engineering` e `IWrite invariants`, não restou finding acionável após essas correções. Não houve mudança de autorização, contratos de dados, mutações, persistência de rascunhos ou ordem de `SessionGuard`/`QueryProvider` na árvore.

## Verificação local no diff corrigido

| Verificação | Resultado | Alcance |
| --- | --- | --- |
| `./node_modules/.bin/vitest run` nos 9 arquivos afetados | exit 0; 141 testes | Provider, Select, sessão, Biblioteca, catálogos, Kanban, Caderno e Cenas |
| `npm test -- --reporter=dot` | exit 0 | Suíte frontend completa com cobertura; loopback permitido para `server.test.mjs` |
| `npm run lint` | exit 0 | ESLint frontend |
| `npm run build` | exit 0 | Next 15, tipos e build de produção |
| `git diff --check` | exit 0 | Espaços e marcadores de conflito no diff |

No Chromium headless contra o **build local de produção**, com interceptação sintética de `/api/auth/me` e `/api/books`, o HTML inicial continha `data-theme="editorial"`; não houve erro de página/console observado durante a carga. Os cinco primeiros passos de Tab alcançaram `Sair`, `Ver minha escrita`, `Título do livro`, `Subtítulo` e `Descrição`, cada qual com `outline: solid` em foco. Com `prefers-reduced-motion: reduce`, a transição calculada de `Input` foi `0,01 ms`. O botão `Sair` desabilitado permaneceu com fundo `rgb(230, 221, 211)` e texto `rgb(99, 87, 79)` sob ponteiro. A Biblioteca não teve overflow horizontal em 1440 nem em 820 pixels CSS. Nenhuma mutação de API foi exercitada.

Contrastes calculados a partir dos pares de tokens: texto principal/canvas `12,80:1`; texto secundário/canvas `6,18:1`; texto sobre ação primária `9,30:1`; texto sobre acento secundário `6,45:1`; foco/painel `6,85:1`; borda forte/painel `3,58:1`; texto disabled/superfície disabled `5,20:1`; sucesso `7,56:1`; aviso `7,10:1`; erro `6,96:1`. Estes pares cobrem os usos semânticos desta fatia; não constituem auditoria WCAG de todas as telas.

Limites: a captura usa APIs sintéticas e não comprova persistência ou autorização de backend. Não foi feita avaliação manual com leitor de tela, teste de zoom real 200% neste diff, nem troca entre temas distintos. A validação de shell e catálogo permanece em #349/#350. Nenhum banco ou recurso Docker foi criado nesta execução; CI ainda não foi executado para a PR.
