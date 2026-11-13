# Dependências do iWrite

Este diretório contém registros versionados das decisões de atualização, inclusão, remoção e manutenção de dependências do iWrite (backend Maven, frontend npm, imagens Docker e GitHub Actions).

## Relatórios

- [2026-11-13 — Auditoria e integração das PRs do Dependabot](./2026-11-13-dependabot.md)

## Critérios de revisão

1. Comparar alterações efetivas de manifestos e lockfiles com a versão anterior, incluindo pacotes transitivos e imagens por digest.
2. Registrar função da dependência, motivação da atualização, impacto, riscos, PR, evidências de teste e estado da aprovação.
3. Distinguir **CI histórico aprovado** de **CI no master consolidado**; não inferir resultado de job não executado.
4. Executar teste de compatibilidade proporcional ao risco, especialmente editor, autenticação, banco, exportação, observabilidade e imagens de produção.
5. Não dar como encerrado o gate de segurança ou o beta apenas porque uma atualização de dependência foi mesclada.
6. Não registrar como "dependência adicionada/removida" uma simples alteração de versão, digest ou dependência transitiva preservada.

Referências de governança: [#254 — Segurança Spring/supply chain](https://github.com/carloshgalves/IWrite/issues/254), [#274 — Release gate beta](https://github.com/carloshgalves/IWrite/issues/274), [#355 — Editor Editorial](https://github.com/carloshgalves/IWrite/issues/355).
