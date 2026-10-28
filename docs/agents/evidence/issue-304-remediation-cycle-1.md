# #304 / PR #307 — remediação Owner-offline, ciclo 1

28/10/2026. Base: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. HEAD inspecionado e preservado: `b5436a411a88ad032c84cad94ef0fdf43d8ed73c`. Alterações locais sem commit/push. PR continua Draft; esta evidência não certifica a PR ou a conclusão da #304. Sem merge, deploy, encerramento de Issue ou alteração externa.

Escopo: somente os quatro achados confirmados fornecidos pelo operador. Lidos #304, discussão e HEAD da PR #307, CONTEXT, arquitetura, ADRs e regras de qualidade; aplicado TDD e iwrite-review. O comparativo com master mantém a partição Owner existente e não amplia o WIP editorial. A pasta de evidência externa indicada pelo operador foi apenas inspecionada; os novos logs ficam dentro desta worktree em `target/issue-304-remediation/` (ignorado pelo Git).

## Correções e limites

1. **Falha transitória na reconciliação:** o início da verificação cerca respostas pendentes e bloqueia os caches online. A exclusão do ciphertext fica reservada a uma resposta online aceita ou negação observada, com verificação da geração capturada. `/me` com erro não dispara refetch de domínio nem renova timestamps. A mesma separação vale para o evento `online` no leitor estático. Logout, mudança aceita de identidade/workspace e negação observada mantêm a limpeza. Uma resposta `/me` atrasada, tanto no leitor quanto na reconciliação React, não apaga a preparação posterior de outra identidade.
2. **Commit entre abas:** todas as substituições de ciphertext passam pelo mesmo Web Lock da origem. A invalidação cerca imediatamente; B não consegue fazer um commit durante a seção crítica de A. Se B invalida entre a última checagem de A e sua escrita, A continua inválida e B grava depois, preservando sua cópia. Sem Web Locks, a preparação falha fechada, sem fallback de escrita desbloqueada. Quota continua preservando o ciphertext anterior. O teste adversarial intercepta exatamente a escrita de A e tenta o commit de B; não confunde ausência de divulgação com ausência de perda de dados.
3. **Continuidade do relógio:** o service worker mantém somente IDs aleatórios de snapshots e orçamento decorrido em memória. Nenhum conteúdo, senha, chave ou namespace é enviado pelo canal de relógio. Abrir uma cópia exige uma âncora dessa instância ainda viva; iniciar/reiniciar/substituir o worker não restaura âncoras do armazenamento. Sem continuidade, há `revalidation-required`, conteúdo oculto e necessidade de nova preparação online. Um contexto JavaScript novo com o relógio em +2h e o lease externamente vencido é negado sem restaurar ou apagar o ciphertext. O caso positivo recarrega o módulo com o worker ainda vivo e conserva o deadline original.
4. **Validação do leitor:** adicionados testes de comportamento de suspensão simulada, invalidação recebida de outra aba, logout/troca/revogação, respostas tardias e captura de chamadas de rede/console com canários sintéticos. Uma variante enfraquecida do leitor que envia o texto em telemetria é detectada. Novos cenários Playwright persistem abas reais, resposta HTTP atrasada, pausa pelo debugger no commit e captura de rede/console. O cenário PWA usa `PWA.install`/`PWA.launch` reais, exige `display-mode: standalone`, encerra o worker e exige negação da consulta sem continuidade; não usa emulação de display como evidência de instalação.

**Limitação deliberada:** o worker pode ser descartado pelo navegador antes de 72h. A instalação PWA não garante sua sobrevivência. Shell e navegação podem continuar offline, mas desbloquear o manuscrito passa a exigir revalidação online. Interface de preparação e leitor informam essa limitação. Conteúdo preparado antes desta mudança, sem âncora volátil, também exige preparar novamente. O cache público foi versionado para v2.

Não se inventou um relógio confiável offline. `performance.now()` com continuidade de processo e high-water de wall clock cobrem o modelo observado; não provam tempo real contra SO hostil ou restauração integral de processos. O requisito de acesso por 72h após encerramento do navegador permanece limitado por esta política de negação. Não há aceite de produto implícito para relaxar o requisito.

Mantidos o deadline máximo de 72h, AES-GCM/PBKDF2, uma cena mínima, ausência de chave persistida, retenção independente dos rascunhos de sete dias e endpoint Owner-only. Nenhuma mudança backend, editorial, de IA, de exportação ou na autoridade de `draftScope`.

## Evidências locais

Todos os comandos abaixo partem de `web/`, com `node node_modules/vitest/vitest.mjs run ... --reporter=dot`. Somente testes focados; nenhuma suíte completa de navegador/backend foi repetida.

| Ciclo | Seleção / comando | Resultado observado |
| --- | --- | --- |
| RED foco | `src/features/auth/session-sync.test.tsx -t 'backend unreachable'` | exit 1: ciphertext tornou-se `null` após foco com erro de rede |
| RED commit | `src/features/offline/working-set.test.ts -t 'stale commit queued'` | exit 1: A confirmou commit apesar da fila de invalidação |
| RED relógio | `src/features/offline/working-set.test.ts -t 'fresh browser clock'` | exit 1: retornou `ready` em vez de `revalidation-required` |
| RED leitor atrasado | `src/features/offline/reader.test.ts -t 'delayed /me'` | exit 1: resposta antiga removeu a cópia B |
| RED reconciliação atrasada | `src/features/auth/session-sync.test.tsx -t 'late reconciliation answer'` | exit 1: resposta antiga removeu a cópia B |
| Verificação offline final | `src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/prepare-offline-scene.test.tsx` | exit 0, 28 casos: prazo, cifragem, quota, continuidade, interleavings, leitor e preparação |
| Reconciliação final | `src/features/auth/session-sync.test.tsx` | exit 0, 17 casos incluindo troca, logout, 401, foco, respostas tardias e falha de rede |
| Seleção durante a correção | `src/features/auth/session-sync.test.tsx -t 'late reconciliation answer\|backend unreachable\|401 durante'` | exit 0, quatro casos selecionados |
| Regressões intermediárias | working-set, prepare-offline-scene, service-worker, session-sync, session-cache | exit 0, 42 casos antes da última proteção de reconciliação; não é execução de suíte completa nem prova adicional de browser |
| Controles negativos isolados | cinco enfraquecimentos em cópias `/tmp/iwrite-304-controls-*` | cada seleção retornou exit 1 na assertion esperada; cópias removidas em `finally` |
| Telemetria negativa | leitor real em DOM e variante que envia canário | exit 0: captura normal sem valores privados; variante detectada |
| TypeScript | `node node_modules/typescript/bin/tsc --noEmit` | exit 0 |
| ESLint | somente arquivos tocados de produção, testes e helpers | exit 0 |
| Descoberta Playwright | `node node_modules/@playwright/test/cli.js test e2e/offline-isolation.e2e.ts e2e/offline-installed.e2e.ts --list` | exit 0: oito cenários novos listados, mais setup; **nenhum browser executado** |
| Diff | `git diff --check` | exit 0 |

Logs RED, verificações focadas, negativos e metadados ficam em `target/issue-304-remediation/`. `negative-controls.py` cria cópia isolada, enfraquece somente essa cópia e a remove; `negative-controls.json` registra seleções e exit codes. Controles: excluir no foco; remover mutex; aceitar orçamento persistido sem continuidade; invalidar incondicionalmente no leitor atrasado; invalidar a geração atual na reconciliação atrasada. A captura de telemetria tem ainda controle sintético persistido nos testes.

## Lacunas e revisão

- **NOT_RUN:** execução dos novos Playwright, instalação/lançamento PWA em Chrome completo e suspensão real do sistema. A evidência local de DOM/VM e a descoberta de testes não substituem essas verificações. Para o teste de instalação no host autorizado: `IWRITE_PWA_INSTALL_E2E=1 node node_modules/@playwright/test/cli.js test e2e/offline-installed.e2e.ts --project=chromium --no-deps --reporter=list`, com `E2E_BASE_URL` apontando ao servidor da versão desta worktree. O teste usa perfil temporário, desinstala a PWA e remove o perfil em teardown. Os testes sintéticos de armazenamento não certificam HTTP/auth/backend.
- **CI_NOT_RUN para este diff:** sem commit/push ou workflow novo; sem inferência de billing. Suites completas e build não foram repetidos conforme o escopo. Resultados anteriores de 7/7 PostgreSQL e 2/2 Playwright permanecem **HUMAN-REPORTED**, sem recertificação independente.
- **Externo #208, não alterado:** a autoridade preexistente de exportação impede certificar negação HTTP de exportação editorial. Não corrigida nem usada como justificativa para ampliar este trabalho.
- Nenhum Docker, banco, volume ou rede foi invocado, criado, alterado ou reutilizado. Os controles em `/tmp` foram removidos; logs locais intencionalmente retidos. Nenhum arquivo protegido foi alterado. O relatório HTML gerado pela descoberta Playwright foi restaurado ao HEAD.
- Revisão `Spec`: os três defeitos de produção têm regressões locais; instalação e execução real dos novos cenários permanecem pendentes, e o funcionamento após perda de continuidade está explicitamente limitado. `Engineering`: mutex de origem cobre os writers, timeout/canais são limpos, ciphertext não é reescrito em checkpoints, cache público versionado. `IWrite invariants`: nenhuma autoridade foi movida ao navegador, nenhuma mudança em rascunhos/exportação/editorial, e dados privados não entram no canal do relógio. Não há certificação integral da #304, de segurança da PR ou de release. Decisão de merge/release permanece humana e o beta #274 não recebe novo gate.
