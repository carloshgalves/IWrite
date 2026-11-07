# Shell Editorial do livro — evidência visual da #349

Capturas de 07/11/2026 no Chromium headless, com livro, sessão e conteúdo **sintéticos**. O código de interface capturado é o commit `3bd9615`; o commit posterior `523ad99` altera somente três linhas de um teste E2E. A referência de aparência aprovada permanece em [`editorial-approved-2026-11-06.webp`](../editorial-approved-2026-11-06.webp). Estas capturas mostram o shell real do produto, não os personagens ou a contagem de exemplo do mockup.

| Tamanho | Captura | Observação |
| --- | --- | --- |
| 1440 × 900 | [Desktop](desktop-shell.png) | Uma linha de cabeçalho de aproximadamente 59 px, com marca, contexto, oito destinos, contador, exportação e menu de conta. |
| 820 × 540 | [Compacto](compact-shell.png) | Navegação em segunda linha; itens permanecem alcançáveis por teclado e trilho de rolagem controlada. |
| Zoom real 200% em janela 1440 × 900 | [Zoom](zoom-200-shell.png) | API do Chromium confirmou zoom `2`, viewport CSS 720 × 450 e DPR `2`. |

Os testes de navegador confirmaram oito destinos por teclado, item ativo acessível, ausência de overflow horizontal do documento, contador `—` antes da resposta e `0`/`1.000.000` somente após respostas confirmadas, exportação dentro da viewport e preservação de foco, seleção e nó de formulário na revalidação. O observador de layout shift registrou soma `0` nas transições medidas. A suíte integrada usou um projeto Compose e PostgreSQL novos; todos os containers, volumes e redes criados para o teste foram removidos.

Limites: as imagens e a medição de zoom usam respostas sintéticas no navegador. O teste integrado confirmou fluxos reais de navegação, sessão, rascunhos e exportação separadamente. A revalidação de foco usa evento e troca de página no navegador headless; não substitui avaliação humana com leitor de tela, alternância real de janela do sistema nem aprovação visual para merge.
