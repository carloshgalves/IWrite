# OCI Always Free — preparação do IWrite (sem cartão, sem gasto)

Status: **PLANEJADO; NENHUMA VM, RUNNER OU SECRET CRIADO**. Este documento é um
guia de implantação futura. Não troca automaticamente `ubuntu-latest` dos
workflows atuais, não ativa uma máquina paga e não autoriza deploy/merge.

## Limites e contas

- A região principal escolhida no cadastro é **Brasil – Vinhedo**; confirmar no
  Console que a tenancy/shape são **Always Free-eligible** antes de provisionar.
- Somente recursos explicitamente dentro da franquia: `VM.Standard.A1.Flex`,
  teto **2 OCPUs e 12 GB RAM em média contínua mensal** na tenancy Always Free,
  armazenamento de boot/bloco combinado dentro do limite **200 GB**;
  outras modalidades, reservas, IPs/volumes extras e serviços comerciais não
  fazem parte deste plano.
- Preferir Ubuntu 24.04 ARM64 suportado pela imagem da região. Confirmar
  compatibilidade de `java 21`, `node 24`, Python, Docker/Compose, Playwright
  e todas as imagens com `linux/arm64` antes de adotar esta máquina como CI.
  Digests Docker pinados neste repo NÃO foram comprovados multi-arquitetura.
- **Não usar créditos Trial como base operacional**: só Always Free.
- Oracle pode negar provisionamento por falta de capacidade. NÃO fazer upgrade
  nem habilitar Pay As You Go automaticamente para contornar.

## Arquitetura de segurança pretendida

```text
GitHub Issues (manual ready-for-agent)
       |
       v
Oracle A1 (Ubuntu ARM64): WORKER sem permissão GitHub de escrita
       |  dados fonte + manifest SHA-256 via artifact
       v
Oracle E2.1.Micro separada OU executor confiável equivalente:
PUBLISHER com token estritamente limitado
       |
       v
IWrite GitHub privado: branch WIP / Draft PR (sem merge automático)
```

O A1 pode processar 1 worker por vez. A Micro AMD tem ~1 GB RAM e serve
somente para publicação leve (Git/Python), não para build, Docker ou inferência;
essa etapa também precisa ser testada na prática e pode não estar disponível.
**Uma VM diferente não equivale a um sandbox**, mas reduz a exposição do
token de publicação quando não compartilha discos, tokens nem ambiente com
o agente.

GitHub não recomenda usar runners self-hosted persistentes para código não
confiável. Preferir registro de runner **efêmero** por trabalho e
reconstrução/limpeza comprovada do ambiente antes do próximo job; o simples
`--ephemeral` registra um único job mas não apaga a VM nem suas credenciais.
Na fase inicial, executar apenas workflow manual da branch padrão em
repositório privado, sem `pull_request` de forks, sem
`pull_request_target`, com escopo fixo, mínimo privilégio e sem produção.

**Nota:** o workflow existente `agent-implementation-fleet.yml` já separa
`implement` de `publish` em runners diferentes. Quando houver runners
registrados e testados, criar uma mudança controlada:
- worker: `runs-on: [self-hosted, linux, ARM64, iwrite-oci-worker]`
- publisher: `runs-on: [self-hosted, linux, X64, iwrite-oci-publisher]`

Manter os jobs convencionais de CI, `cloud-opencode-issue236.yml` e
`headless-agent-review.yml` **desabilitados/fora do piloto** até mapeamento
explícito, pois hoje usam `ubuntu-latest` e podem consumir minutos pagos
em repo privado. Não alterar esses jobs para o mesmo runner sem análise de
credenciais e isolamento. As etiquetas de arquitetura são exemplos; validar
as etiquetas reais criadas pelo GitHub, inclusive case.

## Pré-provisionamento (fazer antes do cartão)

1. Groq: **reutilizar o GitHub Actions Secret GROQ_API_KEY já configurado**,
   sem criar uma chave adicional. A implementação e revisão headless suportam
   fallback bounded entre GPT-OSS 20B, GPT-OSS 120B e Qwen 3.8 27B, apenas
   diante de limite 429/quota explícita. Cada modelo tem no máximo uma tentativa
   dentro do limite de tempo; cotas organizacionais podem bloquear todos eles.
   Verificar quais modelos estão realmente habilitados antes do primeiro piloto
   na Oracle. Não usar upgrade de plano ou retries infinitos.
2. GitHub: guardar `GROQ_API_KEY` **apenas** em Settings > Secrets and
   variables > Actions do IWrite; nunca enviar chave no chat, em Issue, PR,
   logs, arquivos ou screenshot.
3. Revisar a Draft PR de infraestrutura antes do merge; validar scripts de
   checkpoint/runner, lock das branches, allowlist e políticas de custos.
4. Preparar uma chave pública SSH dedicada. Guardar a parte privada em local
   seguro; não commitar e não compartilhá-la. Se possível, abrir SSH apenas
   para origens autorizadas ou usar canal gerenciado.
5. Criar uma Issue sintética pequena e etiquetá-la `ready-for-agent` após
   aprovação dos critérios de aceite. Não envolver manuscritos ou usuários
   reais no piloto.
6. Garantir limite de armazenamento/cobrança na Oracle Console e evitar
   alocações adicionais invisíveis (discos, snapshots, IPs e balanceadores).

## Pós-cadastro Oracle: ordem de aceite

1. Console > Compute > Instances: ver **Always Free-eligible**;
   confirmar região home Vinhedo, shape A1 e 2 OCPU/12 GB; criar volume de
   boot no máximo permitido pelo orçamento e verificar armazenamento somado.
2. Criar usuário Linux não-root, acesso SSH por chave e patches básicos;
   **não abrir portas de serviço de desenvolvimento na Internet**.
3. Na VM ARM, executar `bash scripts/agents/oci_preflight.sh` após obter
   cópia confiável deste repo, sem inserir secrets. Ele é read-only.
4. Validar arquitetura e testes de integração do IWrite em ARM64:
   Java 21, Node 24, npm ci, Maven, PostgreSQL, Docker/Compose e
   Playwright se aplicável. Não usar banco real de autores.
5. Registrar runners efêmeros com tokens temporários gerados **pelo painel
   GitHub da própria conta**. Nunca persistir token de registro no repo.
6. Instalar/validar fluxo de artifacts entre dois hosts separados, sem
   execução de bytes da IA no publisher; testar bloqueios de symlink,
   SHA divergente e corrida de HEAD.
7. Executar 1 Issue sintética de seis minutos; conferir logs, consumo Groq,
   checkpoint e Draft PR; garantir `NO-GO` para ausência de testes.
8. Só após piloto verde considerar ampliar 1 -> 2 tarefas, conforme CPU,
   memória, cotas e regras de fase. Jamais acionar merge/deploy automáticos.

## Recuperação / bloqueadores

- `Out of host capacity`: indisponibilidade da região. Não trocar para
  shape paga. Tentar mais tarde; não criar máquinas fora da home region.
- `Unable to find runner`: confirmar runner online, etiquetas, arquitetura
  e grupo. Não retornar silenciosamente para `ubuntu-latest` pago.
- Falta de espaço/CPU: reduzir concorrência, usar limpeza específica do
  job, preservar artifacts. Não aumentar shape além da franquia sem decisão.
- Falha de 429 Groq: salvar checkpoint e parar, sem loop de retries.
- Token, hash, symlink, prompt injection, origem de HEAD ou limites divergentes:
  falhar fechado, manter Draft PR sem merge e registrar evidências.

Fontes oficiais (consultadas em 22/10/2026):
- https://docs.oracle.com/pt-br/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm
- https://docs.github.com/en/actions/reference/runners/self-hosted-runners
- https://docs.github.com/en/actions/reference/security/secure-use
- https://docs.github.com/en/actions/how-tos/write-workflows/choose-where-workflows-run/choose-the-runner-for-a-job
- https://docs.github.com/pt/actions/concepts/billing-and-usage
