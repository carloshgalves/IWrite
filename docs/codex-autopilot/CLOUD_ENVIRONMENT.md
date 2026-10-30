# IWrite — preparar e publicar ambiente Codex Cloud (conta pessoal)

**Status 30/10/2026:** ambiente pessoal IWrite foi disponibilizado na interface e o piloto em nova sessão confirmou Java/Node/Docker/PostgreSQL e testes focalizados. Ainda há findings OPEN na PR #310 e bloqueio de revisão independente. Evidência: https://github.com/carloshgalves/IWrite/pull/310#issuecomment-6532953289. Esta documentação por si só não executa testes nem ativa automações. Criar e publicar requer a UI do Codex na conta pessoal. Só usar `carloshgalves/IWrite`, nunca conectar o CRM empresarial neste ambiente.

## Abrir o assistente de ambientes

1. Abra o Codex nesta conta ChatGPT: em uma nova tarefa escolha **Work in → Cloud → Select environment → Create environment**. Caminho alternativo: **Settings → Codex Cloud → Environments → Create environment**.
2. Nome sugerido: **IWrite — Beta 10 (pessoal)**. Privacidade: **Only me**. Selecione o repositório GitHub **`carloshgalves/IWrite`**; a base canônica é **`master`**.
3. Clique em **Get started**. Codex deve inspecionar o repositório e oferecer teste de instalação. No setup, **não fornecer token GitHub por chat**: usar conexão GitHub da própria conta.
4. Se ainda não tiver integrado a PR #310, **os scripts abaixo só existem na branch `feat/issue309-codex-cloud-autopilot`**. Nesta etapa provisória, peça ao Codex para buscar essa branch; após revisão/merge da PR, **republish** o ambiente baseado em `master`. Não assumir que os scripts estão no default branch antes do merge.

## Mensagem para colar ao configurar o ambiente

```text
Prepare um ambiente Codex Cloud pessoal e privado para carloshgalves/IWrite,
somente para desenvolvimento e testes do beta de 10 autores.
Branch canônica: master. Se a PR #310 ainda estiver aberta,
busque temporariamente feat/issue309-codex-cloud-autopilot para
acessar os scripts de setup; não faça merge sem review/gate.

Use JDK Java 21 (incluindo javac), Node.js 24, npm, Python 3,
Git e Maven Wrapper do projeto. Use package-lock.json; não npm update.
Configure o Install script para executar:
  bash scripts/codex_cloud/install.sh

Configure a Start skill lendo:
  docs/codex-autopilot/CLOUD_START_SKILL.md

Valide primeiro:
  bash scripts/codex_cloud/verify.sh preflight

Depois teste o frontend:
  bash scripts/codex_cloud/verify.sh frontend

Investigue se Docker daemon, loopback e containers temporários estão
realmente disponíveis. Se estiverem, teste:
  bash scripts/codex_cloud/verify.sh backend
com PostgreSQL 16 descartável, sem banco persistente e sem volumes
preexistentes. Se estiverem bloqueados, registre NOT_RUN/BLOCKED_ENV;
não use sudo, modo privilegiado ou bypass de sandbox.

Não cadastrar API keys reais, dados de manuscritos, credenciais de
produção, servidores, domínio, banco persistente, Flyway de produção,
nem liberar beta ou comprar serviço. Use fixtures sintéticas.
Registre comandos reais, exit codes, HEAD, cleanup e gaps no relatório.
Mostre um relatório de setup e peça publicação do ambiente somente
depois de eu revisar os resultados.
```

## Ambiente efetivamente preparado pelo assistente Codex (relato 30/10/2026)

O assistente de setup apresentou ao proprietário uma configuração gerada **fora do repositório**, em `/workspace/iwrite-cloud`:

- `install.sh`: baixa Temurin JDK **21.0.9+10** com validação SHA-256, prepara Maven proxy/CA, executa package backend, `npm ci`, build Next.js, pull de PostgreSQL 16 via Docker socket gerenciado.
- `compose.yml`: banco **de desenvolvimento** em projeto `iwrite-cloud-dev`, porta **loopback 5435**, volume nomeado `pgdata` para esse ambiente (persistência limitada a este ambiente/snapshot, nunca tratar como banco de testes).
- `start.sh`: reinicia PostgreSQL de desenvolvimento, backend 8085 e frontend 3000 e verifica health/ping; precisa de sessão persistente para processos sobreviventes.
- Os testes informados pelo assistente foram **1.084 backend e 517 frontend**, mas aqui não foram obtidos recibos de comandos/HEAD nem uma prova após publicação em nova tarefa. Esses totais NÃO substituem os **640 testes do frontend da PR #307**, feitos em outro HEAD. Cada PR deve ser compilada e testada contra seu próprio HEAD.

**Cuidado com cache/branch:** a instalação e o build da VM podem pertencer à `master` no momento do setup. Ao revisar `agent/orchestrate/issue-304` ou qualquer outra branch, reconstruir artefatos de frontend/backend desse checkout e evitar reutilizar serviços da `master` como prova do novo HEAD. Uma resposta `/ping` de um processo existente só comprova disponibilidade, não a revisão correta do código.

**Cuidado com banco persistente:** `iwrite-cloud-dev` é somente ambiente de desenvolvimento e pode manter estado entre inicializações. NUNCA reutilizá-lo para testes, migrations adversariais ou validações de isolamento. Iniciar sempre PostgreSQL novo com porta aleatória, tmpfs/armazenamento próprio e remoção apenas dos recursos que o teste criou; `docker compose down -v` no projeto de dev é proibido.

**Compatibilidade:** os scripts versionados em `scripts/codex_cloud` agora reconhecem o JDK e as configurações Maven em `/workspace/iwrite-cloud` quando disponíveis; na cloud, o daemon Docker gerenciado pode exigir socket explícito sem variáveis de proxy de host. Eles não substituem automaticamente os scripts `install.sh` e `start.sh` já publicados pela interface. O usuário não precisa recriar o ambiente por causa dessa diferença.

**Validação que falta:** após confirmar `Environment published`, iniciar uma **NOVA tarefa Cloud** e verificar git auth, HEAD, proxy/socket, frontend/backend, criação e cleanup de banco temporário e capacidade de revisão independente. A continuidade entre tarefas depende de commits/push GitHub, não de serviços/PIDs ou artefatos do snapshot.

## Dependências e rede

- **Install script versionado:** `scripts/codex_cloud/install.sh`. Usa `npm ci` (frontend) e `./mvnw -s .mvn/local-settings.xml -B -q -DskipTests dependency:go-offline` para aquecer dependências Maven, sem tocar em produção.
- **Start skill (texto):** `docs/codex-autopilot/CLOUD_START_SKILL.md`. Não inicia banco automaticamente; escolhe testes conforme a tarefa.
- **Validação versionada:** `scripts/codex_cloud/verify.sh`, com modos `preflight`, `frontend`, `backend`, `full`. O backend utiliza PostgreSQL 16 **criado para cada execução** com porta dinâmica em loopback e `trap` de limpeza.
- **Network:** começar com **Package managers** (npm/Maven/GitHub), sem full public internet. Só adicionar domínios específicos realmente exigidos por dependências/testes, após verificar necessidade; Playwright browsers podem exigir download de host específico que não vem liberado. Nunca abrir acesso geral para contornar instalação.
- **Secrets:** nenhum secret de produção necessário para instalar e rodar unit tests sintéticos. Não adicionar `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, senha do banco pessoal, Github PAT em claro, API de IA, nem credenciais reais. A conexão GitHub é a integração da conta.
- **Ambiente Docker:** suporte ao executável `docker` não prova acesso ao daemon. A prova é `docker info` e, depois, teste com container **novo**. O smoke deve classificar impedimentos de socket/portas como `BLOCKED_ENV`, sem inventar PASS.
- **Sem GitHub Actions:** o script na nuvem fornece testes independentes de runner do Actions. Ainda assim `CI_NOT_RUN` não equivale a `CI_PASS`, e required checks realmente obrigatórios continuam exigidos para merge.

## Checklist de publicação (preencher com evidência)

- [ ] Ambiente **IWrite — Beta 10 (pessoal)** criado na conta correta, com repo IWrite e privacidade Only me
- [ ] Java 21 e Node 24 comprovados no cloud (comando + saída)
- [ ] npm ci e dependências Maven preparados (com exit codes)
- [ ] `verify.sh preflight` executado e resultado registrado
- [ ] `verify.sh frontend` executado e resultados reais de Vitest, lint e build
- [ ] Docker e PostgreSQL efêmero comprovados via `verify.sh backend`, **ou** registrados como NOT_RUN/BLOCKED_ENV sem esconder lacuna
- [ ] Nenhum segredo ou dado real colocado no ambiente
- [ ] GitHub read/write + PR comments verificados; não confundir autorização de escrita com aprovação formal de reviewer externo
- [ ] Arquivo/branch da PR #310 revisados, sem findings pendentes; depois integrar com merge commit e republicar ambiente da master
- [ ] Ambiente **Publish** selecionado na UI e confirmação **Environment published** obtida
- [ ] Nova tarefa cloud piloto validada, com notebook desligável; armazenar link da task na Issue #309
- [ ] Só então configurar rotina cloud das 06h30 + modo manual, usando `docs/codex-autopilot/PROMPT.md`

## Observações

Codex Cloud publica o filesystem preparado para novas tarefas; mudanças na configuração publicada exigem **Republish**. Tarefas existentes conservam seu próprio estado e não recebem automaticamente a nova configuração. Um checkout/branch/commit feito apenas numa VM isolada não é garantia de persistência entre jobs — fazer commit/push GitHub e registrar checkpoint.

A publicação é feita na UI autenticada da conta; o piloto já confirmou uma tarefa cloud selecionável e capacidade de testes **parciais**. Ainda não há evidência de revisão independente nem automação das 06h30 ativa; reportar **CLOUD_PILOT_PARTIAL / AUTOPILOT_NOT_ENABLED** até os gates da #310 serem satisfeitos.
