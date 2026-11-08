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
