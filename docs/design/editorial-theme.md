# Tema Editorial — tokens e inicialização

O tema padrão é `editorial`, aplicado no `<html data-theme="editorial">`. Os componentes continuam em uma árvore única; o tema altera CSS Custom Properties, não identidade, permissões, dados, validação, sessão ou comportamento do editor.

## Contrato de tokens

- Identidade: `surface-*`, `text-*`, `border-*`, `accent-*`, `focus-ring`, `selection` e estados `success`, `warning` e `error`.
- Estrutura: fontes de identidade/interface, escala de espaços, alturas de controles, raios, sombras e durações de movimento.
- O Tailwind 3 mapeia esses papéis para utilitários semânticos. Componentes compartilhados usam esses utilitários; páginas antigas podem migrar em fatias, sem trocar cores em massa.
- A família serif é para títulos e identidade da interface. O tema não sobrescreve a tipografia escolhida para o texto do manuscrito.
- Fontes da interface: **Literata** (títulos e identidade) e **Figtree** (navegação, campos e botões), escolhidas pelo proprietário. Os arquivos latinos e as licenças OFL ficam em `web/src/app/fonts/`; nada é buscado em servidor externo.
- O texto do manuscrito usa `--font-manuscript`, separada da fonte da interface: trocar o tema não altera a página de escrita.
- Blocos compartilhados: `Icon` (decorativo, sempre ao lado de um nome acessível), `PageHeading` (título da tela) e `SectionCard` (seção com ícone e título). Botões usam formato de pílula; item selecionado usa `surface-selected` com `line-selected`.
- As cores de texto e ação foram escolhidas para contraste em superfícies claras. Bordas sutis são separadores; limites de controles usam borda mais forte, e o foco tem indicador próprio. O CSS respeita `prefers-reduced-motion`.

## Estado e opções futuras de persistência

`ThemeProvider` e `useTheme` oferecem estado em memória e atualizam `data-theme` no elemento raiz sem remontar os filhos. O HTML já inicia com `editorial`, então a primeira renderização não depende de efeito cliente. Nesta fatia não há seletor, armazenamento ou sincronização.

Uma futura escolha de persistência pode avaliar separadamente:

- estado apenas em memória: simples e sem preferência durável;
- `localStorage`: preferência cosmética durável neste navegador, mas lida após hidratação pode causar flash;
- cookie não sensível: permite leitura no servidor/bootstrap e reduz flash, com custo de variar a renderização por preferência;
- API autenticada: pode sincronizar dispositivos, mas requer contrato de conta e resolução de conflito próprios.

A escolha de persistência, sincronização entre dispositivos e UX de mudança de tema permanece para uma issue futura; nada aqui grava preferência ou altera a sessão.

## Base visual aplicada aos catálogos

Personagens foi aprovada pelo proprietário e serve de padrão; Itens e Localizações seguem a mesma linguagem. Dados sintéticos, 1440 × 900: Personagens [antes](./visual-foundation/personagens-antes.png) e [depois](./visual-foundation/personagens-depois.png), [Itens](./visual-foundation/itens-depois.png) e [Localizações](./visual-foundation/localizacoes-depois.png). Planejamento, Storyboard, Kanban, Caderno e a exportação recebem as fontes e os botões, mas ainda não os cartões e títulos novos.

## Cenas

[Cenas](./visual-foundation/cenas-depois.png) usa a mesma seleção clara, títulos em Literata e nomes de status em português (`SCENE_STATUS_LABELS`, `SECTION_TYPE_LABELS`). O amarelo de alerta fica reservado a texto que o servidor ainda não confirmou.

- **Painel da estrutura:** recolhe e expande em 220 ms. O layout muda uma única vez, então o texto quebra e é reancorado uma vez; durante o movimento só há `transform`. Um segundo clique rápido continua da posição atual, e `prefers-reduced-motion` troca na hora.
- **Proteção de sessão:** ao perder o foco, o conteúdo continua sendo escondido de forma síncrona até identidade e autoridade serem confirmadas. No lugar dele aparece uma tela neutra na cor do tema, sem dados de conta ou de livro, que some em 180 ms depois da confirmação. Manter o manuscrito visível nesse intervalo não é compatível com o isolamento entre contas e não foi adotado.

## Entrada, Biblioteca e painéis

[Login](./visual-foundation/login-depois.png), [Biblioteca](./visual-foundation/biblioteca-depois.png), [Minha escrita](./visual-foundation/minha-escrita-depois.png) e [Visão geral](./visual-foundation/visao-geral-depois.png), com dados sintéticos em 1440 px de largura.

- **Marca:** `Brand` é o único desenho da pena com o nome; aparece no login, no cadastro, na barra da conta e no cabeçalho do livro.
- **Biblioteca:** cada livro é um cartão com lombada. "Abrir workspace" é a ação principal; editar e excluir ficam discretos.
- **Painéis:** barras e gráfico usam o marrom da identidade e a linha da meta usa o verde-oliva. Lacunas têm contador escuro quando há cenas e verde quando não há; o amarelo segue reservado ao caso descrito em Cenas.
- **Detalhes da Visão geral:** janela nativa com nome, foco no título, Tab contido, Escape para fechar e devolução do foco. Ela sai da frente enquanto a sessão é conferida, como as demais.

## Prova visual desta fatia

[Biblioteca em 1440 × 900](./issue-348-library-editorial.png) foi capturada no Chromium contra o build local de produção. A sessão e a lista vazia foram fornecidas por fixture sintético de navegador; chamadas de mutação foram bloqueadas. A tela demonstra tokens e primitivas compartilhadas em uma rota real, sem afirmar que os fluxos de API foram validados. A [referência aprovada de Personagens](./editorial-approved-2026-11-06.webp) orienta a linguagem visual; a composição e o modal pertencem à fatia de catálogo, e esta prova não codifica os dados demonstrativos do mockup.

Resultados, comparação antes/depois e limites estão em [evidência da #348](./issue-348-evidence.md).
