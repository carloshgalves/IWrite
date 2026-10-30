# F2 — instalação e relançamento Owner

Origem: parecer 6511529158, base `bbe6ef6`. O teste `web/e2e/offline-installed.e2e.ts` agora autentica Owner real e cria a cena via backend, usando a UI de preparação e a resposta autorizada `/api/scenes/{id}/offline`. Não usa `prepareSyntheticScene`, grants locais nem `stopAllWorkers`.

Chrome gráfico instala via CDP PWA.install num perfil temporário exclusivo. O teste registra PID e versão do SHA, fecha o contexto persistente (processo inteiro), verifica ESRCH do PID, relança no mesmo perfil, exige about:blank inicial e ativa offline antes de PWA.launch. Exige standalone, cena legível, zero respostas API bem-sucedidas após relançar e hash de ciphertext inalterado. Reabertura/desbloqueio preservam o deadline; document clock control testa 72h exatas, 73h e rollback observado. Cada cenário tem perfil novo e remoção em finally; as credenciais/cookies e payload protegido não são anexados.

## Estado medido: VALIDATION_BLOCKED_HOST

Preflight em 2026-10-30 UTC: Linux 6.18.54.1-microsoft-standard-WSL2; DISPLAY=:0 e socket X0 presentes; **google-chrome e google-chrome-stable ausentes**. `bash scripts/testing/verify-owner-offline-e2e.sh <worktree-304> --pwa` resulta em exit 2: `System Google Chrome required for PWA installation test; no automatic browser install.` Não houve instalação, processo de PWA ou relançamento. **Não PASS**. TypeScript/ESLint verificam o código, não a jornada gráfica.

## Procedimento no host autorizado

1. Disponibilizar Google Chrome estável com suporte ao domínio CDP PWA e sessão gráfica autorizada. Usar a branch existente no SHA publicado, dependências frontend presentes e imagem `postgres:16` já disponível.
2. A partir da worktree #299, executar `bash scripts/testing/verify-owner-offline-e2e.sh <worktree-304> --pwa`. O executor provisiona frontend/backend e PostgreSQL temporário via tmpfs, com teardown registrado antecipadamente. Não usar a Compose persistente.
3. Verificar quatro cenários, anexos `installed-owner-process-evidence`, SHA, PID encerrado, instalação reconhecida, standalone, zero API após relançar, validade/deadline originais, ciphertext hash antes/depois, negação nos limites e `[cleanup] PASS`. Guardar logs sanitizados e hashes dos artefatos. Falha de CDP/PWA.install ou lançamento deve continuar FAIL/VALIDATION_BLOCKED, jamais ser substituída por inspeção de manifest.
4. Se CDP PWA estiver indisponível nesse Chrome, executar os mesmos passos pela instalação nativa do menu, encerrar todos os processos desse perfil e reabrir pelo atalho instalado com rede desabilitada; registrar versão, vídeo sem credenciais/conteúdo real, PID/horários e deadline. Essa prova manual não foi executada nesta sessão.

Limite aceito da opção B: controle de parede em documento não prova passagem de 72h reais nem relógio confiável com navegador fechado. Restauração coordenada de relógio e storage com navegador fechado continua fora da garantia. Suspensão real do SO é um gate separado de F3.
