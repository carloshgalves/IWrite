# Piloto: OpenCode na nuvem com Groq e checkpoints — Issue #236

O código é processado num runner descartável do GitHub Actions, sem Docker ou WSL
no computador do escritório. Este piloto **não usa** a instância FreeLLMAPI
local (127.0.0.1).

## Provedor

- Provedor: [Groq Cloud](https://console.groq.com/).
- Ordem de modelos: `groq/openai/gpt-oss-120b` (preferido para raciocínio),
  `groq/openai/gpt-oss-20b` e `groq/qwen/qwen3.8-27b`. A API Groq é consultada
  antes de iniciar; o fluxo considera somente modelos disponíveis na conta.
  Os modelos secundários são opções de contingência, não equivalentes em qualidade.
- As três alternativas da tabela gratuita publicada têm teto de até 1.000
  requisições/dia e 8.000 tokens/minuto **por modelo**, além de outras cotas.
  A quantidade real de chamadas depende de tokens/minuto, tokens/dia e dos
  limites atribuídos à organização. Consultar
  https://console.groq.com/settings/limits para os valores da sua conta. Particularmente, o limite de
  tokens/min **pode bloquear leitura de contextos extensos** e tarefas grandes.
- Crie a chave em https://console.groq.com/keys e salve em
  **IWrite → Settings → Secrets and variables → Actions → New repository secret**,
  usando o nome exato `GROQ_API_KEY`. Jamais adicione uma chave à issue, PR
  ou arquivos de código.
- O workflow faz uma pré-verificação da chave e da disponibilidade do modelo
  sem registrar a credencial no log.
- A chave original do Google AI Studio e a chave unificada do FreeLLMAPI não
  são intercambiáveis com `GROQ_API_KEY`.
- Se o modelo principal falhar por HTTP 429/cota ou encerrar pelo prazo de
  11 minutos, o script tenta o próximo modelo habilitado, mantendo as alterações
  no diretório temporário. Erros comuns de execução não acionam o failover.
  Todos os checkpoints permanecem independentes do processo de inferência.
- Esse mecanismo não multiplica a capacidade indiscriminadamente: modelos
  podem compartilhar limites da organização, e contextos extensos ainda podem
  atingir o teto de tokens/minuto no primeiro pedido.

## Como acionar

1. Integre a PR de infraestrutura, se ainda não estiver na `master`.
2. Configure `GROQ_API_KEY` em Actions Secrets.
3. Confirme em **Settings → Actions → General → Workflow permissions** que
   `Allow GitHub Actions to create and approve pull requests` está habilitado.
4. Na [Issue #236](https://github.com/carloshgalves/IWrite/issues/236),
   a conta `carloshgalves` publica um novo comentário iniciado exatamente por:

```text
/opencode Implemente esta issue em uma branch separada e deixe uma Draft PR de checkpoints. Leia AGENTS.md, CONTEXT.md e os ADRs relevantes. Garanta a ordem canônica, autosave pendente e em conflito, autorização, navegação acessível e testes. Não faça merge.
```

A execução aparecerá em **Actions → OpenCode cloud pilot — Issue 236**.
Não reutilize comentários antigos: o gatilho aceita apenas novos comentários.
Não há disparo automático após o merge.

## Checkpoints e retomada

- O agente é executado via `opencode run` num checkout temporário.
- Um processo separado, preparado a partir do código confiável **antes da
  execução do agente**, verifica mudanças a cada **75 segundos**.
- O checkpoint ocorre num worktree Git distinto, que não interfere no index
  usado pelo agente. Usa `rsync --checksum`, trava `flock` e commits de WIP.
- A branch de progresso é `agent/issue-236-groq-checkpoints`. A primeira
  alteração de código autorizada cria uma **Draft PR** para `master`;
  checkpoints seguintes atualizam a mesma PR.
- O salvamento final usa `if: always()` e roda mesmo se `opencode run`
  falhar por cota/erro. O job preserva sua condição de falha; não mascara
  defeitos só porque parte do código foi salva.
- Se um novo comentário iniciar outra execução, o workspace começa na
  branch de checkpoint existente, permitindo continuar os trabalhos.
- O salvamento preserva somente `web/src`, `web/tests`, `web/e2e`,
  `src/main` e `src/test` quando presentes. Outros diretórios, incluindo
  `.github`, manifests, segredos e arquivos de configuração, não são
  copiados para a Draft PR.
- Nenhuma Draft PR é criada se o agente não modificar arquivos permitidos.
  Uma parada abrupta do runner entre checkpoints ainda pode perder o último
  intervalo de trabalho; `always()` não executa se a VM inteira cair.
- A branch e a Draft PR não devem ser integradas sem revisão independente.

## Validação

O workflow instala uma versão específica do OpenCode e dependências do
frontend. Após a etapa do agente, tenta executar `npm test`, `npm run lint`
e `npm run build` em `web`. Os resultados são exibidos no resumo do job.
A integração do checkpoint foi testada localmente com repositório Git bare
temporário, mock de `gh`, alterações repetidas e tentativas de incluir
`.env` e `.github`; a execução com Groq e GitHub Secrets **ainda precisa
ser validada na nuvem**.

## Segurança e limites

- Apenas o dono do repositório, comentando na issue aberta #236, dispara
  esta automação. A ação tem timeout de 45 minutos e não faz merge.
- O token GitHub tem acesso de escrita para branch/PR dentro do job; o
  `GROQ_API_KEY` é fornecido ao processo OpenCode. Restrições de comandos
  do agente não são um sandbox de segurança. A aprovação da PR é humana.
- O código lido e os prompts são encaminhados ao serviço da Groq.
  Não exponha manuscritos privados, dados reais de clientes ou credenciais.
- A Groq não garante 1.000 chamadas *utilizáveis* para qualquer workload:
  o teto de tokens por minuto e chamadas simultâneas pode limitar bastante
  tarefas de código com contexto amplo.
- A execução falha de forma explícita sem `GROQ_API_KEY`; não volta
  silenciosamente ao Gemini 3.8 Flash que esgotou sua cota.
- Modelos como `llama-3.1-8b-instant` já tiveram limites anunciados de 14.400
  chamadas/dia, mas constam como Enterprise no catálogo atual da Groq.
  Modelos de moderação não são substitutos de agentes de programação.
- Para controle de custo e diagnóstico, o shell guarda logs de cada tentativa
  em `$RUNNER_TEMP` do runner (descartados ao fim). Nenhuma credencial é
  escrita no repositório.

## Referências

- [Limites oficiais da Groq](https://console.groq.com/docs/rate-limits)
- [Groq + OpenCode](https://console.groq.com/docs/coding-with-groq/opencode)
- [Documentação OpenCode GitHub](https://opencode.ai/docs/github/)
