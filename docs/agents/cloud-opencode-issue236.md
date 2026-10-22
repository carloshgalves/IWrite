# OpenCode na nuvem — FreeLLMAPI efêmero e checkpoints (#236)

## Objetivo e ambiente

O workflow `.github/workflows/cloud-opencode-issue236.yml` executa OpenCode num runner Ubuntu do GitHub Actions. Durante a execução, inicia **um FreeLLMAPI isolado e temporário** usando a imagem oficial `ghcr.io/tashfeenahmed/freellmapi:v0.16.7`, publicada em 21/10/2026. A porta do roteador está vinculada somente ao loopback do runner (`127.0.0.1:3001`); nenhum serviço do computador do escritório é acessado.

O FreeLLMAPI tem configuração declarativa de inicialização. O workflow cria uma senha administrativa aleatória e uma chave AES aleatória **por execução** e injeta as chaves de Groq e Google AI Studio recebidas diretamente dos GitHub Secrets. A senha administrativa, a configuração em claro e a chave unificada são guardadas em arquivos privados sob `$RUNNER_TEMP`, não versionados. Após iniciar o serviço, o workflow autentica no dashboard local e recupera a chave unificada via `GET /api/settings/api-key`, sem imprimi-la no log; OpenCode conecta via adaptador OpenAI-compatible usando `FREELLMAPI_API_KEY`.

O contêiner é removido no final e os arquivos privados são apagados por `if: always()`. Uma interrupção abrupta do runner pode impedir essa etapa, mas a VM descartável é liberada pelo GitHub. Não há banco nem configurações do roteador persistidos entre runs.

## Credenciais necessárias

Em [IWrite → Settings → Secrets and variables → Actions](https://github.com/carloshgalves/IWrite/settings/secrets/actions), use:

- `GROQ_API_KEY`: chave de API da Groq Cloud
- `GOOGLE_GENERATIVE_AI_API_KEY`: chave original do Google AI Studio, **não** a chave unificada do FreeLLMAPI do computador do escritório

O workflow exige ao menos um dos dois segredos. A configuração foi pensada para ambos. Nunca copie segredos para issues, PRs, arquivos do repositório ou logs.

## Verificação real de modelos e cotas

A cada inicialização, o workflow:
1. Verifica a saúde do contêiner e autentica na API administrativa local.
2. Consulta `GET /v1/models?execution_status=ready` e registra apenas identificadores de alguns modelos prontos. Esse catálogo **não prova quota futura**.
3. Faz uma chamada pequena via `auto` para verificar se o roteador consegue transportar uma `tool_call`, necessária ao OpenCode. A chamada consome quota.
4. Consulta separadamente o catálogo Groq para saber quais GPT-OSS/Qwen são anunciados para **esta chave**. Faz uma chamada mínima ao GPT-OSS 120B e, se a API fornecer, registra os cabeçalhos `x-ratelimit-limit-tokens`, `x-ratelimit-remaining-tokens`, `x-ratelimit-limit-requests` e `x-ratelimit-remaining-requests`. Esses valores são da requisição e **não garantem disponibilidade durante todo o job**. Requisição mínima também consome quota.
5. Consulta o catálogo da Google e registra limite de janela de contexto do Gemini 3.8 Flash, quando publicado. Isso é diferente de TPM/RPD.

**Evidências prévias:**
- Em 22/10/2026 o Google recusou `gemini-3.8-flash` com HTTP 429 e teto de 20 requests/dia para o projeto configurado.
- O GPT-OSS 120B da Groq recusou uma solicitação com 11.472 tokens, excedendo o teto gratuito de 8.000 tokens/minuto. Os demais modelos gratuitos de programação da tabela Groq também publicam 8.000 TPM; trocar entre eles não aumenta esse teto.
- Portanto o roteamento FreeLLMAPI **não supera quotas comerciais**. Pode tentar provedores independentes, mas só um modelo realmente disponível e com capacidade suficiente aceitará a solicitação.

Fontes:
- https://console.groq.com/docs/rate-limits
- https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/install/01-install.md
- https://github.com/tashfeenahmed/freellmapi/blob/main/docs/en/api/01-rest-api.md

## Sessões curtas

O OpenCode usa `freellmapi/auto`, com `FREELLMAPI_COMPRESSION=standard` no gateway. Há três **sessões independentes, de até cinco minutos**, com prompts delimitados e sem reutilização do histórico da sessão anterior:

1. `core`: navegação entre cenas seguindo a ordem da hierarquia e limites.
2. `safety`: autosave pendente, conflitos, autorização e acessibilidade.
3. `tests`: testes de regressão da navegação e suas condições adversas.

Se uma sessão falhar, as seguintes não prosseguem; os checkpoints e testes externos ainda são executados. O modelo pode falhar mesmo com sessões curtas, inclusive por contexto de ferramentas superior ao limite de TPM. Não há retries infinitos nem mudanças automáticas de plano/pagamento.

O OpenCode não recebe o token de escrita do GitHub nem autorização para executar comandos shell. Apenas arquivos de frontend/testes podem ser editados por suas ferramentas. Os testes via `npm` são executados em passos separados do GitHub Actions.

## Persistência e Draft PR

O mecanismo de checkpoint pré-existente (`.github/scripts/cloud-agent-checkpoint-236.sh`) continua ativo. Um worktree de confiança sincroniza alterações de `web/src`, `web/tests`, `web/e2e`, `src/main`, `src/test` quando existirem. Não sincroniza diretórios administrativos, segredos, manifests ou arquivos de ambiente.

- Checkpoint de fundo a cada 75 segundos.
- Checkpoint explícito **entre as sessões** (inclusive após falha).
- Checkpoint final (`if: always()`) antes de encerrar.
- A primeira alteração permitida é salva na branch `agent/issue-236-groq-checkpoints` e gera uma **Draft PR** para `master`. O nome da branch histórica foi preservado para evitar perder trabalhos anteriores.
- Uma nova execução recupera essa branch de checkpoint e cria conversas novas, não uma continuação infinita da mesma janela de contexto.

A Draft PR não deve ser mesclada antes de revisão independente e testes de integração. Checkpoints não são prova de aceite da issue. Se não houver arquivos alterados, não há PR. Uma falha abrupta da VM no intervalo entre snapshots ainda pode perder o intervalo mais recente.

## Acionamento

O workflow só responde a um comentário novo feito por `carloshgalves` na issue aberta #236, começando por `/opencode `. Exemplo:

```text
/opencode Implemente a issue #236 em etapas curtas, salvando o progresso numa Draft PR. Respeite autosave/contentRevision, hierarquia canônica, autorização, acessibilidade e testes. Não faça merge.
```

- Issue: https://github.com/carloshgalves/IWrite/issues/236
- Actions: https://github.com/carloshgalves/IWrite/actions

Existe um grupo de concorrência `opencode-cloud-issue-236`: não inicie um novo run enquanto um anterior estiver em progresso. O workflow em `master` é acionado por comentários **novos**, nunca por merge sozinho.
