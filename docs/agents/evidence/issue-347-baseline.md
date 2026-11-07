# Baseline visual editorial — #347

Referência de implementação: [#343](https://github.com/carloshgalves/IWrite/issues/343); coordenação da auditoria: [#338](https://github.com/carloshgalves/IWrite/issues/338). Base inspecionada: `851e92f46db2a86e9d4321756ab14c354f97adc1`. Esta é uma linha de base pré-redesign, não aprovação visual, funcional ou de release. A imagem de referência aprovada não está versionada; o contrato textual da #343 prevalece.

## Método e limites

Em 06/11/2026, Chromium headless 153.0.8010.12 executou duas verificações distintas. As imagens sem prefixo `integrado` usam frontend Next em desenvolvimento e respostas de API sintéticas interceptadas no navegador; mutações foram bloqueadas e o marcador de desenvolvimento pode aparecer. Elas não provam autorização ou persistência. As imagens `integrado` usam frontend e backend compilados da base indicada, PostgreSQL 16 e perfil `demo`, em stack Compose isolada, dados sintéticos e sessões reais de teste A/B. O perfil demo não prova o gate de admissão beta. Não foram usados manuscritos, contas ou banco preexistentes.

As imagens em [issue-347](issue-347/) usam prefixos `desktop` (1440×900), `compacto` (820×540) e `refluxo-200-aproximado` (720×450 pixels CSS, sem zoom real) para o fixture interceptado. As imagens `integrado-zoom-200-*` usam **zoom real 200%** configurado pela API de zoom do Chromium: janela de 1440×900, `innerWidth` 720 e `devicePixelRatio` 2 verificados no navegador. As imagens integradas incluem livro, cena, personagens, locais e itens sintéticos; caderno permanece vazio. Carregando e erro de Personagens foram induzidos pelas respostas interceptadas. Zoom 125/150%, Edge, contraste, teclado, reduced motion e revogação continuam **NOT RUN**.

Reprodução, usando Node 22 e dependências do lockfile:

```sh
cd web
npm ci
npx next dev -p 31847 -H 127.0.0.1
# Em outro terminal, com Chromium local compatível:
E2E_BROWSER_EXECUTABLE=/caminho/para/chromium node scripts/editorial-baseline.cjs
```

O script abre a origem local indicada e intercepta requisições com caminho `/api/`; ele não bloqueia outras requisições de rede. É necessário manter o frontend local de teste nesse endereço; não apontá-lo para staging ou produção. A pasta contém apenas imagens sintéticas; URLs, IDs e sessões reais não devem ser acrescentados às evidências.

Reprodução integrada (porta 31848 livre; Docker, Node 22, `npm ci`, `openssl`, `curl` e Chromium instalado):

```sh
cd web
E2E_BROWSER_EXECUTABLE=/caminho/para/chromium bash scripts/editorial-baseline-stack.sh
```

O roteiro cria projeto Compose e banco novos com senhas efêmeras; registra limpeza antes do `up`, executa as capturas e verifica ausência dos containers, volumes e redes do projeto. O navegador usa perfil e extensão temporários para o zoom, eliminados ao final. A porta é vinculada somente a loopback. Nunca usar esta stack como implantação ou com credenciais reais.

## Inventário verificado no código

| Superfície existente | Evidência e estados | Trabalho derivado |
| --- | --- | --- |
| Login, cadastro e campo de convite de admissão | Rotas `/login`, `/register`; formulários e erros em `features/auth`; capturas de entrada | #356 |
| Biblioteca e formulário de livro | `/library`, `BooksList`, `CreateBookForm`; captura vazia | #357 |
| Dashboard pessoal | `/dashboard`, `UserDashboard`; [captura integrada](issue-347/integrado-desktop-dashboard-pessoal.png) | #357 |
| Shell de livro | `BookWorkspace`, oito modos e barra de sessão global; capturado em múltiplas abas | #349 |
| Visão geral de livro | `BookDashboard`, métricas e modal de detalhes; [captura integrada](issue-347/integrado-desktop-overview.png); modal não exercitado | #357 |
| Storyboard e Kanban | Painéis próprios de cenas; capturas integradas com cena sintética, sem exercício de arraste | #353 |
| Cenas, outline e TipTap | `OutlineSidebar`, `SceneEditor`, `TiptapEditor`; [cena preenchida](issue-347/integrado-desktop-cena.png), salva e recarregada. Modo foco e autosave **não exercitados** | #355 |
| Personagens | Lista e ficha populadas em [zoom 200%](issue-347/integrado-zoom-200-personagens.png); vazio, criação, carregando e erro simulados | #350 |
| Localizações e Itens | Painéis, listas e formulários próprios; capturas vazias simuladas e listas integradas populadas | #351 |
| Caderno | `NotebookPanel`, categorias/notas e exportação; captura vazia | #352 |
| Planejamento e histórico | Painéis integrados ao editor: [planejamento](issue-347/integrado-desktop-planejamento.png) e [histórico](issue-347/integrado-desktop-historico.png) capturados. O histórico mostra a lista de versões; a prévia da versão ainda está carregando na imagem | #354, #355 |
| Exportação e estados operacionais | Componentes de exportação, estados de erro/loading e indicador offline existem; apenas botão de exportação e erro/loading de Personagens observados nas capturas | #358 |
| Configurações e convites de colaboração | Não foi identificada rota própria de configurações nem UI de aceite de convite de colaboração nesta inspeção; o convite de admissão é campo do cadastro. Não presumir telas inexistentes | #358 / escopo existente |

As primitivas atuais em `web/src/components/ui` incluem Button, Input, Textarea, TextField, Card, Badge, EmptyState e mensagens de feedback. Modal, tabs e select também aparecem como implementações contextuais; este inventário não implica que existam primitivas globais para todos eles.

## Achados priorizados para o redesign

| Prioridade | Evidência / impacto | Encaminhamento |
| --- | --- | --- |
| P1 | [Personagens em 820×540](issue-347/compacto-personagens-vazio.png) e [zoom real 200%](issue-347/integrado-zoom-200-personagens.png): a faixa das abas comprime/encobre o lado esquerdo e a ação de exportação é cortada à direita; navegação e contexto ficam visualmente prejudicados. As imagens não provam inacessibilidade por teclado. | #349: variante responsiva e prova de foco/overflow. |
| P1 | [Personagens desktop](issue-347/desktop-personagens-vazio.png): duas barras superiores e estética neutra de cartões diferem do shell e da linguagem editorial definidos na #343. A criação atual é inline, como mostra [criação](issue-347/desktop-personagens-criacao.png), não o modal solicitado. | #349 e #350; manter rascunhos e contratos. |
| P2 | O código usa repetidamente cores e estilos diretamente nos componentes: contagem literal aproximada em `web/src`, por ocorrência de classes, inclui `border-zinc-200` 129, `bg-white` 123 e `bg-zinc-50` 79. Não é contagem de componentes únicos nem medição de contraste. | #348: tokens semânticos e migração incremental. |
| P2 | [Lista vazia](issue-347/desktop-personagens-vazio.png) ocupa dois painéis grandes com informação limitada. Trata-se de oportunidade visual observada, não defeito funcional. | #350: rever densidade preservando contexto e estados. |

Sem comparação de screenshot com a referência original e sem teste de teclado ou contraste, não há conclusão sobre equivalência estética ou conformidade de acessibilidade.

## Mapa inicial de tokens

| Papel | Evidência atual | Candidato sem fixar valor |
| --- | --- | --- |
| Canvas / painel / sutil | `body` em globals.css e fundos `bg-white`, `bg-zinc-50/100`, hex em páginas | surface-canvas, surface-panel, surface-subtle |
| Texto / secundário / borda | `text-zinc-950/500/600`, `border-zinc-200/300` | text-primary, text-muted, border-subtle |
| Ação / foco / seleção | variantes de Button, `ring-zinc-*`, seleção de lista | accent-primary, accent-on-primary, focus-ring, selection |
| Feedback | variantes de FeedbackMessage com famílias red, amber e emerald | success, warning, error e seus textos/superfícies acessíveis |
| Estrutura | `rounded-md`, `shadow-sm`, alturas, espaçamentos e `transition` espalhados | radius, shadow, escala de espaços, dimensões, duração e reduced motion |
| Tipografia | títulos e controles em classes utilitárias; TipTap tem superfície própria | serif editorial para identidade/títulos, sans legível para controles; preservar preferência de manuscrito |

`tailwind.config.ts` não define extensões semânticas e `globals.css` não define tema por `data-theme`. O mapa é um ponto de partida para #348, não decisão de valores nem prova de contraste.

## Cobertura dos critérios da #347

| Critério | Situação | Evidência e limite |
| --- | --- | --- |
| Inventário de telas, estados, primitivas e candidatos a tokens | **Comprovado para a baseline; cobertura parcial de estados** | As rotas, modos principais e primitivas foram confrontados com o código e mapeados acima. Estados operacionais e de erro não foram examinados exaustivamente em todas as superfícies; ausência de uma rota identificada não prova que todo fluxo relacionado inexista. |
| Capturas sintéticas em 1440×900, 820×540 e zoom 200%, incluindo vazio, loading e erro | **Comprovado para a baseline; cobertura visual parcial** | Os três formatos foram capturados, inclusive zoom real; estados vazio, loading e erro de Personagens foram capturados com API simulada. Nem todas as telas, estados operacionais ou combinações de viewport foram capturados, em particular editor/histórico em 820×540 e login em zoom real. |
| Testes executados, achados priorizados, mapa de tokens e referência à #338 | **Comprovado no escopo descrito** | Os comandos, resultados, achados e mapa estão neste relatório; a evidência usa dados sintéticos. Não há varredura automatizada completa de privacidade nem garantia de ausência absoluta de informação sensível. |
| Lacunas identificadas sem declarar QA aprovado | **Comprovado** | Limites de ambiente, sessão, dados e estados estão registrados. Teclado, foco, contraste, leitor de tela e movimento reduzido não foram avaliados como auditoria de acessibilidade; QA humano e regressão transversal continuam pendentes. |

Estas lacunas são limites explícitos da baseline entregue e insumos para #338 e #359, não evidência de aprovação de acessibilidade ou de release.

## Validação desta linha de base

- `npm ci` em `web`: exit 0; relatório de instalação apontou 21 vulnerabilidades de dependências (1 baixa, 12 moderadas, 6 altas, 2 críticas); não auditadas ou corrigidas nesta issue.
- `vitest run src/features/workspace/workspace-navigation.test.ts src/features/workspace/components/book-workspace.test.tsx src/features/catalog-draft-regression.test.tsx`: exit 0, 3 arquivos e 70 testes. São testes automatizados existentes, não QA de browser ou prova do backend.
- Script de capturas interceptadas: exit 0, escopo acima. Fluxo integrado: login A, criação sintética, salvar/recarga, histórico e login B com 404 ao acessar livro de A passaram; capturas 1440×900, 820×540 e zoom real 200% passaram. A execução bem-sucedida usou `bash /tmp/iwrite347-stack.sh` (exit 0), com as mesmas imagens, configurações de stack e script de captura documentados acima. A primeira tentativa falhou porque os perfis `demo,beta` são incompatíveis; foi corrigida para `demo`. Uma execução intermediária do wrapper versionado falhou porque esperava a cópia oculta do Storyboard responsivo; o seletor foi corrigido e a execução integrada foi repetida com sucesso, mas o wrapper versionado inteiro não foi reexecutado após essa correção.
- O projeto Compose de teste removeu os próprios containers, volume e rede; a consulta por labels após teardown não encontrou recursos remanescentes. CI **NOT RUN** nesta execução; não se inferiu causa de indisponibilidade.
- QA humano #276, exportação efetiva, revogação, acessibilidade e regressão transversal permanecem pendentes; #359 acompanha a validação transversal. A amostra A/B não é auditoria completa de isolamento.
- Revisão final da entrega: `bash -n web/scripts/editorial-baseline-stack.sh`, `node --check` em cada um dos dois scripts `.cjs` e `docker compose ... config --quiet` com valores sintéticos: exit 0 em cada comando. A revisão independente verificou amostras visuais e os metadados dos 66 PNGs; não identificou chunks textuais ou EXIF, sem realizar OCR integral.
