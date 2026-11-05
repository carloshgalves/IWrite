# Origem confiável para verificação manual de dependências — 2026-11-05

Pergunta: como separar o verificador de uma PR não confiável sem `pull_request_target` nem recursos pagos?

- O GitHub exige que o workflow com `workflow_dispatch` exista na branch padrão, mas permite selecionar outra ref para a execução. Por isso a inspeção independente do ref e SHA da execução é indispensável: [manual](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow), [contextos](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts).
- Maven carrega opções e extensões de arquivos `.mvn` controláveis pelo projeto; não basta ignorar o wrapper: [configuração Maven](https://maven.apache.org/configure).
- `npm ci --ignore-scripts` desativa scripts de pacote, mas não prova que um lockfile representa o build real: [npm ci](https://docs.npmjs.com/cli/v9/commands/npm-ci/), [lockfile](https://docs.npmjs.com/cli/v9/configuring-npm/package-lock-json/).

Inferência: dispatch explícito na master pode produzir evidência humana de uma versão revisada, mas não impõe automaticamente um check no head da PR. Consultas independentes à master e ao head antes/depois da análise são necessárias para detectar obsolescência. O desenho e os limites estão em `docs/dependency-diff-gate.md`; o resolvedor e a validação independente ainda não existem.
