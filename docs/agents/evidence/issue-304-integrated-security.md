# F3 — contrato de revogação e evidência integrada

Origem: parecer 6511529158, HEAD inicial `bbe6ef6`. Orquestrador permanece 6/6. Não houve revisão independente, merge/deploy nem alteração de BookExportService/#208.

## Investigação antes de criar teste de revogação

A parcela implementada por `SceneService.findOfflineById` exige `BookRelationship.OWNER` depois de READ_MANUSCRIPT. `BookAccessService.accessContextFor` deriva OWNER de `book.owner.id`, antes do papel de colaborador. `BookCollaboratorService.grantLocked` rejeita o Owner como colaborador; `remove` remove apenas uma associação de colaborador. Remover um colaborador não retira ownership e esse colaborador já não podia preparar offline.

Os contratos `BookRequest`/`BookUpdateRequest` e `BookController` não oferecem transferência/revogação de ownership. Não há controller de remoção/alteração de TenantMembership; no código de produção, ownership só é atribuído na criação do Book e no fixture demo. `AuthenticatedCurrentUserProvider.requireMembership` e `AuthSessionService.currentSessionUser` relêem membership persistida e negam sua ausência, mas isso não estabelece uma transição pública de revogação do Owner.

**VALIDATION_BLOCKED_CONTRACT:** não há transição de permissão disponível no contrato atual que permita ao Owner preparar e depois sofrer revogação de membership/ownership. Não foi inventada API administrativa nem feito DELETE SQL para simular uma transição de domínio inexistente. Logout, remoção de cena e chamada direta ao vault não são tratados como revogação. O gate de revogação integrada da #111/F3 continua pendente até existir uma transição aprovada e implementada, ou uma decisão explícita sobre esse limite do escopo Owner. Isso não muda o gate do beta #274.

## Jornadas implementadas

`offline-integrated-security.e2e.ts` usa dois documentos reais no mesmo contexto e respostas reais do backend, com barreiras explícitas antes da entrega. Cobre 200 autorizado antigo de A e 401 de sessão antigo de A chegando após autorização/preparação válidas da conta B, com hashes do ciphertext e leitura de B. Cobre também 401 efetivamente observado antes da entrega de um 200 antigo: ciphertext não pode reaparecer, reader fica oculto e API nunca entra em CacheStorage. Nenhum grant local ou resposta autorizada fabricada. **Esses cenários de sessão/identidade não fecham o gate de membership acima.**

`offline-authenticated-telemetry.e2e.ts` autentica, cria manuscrito/título sintéticos, prepara pelo endpoint Owner e abre offline. A coleta começa antes da autenticação e não é apagada. Console e egress de telemetria são inspecionados em memória; o sink OTLP também inspeciona traces/logs reais do Java Agent fixado pelo Dockerfile. Somente contagens, flags e hashes saem do sink. A requisição funcional de login/manuscrito não é confundida com telemetria. Senhas efêmeras também integram os canários inspecionados. O canal negativo separado injeta deliberadamente três canários sintéticos no coletor e exige detecção sem zerar a evidência normal. `offline-isolation.e2e.ts` perdeu a antiga prova sintética de telemetria.

Executor #299: modos `--integrated` e `--telemetry` em `scripts/testing/verify-owner-offline-e2e.sh`; a implementação #307 contém os testes/coletor. `--telemetry` exige IWRITE_TEST_OTEL_AGENT com SHA-256 `9d6bc2ad8dd8fb7f730984988e57b8ac0a82d81c7b3b8ae795378718733a509d` (agente 2.30.0 do Dockerfile), exportação apenas a loopback, nenhum header capturado, PostgreSQL tmpfs novo e teardown. É captura de teste isolada, não configuração de produção. Evidência executada, exit codes e SHA são registrados na matriz final; implementar não equivale a executar.

## Checkpoint da retomada — duas abas executadas

Retomada em 2026-10-30 UTC, branch existente limpa em `0c5bdd9b92f6c3e7552a1452e374ffffaf062a87`, igual ao remoto. F1 já estava validada/publicada em `3477186`; nenhuma etapa F1 ou revisão independente foi reiniciada. Os testes F2/F3 estavam implementados, mas o E2E integrado anterior não chegou a executar assertions, e os logs das suítes amplas não tinham resumo/exit/cleanup final. Esses registros foram preservados como inconclusivos.

O primeiro E2E retomado reproduziu duas expectativas incorretas do teste: a troca A/B desmonta o formulário de preparação de A, e o reader pode publicar invalidação depois da mensagem de reconexão. A correção observa a entrega HTTP real e os estados de bloqueio, mantendo hash, descriptografia de B, ausência de ciphertext após negação e exclusão de APIs do CacheStorage. Uma espera adicional pelo término do corpo do 401 interceptado travou a segunda rodada; foi removida. Nenhum código de produto foi alterado.

GREEN: **4/4 Playwright, exit 0**, em `target/host-e2e-20261030T023309Z-4922-785/playwright.log`; inclui setup e três cenários. Builds backend/frontend exit 0; teardown `[cleanup] PASS`, zero containers/volumes/networks de teste. Registro do executor em `target/issue-304-resume/integrated-final.log`. TypeScript completo, ESLint completo e `git diff --check`: exit 0.

A execução validou a base `0c5bdd9` mais somente o teste integrado com SHA-256 `86740d5fa079ac0d45e0980f72cf71c236158272b09f858ddf53512200d5ffc2`, idêntico ao arquivo deste checkpoint. Uma cópia local do runner #299 verificou exatamente esse caminho/hash pendente antes de provisionar infraestrutura nova; o runner da #299 não foi alterado. Os anexos de browser contêm o SHA base, hashes e estados, sem grants fabricados. A evidência não deve ser descrita como uma execução em checkout limpo de um commit posterior.

Autorrevisão delimitada: Spec — três cenários de sessão/concorrência executados, sem alegar revogação; Engineering — sincronização por resposta HTTP e estado observável, sem depender de toast desmontado; invariantes — preservação de B e limpeza após negação mantidas, sem mudança em autoridade, lease, exportação/#208 ou rascunhos. Isso não substitui revisão independente. Revogação e suspensão continuam bloqueadas abaixo; telemetria será registrada separadamente.

## Captura autenticada e recibos persistidos — LOCAL_PASS

Em `target/host-e2e-20261030T024707Z-11122-27332/`: **5/5 Playwright, exit 0**, incluindo setup, telemetria autenticada e os três cenários integrados. O Java Agent fixado capturou **32 lotes de logs / 161 de traces**, com spans de login e preparação offline, `leaks=0` e `negative_control_detected=true`. O runner também verificou os logs dos processos sem imprimir linhas/canários. Builds e teardown: exit 0 / `[cleanup] PASS`. JVM limitada a 384 MiB. Resumo sanitizado SHA-256 `cdd20ba0612d8b8d70f0c38319891557c1ce0aa6498bdaea8b1efd901b9d1809`; log Playwright `201c39ad47ca5c57ed7d3e6f926e151498755f07a1cce55b9285f7d41d1cd49b`.

Os JSONs de evidência agora são gravados no output do teste e anexados por caminho: o reporter `line` não preservava os anexos inline de testes aprovados. A barreira do 401 usa `times: 1`, para não interceptar a revalidação legítima de B durante o teardown. A primeira execução conjunta revelou essa race do fixture; seus logs foram preservados, sem classificá-la como PASS.

Comando reproduzível dos controles: `python3 scripts/testing/verify-offline-telemetry-controls.py`, na raiz. **Exit 0**: oito vazamentos sintéticos detectados nas rotas normais OTLP de logs/traces, incluindo gzip e credencial efêmera; canal negativo separado também detectado. Três mutantes em cópias temporárias falham por AssertionError: contador normal desativado, gzip não decodificado, canários de credencial omitidos. Quatro processos encerrados e diretório temporário removido. Esse controle testa o coletor, sem afirmar vazamento na aplicação.

Vínculo de fonte: base real `6fd9c17825107d4134dee580a0825e6f42171f24` mais hashes conferidos antes da execução: helper de evidência `38a8a696b4cb79588b0fae5dbcd35d12cf83c721492922441d785ffff00e9bd1`, teste integrado `978277dcafe3061950fb379e1c0be7512b923d6a9a1b89a66b63a6702134c5dc`, teste de telemetria `ebd2db75511cf146aadc07560a48ca3bafefdd0f10ca23de4019d7e81583fe6d`, controles `f5745426414accf57ddcc3ed9fb60919114f519f97d407fc8642603014898aa9`. O manifesto local também registrou o teste PWA pendente, que não integra esse PASS. A cópia local do runner selecionou os dois specs em sequência; o runner #299 permanece intacto. TypeScript, lint dos fontes alterados e diff check: exit 0. Nenhuma nova revisão independente.

## Suspensão real — VALIDATION_BLOCKED_HOST

Preflight de `python3 scripts/testing/record-offline-host-suspension.py --preflight`: exit 2, kernel WSL2. O guest WSL não certifica suspensão física do Windows. Não executamos suspend, stopAllWorkers, pause de processo ou timer como substituto de suspensão do SO.

Procedimento controlado no host:

1. Checkout limpo do SHA publicado; stack nova isolada pelo executor, Chrome em perfil dedicado e fixture Owner real. Preparar e abrir cena offline; registrar SHA, versão do browser, PID, grant validado/expiração e horários com logs sanitizados. Nunca registrar cookies/senha/payload.
2. Em Linux nativo, iniciar `python3 scripts/testing/record-offline-host-suspension.py --output <arquivo-local>.json` **na worktree exata**; esperar WAITING_FOR_OPERATOR. O operador suspende/retoma fisicamente o host. O recorder compara CLOCK_BOOTTIME e CLOCK_MONOTONIC (gap >=3s), de forma que parar navegador/processo não passa. Registrar só recurso de teste e receipt no mesmo SHA. Em Windows, coletar os eventos reais de Kernel-Power/Power-Troubleshooter e correlacionar timestamps, processo e SHA; WSL power-state não é prova equivalente.
3. Confirmar comportamento visível e prazo original ao retomar. Para comprovar expiração durante suspensão sem alterar o relógio do SO, repetir com lease próximo do vencimento e retomada após seu deadline real. Exigir artigo oculto, desbloqueio negado e nenhum repovoamento. Clock emulado serve para regressão determinística, não para afirmar que 72h físicas transcorreram.
4. Coletar os registros, shutdown da stack e `[cleanup] PASS`. Até esses passos ocorrerem, a existência do recorder ou de testes de visibility/timer não fecha suspensão real.
