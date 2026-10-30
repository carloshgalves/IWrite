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

## Suspensão real — VALIDATION_BLOCKED_HOST

Preflight de `python3 scripts/testing/record-offline-host-suspension.py --preflight`: exit 2, kernel WSL2. O guest WSL não certifica suspensão física do Windows. Não executamos suspend, stopAllWorkers, pause de processo ou timer como substituto de suspensão do SO.

Procedimento controlado no host:

1. Checkout limpo do SHA publicado; stack nova isolada pelo executor, Chrome em perfil dedicado e fixture Owner real. Preparar e abrir cena offline; registrar SHA, versão do browser, PID, grant validado/expiração e horários com logs sanitizados. Nunca registrar cookies/senha/payload.
2. Em Linux nativo, iniciar `python3 scripts/testing/record-offline-host-suspension.py --output <arquivo-local>.json` **na worktree exata**; esperar WAITING_FOR_OPERATOR. O operador suspende/retoma fisicamente o host. O recorder compara CLOCK_BOOTTIME e CLOCK_MONOTONIC (gap >=3s), de forma que parar navegador/processo não passa. Registrar só recurso de teste e receipt no mesmo SHA. Em Windows, coletar os eventos reais de Kernel-Power/Power-Troubleshooter e correlacionar timestamps, processo e SHA; WSL power-state não é prova equivalente.
3. Confirmar comportamento visível e prazo original ao retomar. Para comprovar expiração durante suspensão sem alterar o relógio do SO, repetir com lease próximo do vencimento e retomada após seu deadline real. Exigir artigo oculto, desbloqueio negado e nenhum repovoamento. Clock emulado serve para regressão determinística, não para afirmar que 72h físicas transcorreram.
4. Coletar os registros, shutdown da stack e `[cleanup] PASS`. Até esses passos ocorrerem, a existência do recorder ou de testes de visibility/timer não fecha suspensão real.
