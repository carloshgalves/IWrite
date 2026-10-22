# OpenCode na nuvem — piloto da Issue #236

Este piloto permite iniciar trabalho de programação pela Issue #236 do GitHub, sem clonar o
IWrite num computador do escritório. O OpenCode roda no runner Ubuntu descartável do
GitHub Actions. A branch resultante e a Pull Request ficam no GitHub.

## Estado de ativação

O workflow `.github/workflows/cloud-opencode-issue236.yml` é iniciado somente após
estar no branch padrão e receber um comentário autorizado. A configuração do segredo
e a execução piloto são passos manuais do proprietário.

## Pré-requisitos

1. Confirme que a PR que introduziu este workflow foi integrada à `master`.
2. Vá a **Settings → Secrets and variables → Actions** e crie o segredo
   `GOOGLE_GENERATIVE_AI_API_KEY` com a chave pessoal do **Google AI Studio**.
   Não use a chave unificada do FreeLLMAPI. Não copie chaves em Issues ou PRs.
3. Vá a **Settings → Actions → General → Workflow permissions** e confira a opção
   **Allow GitHub Actions to create and approve pull requests**. Ela precisa estar
   habilitada para o agente abrir uma PR usando `GITHUB_TOKEN`.
4. Garanta que Actions permita `actions/checkout` e
   `anomalyco/opencode/github` como componentes de workflow.

## Execução

Na [Issue #236](https://github.com/carloshgalves/IWrite/issues/236), o proprietário
`carloshgalves` deve publicar um comentário iniciado por:

```text
/opencode Implemente esta issue em uma branch separada e abra uma PR.
Leia AGENTS.md, CONTEXT.md, os ADRs relevantes e os critérios de aceite.
Priorize integridade do autosave, permissões, ordem das cenas e acessibilidade.
Use apenas dados sintéticos, rode os testes apropriados com infraestrutura isolada,
faça limpeza de recursos temporários e não faça merge automático.
Registre o que não foi validado e quaisquer findings restantes.
```

A execução aparece em **Actions → OpenCode cloud pilot — Issue 236**.
Se funcionar, a PR deverá surgir em **Pull requests**; revise o diff e os testes.

## Limites e segurança

- Apenas comentários iniciados por `/opencode ` (com espaço), feitos pelo proprietário
  `carloshgalves` na Issue #236, acionam esse piloto.
- O token do GitHub recebe permissões de escrita apenas no job que precisa criar branch/PR.
- Os dois workflows externos estão fixados por SHA. O action do OpenCode ainda instala
  binários na execução e utiliza dependências próprias: o pin não elimina todo o risco
  da cadeia de suprimentos.
- O compartilhamento público da sessão foi desabilitado explicitamente.
- O modelo configurado é `google/gemini-3.8-flash`, com chave privada em GitHub Secrets.
  O código consultado pelo agente é enviado ao provedor de IA: não forneça dados reais
  de clientes, manuscritos privados ou segredos.
- A execução tem teto de 45 minutos; pode terminar antes por falha, cota do Gemini
  ou limite de GitHub Actions. Não há garantia de conclusão.
- Nenhuma instalação local do IWrite, Docker ou WSL é necessária.
  Testes que precisem de serviços podem usar infraestrutura temporária e isolada
  no runner, respeitando `AGENTS.md`.
- **FreeLLMAPI desktop não participa desse caminho:** o `127.0.0.1` do escritório
  não é acessível pelo runner do GitHub. A versão com FreeLLMAPI na nuvem exigiria
  hospedar o gateway no ambiente remoto e migrar segredos com segurança.
- É um piloto limitado a uma issue, não um executor genérico de qualquer comentário
  ou uma automação de execução contínua.

## Referências

- [OpenCode: integração oficial com GitHub](https://opencode.ai/docs/github/)
- [GitHub: configurações de Actions](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)
