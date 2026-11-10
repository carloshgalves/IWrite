# Evidência visual sintética da implementação da #350

Capturas feitas com `web/playwright.characters.config.ts` e respostas HTTP sintéticas
em Chromium, na branch `agent/orchestrate/issue-350`. Nenhum dado de usuário ou
manuscrito real foi usado. O indicador circular de desenvolvimento nas capturas
é do Next.js dev server e não faz parte da interface de produção.

| Estado | Desktop 1440×900 | Compacto 820×540 |
| --- | --- | --- |
| Catálogo com personagem selecionado | [Imagem](catalog-desktop.png) | [Imagem](catalog-820.png) |
| Modal de criação aberto | [Imagem](create-modal-desktop.png) | [Imagem](create-modal-820.png) |

Estas imagens apoiam a revisão visual humana exigida pela #350 e pela #343.
O aceite visual, a aprovação da PR e o merge permanecem decisões humanas.

## Redesign do modal — quatro abas

Capturas sintéticas do Chromium em 1440×900 após o redesign:

- [Identidade](create-identidade.png)
- [Motivação](create-motivacao.png)
- [Descrição](create-descricao.png)
- [Notas](create-notas.png)

A homologação visual e a verificação humana com leitor de tela permanecem pendentes.

## Checkpoint de refinamento — 08/11/2026

As quatro imagens acima foram atualizadas em Chromium, 1440×900, com dados
sintéticos sobre a implementação `991f7a6`. A composição mantém duas colunas,
abas e rodapé da referência, adaptados aos tokens Editorial. As imagens não
constituem homologação humana.

A execução Playwright teve cinco cenários aprovados e um cenário novo reprovado:
com textos longos e zoom CSS de 200% em 720×450, o rodapé extrapolou a área
visível. Essa evidência é um bloqueio em aberto; o teste de regressão permanece
no repositório para orientar a correção. A preservação da rolagem por aba também
requer investigação. Não remover o estado Draft.

Revisão independente de `f7ebcdf`: alternância em memória passou no teste
Chromium, mas as posições ainda não sobrevivem ao F5. A validação passou a usar
o mesmo caminho de troca de abas; essa sequência específica ainda exige teste.
O corte em zoom segue aberto. A suíte completa, lint e build passaram em
`2a0cadd`; não são resultados do HEAD posterior.

## Correção das pendências

O teste Chromium passou após o ajuste de altura e distribuição do modal: verifica
os limites da aba, do campo de nome e das ações com texto longo em 1440×900,
820×540, 375×667 e zoom CSS 200% em 720×450. A rolagem agora tem chave por aba,
conta e obra; o teste cobre troca causada por validação e F5. Foram atualizadas
as quatro capturas sintéticas acima. Zoom CSS é uma simulação; a homologação
humana, inclusive com zoom real do navegador, permanece necessária.

## Refinamentos de QA — 08/11/2026

As capturas abaixo foram geradas com dados e respostas HTTP sintéticos em Chromium:

| Aba | 1440×900 vazia | 1440×900 preenchida |
| --- | --- | --- |
| Identidade | [Imagem](create-vazio-identidade.png) | [Imagem](create-identidade.png) |
| Motivação | [Imagem](create-vazio-motivacao.png) | [Imagem](create-motivacao.png) |
| Descrição | [Imagem](create-vazio-descricao.png) | [Imagem](create-descricao.png) |
| Notas | [Imagem](create-vazio-notas.png) | [Imagem](create-notas.png) |

Também foram registradas as vistas preenchidas em [820×540](create-modal-820.png)
 e [375×667](create-modal-375.png). A referência aprovada está vinculada no
[README de design](../README.md). A comparação visual definitiva com essa
referência depende da homologação humana. O Playwright exercita zoom CSS de 200%,
que não substitui zoom real do navegador. Leitor de tela e a mensagem de falha de
armazenamento em viewport compacto ainda exigem verificação humana.

Comparação para revisão lado a lado:

| Referência aprovada | Implementação sintética |
| --- | --- |
| ![Referência aprovada](https://github.com/carloshgalves/IWrite/blob/6d56220bc8c41122e313fa24a7440db6835b508d/docs/design/issue-350/modal-criacao-personagem-referencia.webp?raw=1) | ![Identidade preenchida](create-identidade.png) |

Ambas apresentam painel de identidade à esquerda, quatro abas distribuídas e
rodapé permanente. A implementação usa monograma e campos existentes, com
conteúdo de leitura no painel esquerdo; a referência usa fotografia, campos de
edição e recursos externos ao escopo. A Identidade ainda possui espaço livre na
área inferior, permitido pelo comentário de QA. O aceite de composição e
proporções permanece uma decisão do proprietário.

## Proporção e leveza — rodada final de QA

Comparação em Chromium, 1440×900, com os mesmos dados sintéticos. O diálogo
passou de **1024×650 px (1,58:1)** no commit `9164303` para **1024×570 px
(1,80:1)**: redução de 80 px (12,3%) na altura, sem ampliar a largura. A altura
menor aplica-se a partir de 900×700; abaixo desse limite a altura continua
adaptada ao viewport. Cabeçalho, abas, respiros do painel lateral, campos e
rodapé foram afinados; as abas mantêm no mínimo 44 px de altura.

| Aba | Antes (`9164303`) | Depois |
| --- | --- | --- |
| Identidade | [Antes](antes-identidade.png) | [Depois](create-identidade.png) |
| Motivação | [Antes](antes-motivacao.png) | [Depois](create-motivacao.png) |
| Descrição | [Antes](antes-descricao.png) | [Depois](create-descricao.png) |
| Notas | [Antes](antes-notas.png) | [Depois](create-notas.png) |

| Referência aprovada | Resultado sintético |
| --- | --- |
| ![Referência aprovada](https://github.com/carloshgalves/IWrite/blob/6d56220bc8c41122e313fa24a7440db6835b508d/docs/design/issue-350/modal-criacao-personagem-referencia.webp?raw=1) | ![Identidade após refinamento](create-identidade.png) |

O modal mantém a divisão aproximada de um terço e dois terços, mas usa o
monograma e o resumo de leitura do IWrite. A referência externa tem fotografia,
campos e recursos que não fazem parte do contrato. Não se busca igualdade de
pixels; a avaliação final de proporção e leveza pertence ao proprietário.

Capturas adicionais: [820×540 vazio](create-vazio-modal-820.png),
[820×540 preenchido](create-modal-820.png), [375×667 vazio](create-vazio-modal-375.png),
[375×667 preenchido](create-modal-375.png); nomes e objetivo longos em
[1440](create-longo-1440.png), [820](create-longo-820.png) e
[375](create-longo-375.png). Os arquivos de quatro abas vazias e preenchidas
acima também foram atualizados. Todos os dados são sintéticos.

Os testes exercitam visibilidade de título, abas e ações, rolagem narrativa,
limiares 900×700 e 899×699, F5, teclado e confirmação de saída. Zoom CSS de
200% é suplementar: **zoom real de 200% e leitor de tela continuam pendentes de
homologação humana**. Nenhuma captura por si só constitui aceite visual.

## Prévia estruturada — QA de 09/11/2026

As imagens locais `create-*` foram novamente geradas com dados sintéticos; os
checkpoints anteriores acima descrevem suas respectivas versões históricas, não
as imagens atuais. Comparação do mesmo estado em 1440×900:

| Antes (`d6fbe59`) | Depois |
| --- | --- |
| [Identidade anterior](https://github.com/carloshgalves/IWrite/blob/d6fbe59809f3f2c9e913a8def99a985ab7b2c0a1/docs/design/issue-350/evidence/create-identidade.png) | [Identidade](create-identidade.png) |
| [Motivação anterior](https://github.com/carloshgalves/IWrite/blob/d6fbe59809f3f2c9e913a8def99a985ab7b2c0a1/docs/design/issue-350/evidence/create-motivacao.png) | [Motivação](create-motivacao.png) |
| [Referência aprovada](../modal-criacao-personagem-referencia.webp) | [Vazio e foco](preview-cards-foco.png) |

Em desktop o diálogo continua em 1024×570 (razão 1,80). O monograma está
centralizado e os quatro valores e o objetivo são cards de leitura derivados do
formulário. O CTA fica abaixo deles; em [820×540](create-modal-820.png) e
[375×667](create-modal-375.png) permanece no rodapé. As bordas dos campos do
modal usam variante suave, preservando indicação de foco e erro. Veja também a
[prévia com objetivo longo](preview-cards-motivacao.png). A referência orienta a
hierarquia, sem copiar foto, IA ou tags; a evolução de imagem está na #371.

Chromium e respostas HTTP sintéticas não substituem homologação visual humana,
leitor de tela ou verificação com zoom real de 200%. A PR continua Draft.

## Ritmo vertical e prévia compacta — 09/11/2026

### Ajuste posterior: grupo inferior e altura da ficha

No Chrome headless a 1440×900, a distância avatar → primeira linha passou de
20 para 28 px; o intervalo entre linhas permaneceu em 12 px. Com objetivo longo,
o espaço entre a segunda linha e o objetivo passou de 24 para 152 px e o
intervalo objetivo → ação de 148 para 12 px. O diálogo permanece em 1024×570.
[Antes (HEAD 804e959)](https://github.com/carloshgalves/IWrite/blob/804e959ce8f91b1af5eeb4fbba58e1f9c0b1c081/docs/design/issue-350/evidence/ritmo-desktop-objetivo.png)
e [depois, objetivo longo](ritmo-desktop-objetivo.png); [estado vazio](ritmo-desktop-foco.png).

O estado vazio media 720 px em 100% antes da alteração. Após a alteração,
mediu aproximadamente 160 CSS px nos zooms CSS 100%, 75%, 67% e 50%, com a
mesma altura ao abrir o modal. [Zoom CSS 50%, fechado](fundo-zoom-50-fechado.png)
e [aberto](fundo-zoom-50-aberto.png). No HEAD anterior, com as mesmas respostas
sintéticas: [fechado](antes-fundo-zoom-50-fechado.png) e
[aberto](antes-fundo-zoom-50-aberto.png). A ficha de edição manteve sua altura
ao abrir o diálogo nos quatro zooms CSS; após criação, também permaneceu estável
ao fechar o diálogo seguinte, depois de a mensagem de sucesso ser removida.
O teste não compara a altura da ficha de edição entre zooms. Zoom CSS é uma
simulação e não substitui homologação no zoom real do Chrome.

No HEAD histórico `804e959`, o painel de desktop mantinha o diálogo de 1024×570 e separava a grade de quatro
valores do objetivo e da ação. No teste com objetivo longo, as distâncias
medidas foram, respectivamente, **20 px** do avatar à primeira linha, **12 px**
entre linhas, **24 px** da segunda linha ao objetivo e **148 px** do objetivo
ao botão. O botão é empurrado para a base quando há espaço. Em viewports muito
baixos, título e monograma continuam centrados; as abas e ações usam 36 px de
altura mínima para preservar área de edição. A prévia compacta abre dentro da
rolagem do formulário, sem outro diálogo ou dados paralelos.

| Comparação | Evidência sintética |
| --- | --- |
| Antes, HEAD `1828958` | [Prévia anterior](https://github.com/carloshgalves/IWrite/blob/182895826b6eb668879f4be47af01ca0ad53bdc7/docs/design/issue-350/evidence/preview-cards-motivacao.png) |
| Depois, no HEAD histórico `804e959` | [Prévia](https://github.com/carloshgalves/IWrite/blob/804e959ce8f91b1af5eeb4fbba58e1f9c0b1c081/docs/design/issue-350/evidence/ritmo-desktop-objetivo.png), [campo em foco](https://github.com/carloshgalves/IWrite/blob/804e959ce8f91b1af5eeb4fbba58e1f9c0b1c081/docs/design/issue-350/evidence/ritmo-desktop-foco.png) |
| Referência aprovada | [Modal de referência](../modal-criacao-personagem-referencia.webp) |
| Compacto | [820×540](resize-820x540.png), [375×667 com prévia aberta](resize-375x667.png), [zoom CSS 200%](ritmo-zoom-css-200.png) |
| Limiares | [900×700](resize-900x700.png), [900×699](resize-900x699.png), [899×700](resize-899x700.png), [899×699](resize-899x699.png), [1024×768](resize-1024x768.png), [1440×900](resize-1440x900.png) |

As capturas usam apenas respostas HTTP e conteúdo sintéticos. A referência
orienta a composição, sem introduzir foto, IA ou tags. O zoom CSS é uma
simulação; zoom real de 200%, leitor de tela e aceite visual pelo proprietário
continuam pendentes.

### Quadros brancos durante resize

**NOT_REPRODUCED / ENVIRONMENT_UNVERIFIED.** Em Chrome headless, a sequência de
viewports em ambas as direções manteve o mesmo elemento `dialog` aberto, valores
e aba selecionada, sem `pageerror` ou rejeição não tratada; as capturas mostram o
DOM após cada mudança. Um controle estático local permaneceu visível e sem
transbordamento após a mesma sequência. Isso não observa frames durante o arraste
de uma janela real, nem compara drivers, GPU ou captura de tela. O vídeo privado
não foi anexado ou usado como fixture. Não é possível atribuir a causa ao IWrite
ou ao compositor com essa evidência; é necessário repetir o arraste no ambiente
gráfico do proprietário, com página estática e, se possível, outro navegador.
