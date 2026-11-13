# Referências visuais — Issue #350 (Personagens)

Estas referências documentam a apresentação de **Personagens** no Design System Editorial. A especificação funcional é a [Issue #350](https://github.com/carloshgalves/IWrite/issues/350), subordinada à [#343](https://github.com/carloshgalves/IWrite/issues/343). A identidade visual global é definida pelo [mockup Editorial aprovado](../editorial-approved-2026-11-06.webp), os tokens da #348 e o shell da #349.

## Referências aprovadas pelo proprietário em 07/11/2026

### Imagem 1 — inspiração do modal de criação

![Referência externa para o modal de criação de personagem](./modal-criacao-personagem-referencia.webp)

Arquivo: `modal-criacao-personagem-referencia.webp` (captura original enviada pelo proprietário, convertida a WebP sem perda).

- **Usar a organização visual em dois painéis**: contextualização à esquerda e entrada de dados à direita.
- A captura mostra um aplicativo externo em **francês**. Todos os textos da aplicação devem estar em **português brasileiro**; não copiar marca, retrato, textos ilustrativos ou identidade da ferramenta externa.
- O modal real abre apenas mediante a ação **Novo personagem**, mantém foco acessível e rascunho, e só persiste ao confirmar.
- O domínio e a API existentes determinam os campos. **Não criar avatar, geração por IA, tags, novas abas, novos campos, endpoints ou funcionalidades** apenas porque aparecem na imagem. A IA de análise de cenas não integra o beta inicial.

### Imagem 2 — página de Personagens sem modal aberto

![Referência aprovada da página com catálogo e ficha sem modal aberto](./pagina-personagens-sem-modal.webp)

Arquivo: `pagina-personagens-sem-modal.webp` (captura original enviada pelo proprietário, convertida a WebP sem perda).

- Catálogo, pesquisa e ações à **esquerda**; ficha selecionada à **direita**.
- **Vão estreito, consistente e sem terceira coluna/card** entre lista e ficha.
- O botão **Novo personagem** abre o modal inspirado na imagem 1. Não exibir criação permanentemente entre os painéis.
- Personagens, nomes, funções e números são dados ilustrativos. Respeitar conteúdo real, autorizações, rascunhos, seleção, rolagem e contratos existentes.
- Paleta, tipografia, tokens e estados dos controles **continuam os do tema Editorial já mesclado**, não necessariamente as cores exatas das imagens.

## Referência complementar em português da PR #365

![Conceito complementar de modal em português](./modal-novo-personagem-pt.svg)

O mockup `modal-novo-personagem-pt.svg` já estava incorporado à `master` pela PR #365. Ilustra uma alternativa literária contemporânea com papel/noz, iniciais no lugar de fotos e textos em português. **Permanece disponível** e não substitui as duas imagens originais aprovadas acima nem a referência canônica global.

## Precedência e escopo de implementação

1. **Regras e critérios**: #350 e #343; contratos de backend, campos, autorização e acessibilidade existentes prevalecem sobre qualquer mockup.
2. **Identidade global**: Editorial aprovado, #348 e #349.
3. **Composição específica**: imagem 2 define a distribuição da página; imagem 1 inspira exclusivamente o modal; o SVG em português é referência complementar, sem obrigação de replicar recursos não suportados.

A ficha por trás do modal não deve permanecer interativa enquanto ele estiver aberto. As imagens não são dados de produção nem código da aplicação.

**Escopo desta PR documental (#364):** incorporar as duas imagens do usuário e reconciliar este índice com o SVG já mesclado pela #365. **Não modifica o frontend/backend, não implementa nem encerra a #350 e não altera a PR de implementação #367.** A fidelidade visual e o aceite funcional permanecem sujeitos à homologação humana.
