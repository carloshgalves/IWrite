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
