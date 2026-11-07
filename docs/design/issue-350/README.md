# Referências visuais — Issue #350 (Personagens)

Estas imagens foram **anexadas e aprovadas pelo proprietário em 07/11/2026** e são registros fiéis dos prints fornecidos, convertidos para WebP **sem perda de pixels** para versionamento. Não foram geradas ou reinterpretadas nesta entrega.

## 1. Modal de criação — referência complementar (imagem 1)

![Modal de criação de personagem — referência externa](./modal-criacao-personagem-referencia.webp)

Arquivo: `modal-criacao-personagem-referencia.webp`.

- Referência **do componente de criação**: layout amplo, dividido em painel de resumo à esquerda e formulário em seções/abas à direita.
- A captura reproduz uma interface externa (LocalProse) **em francês**. Traduzir TODOS os rótulos e mensagens para **português brasileiro**. **Não copiar** marcas, retrato, textos demonstrativos ou recursos externos.
- Adequar os campos estritamente ao domínio e à API existentes do IWrite. **Não introduzir** geração por IA nem upload de avatar só porque aparecem na inspiração; IA não estará disponível no beta inicial.
- Manter semântica, teclado, foco, rascunho e confirmação conforme #350 e #343.

## 2. Página de Personagens — referência complementar aprovada (imagem 2)

![Página de Personagens sem modal aberto](./pagina-personagens-sem-modal.webp)

Arquivo: `pagina-personagens-sem-modal.webp`.

- Esta é a **composição da página**, **sem** modal de criação aberto: catálogo/busca à esquerda e ficha selecionada à direita, com **vão estreito, consistente e sem coluna vazia** entre os painéis.
- O botão «Novo personagem» nessa tela **abre o modal da referência 1**; não exibir um terceiro card interposto entre catálogo e ficha.
- Nome, personagens e números mostrados na captura são **dados ilustrativos**, não dados a fixar no código.
- Paleta, fontes, tokens semânticos e estados dos controles devem utilizar o **tema Editorial já mesclado** na #348, bem como o cabeçalho da #349.
- Preservar todo o conteúdo, campos, autorizações, rascunhos, seleção e rolagem existentes.

## Prioridade entre referências

1. **Contrato funcional**: Issue [#350](https://github.com/carloshgalves/IWrite/issues/350), subordinada à especificação [#343](https://github.com/carloshgalves/IWrite/issues/343).
2. **Identidade visual global**: mockup [Editorial aprovado](../editorial-approved-2026-11-06.webp), tokens da #348 e shell da #349.
3. **Estas duas referências de #350**: modal da imagem 1 e distribuição dos painéis da imagem 2.

São imagens de referência **para revisão e implementação futura**, não implementação da interface por esta PR. Nenhum código de produto é alterado.
