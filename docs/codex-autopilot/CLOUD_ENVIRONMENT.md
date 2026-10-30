# IWrite — preparar e publicar ambiente Codex Cloud (conta pessoal)

**Status:** configuração no repositório; **ambiente da conta ainda não publicado/validado**. Criar e publicar requer a UI do Codex na conta pessoal. Só usar `carloshgalves/IWrite`, nunca conectar o CRM empresarial neste ambiente.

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

A publicação efetiva não pode ser concluída pelo arquivo versionado: necessita controle da UI autenticada desta conta. Sem evidência dos checks acima, reportar **PREPARED_IN_REPO / NOT_PUBLISHED** e nunca afirmar que a execução agendada está ativa.
