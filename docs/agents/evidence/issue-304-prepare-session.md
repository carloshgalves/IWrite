# #304 / Draft PR #307 — sessão na preparação offline

28/10/2026. HEAD inicial: `0f199ae7505ab2f7cafe86471cbe87c03f97c185`; base da PR: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Branch existente `agent/orchestrate/issue-304`, inicialmente limpa. Escopo exclusivo: HIGH do [review 6483400531](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6483400531), conforme a [triagem 6483426166](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6483426166) e a [Issue #304](https://github.com/carloshgalves/IWrite/issues/304). Skills `tdd` e `iwrite-review`. Orçamento do orquestrador permanece encerrado em **6/6**, sem reinício ou ampliação. O SHA final e a consulta de CI são registrados na PR após commit/push.

## Correção delimitada

`PrepareOfflineScene` executa instalação do shell e requisição protegida dentro de `useMutation`, acionada por `mutateAsync`. O `MutationCache.onMutate` existente registra a geração antes da primeira espera assíncrona; o `MutationCache.onError` existente encerra a sessão no 401 atual e ignora erros de uma geração anterior via `isStaleMutation`. Nenhum mecanismo paralelo de limpeza foi criado, e `QueryProvider`/`session-cache` não foram alterados.

O token de validação e `rejectOfflineValidation` permanecem no fluxo para negações observadas; a comparação de identidade/época existente protege a cópia posteriormente autorizada de B. A senha local permanece na closure do submit, fora das variáveis e resultados retidos pela mutation. O estado de preparação continua cobrindo também a gravação cifrada. Backend, autoridade Owner/EDITOR, prazo e retenção não foram alterados.

## TDD e controles

Logs e executor local em `target/issue-304-prepare-session/`. A regressão integra o componente, `QueryProvider`, `SessionGuard`, login/adoção de sessão, caches e armazenamento reais. Somente HTTP/instalação e navegação são simulados; o worker roda em VM com Web Locks simulados, e PBKDF2/AES-GCM são reais. Isso não constitui E2E nem prova concorrência entre navegadores. Todas as fixtures privadas são sintéticas.

| Prova | Resultado observado |
| --- | --- |
| RED no HEAD inicial (`red.log`) | exit 1: 401 da preparação mantém sessão/cena; a assertion exige sessão null. Controle com 401 por query global passa. |
| GREEN após integração (`green.log`) | exit 0: os mesmos dois cenários e os sete testes anteriores de preparação passam (9/9). |
| Regressões de sessão (`session-controls.log`) | exit 0, 9/9: 401 atual limpa sessão, projeções e drafts e oculta cena; 401/403/404 tardios de A após login e preparação de B preservam sessão, cena, draft e ciphertext exato de B; 403/404 atuais removem a cópia offline; falha de rede preserva drafts/cópia sem renovar lease; 200 Owner prepara normalmente. |
| Restaurar componente anterior em cópia temporária | exit 1 por assertion de sessão não invalidada; controle de query global passa. |
| Remover somente a guarda `isStaleMutation` em cópia temporária | exit 1 por assertion: o 401 antigo encerra indevidamente a sessão B. |
| Omitir invalidação de 403/404 no provider e rejeição local em cópia temporária | exit 1: os dois testes detectam cópia ainda acessível após negação. |
| Apagar drafts em erro de rede em cópia temporária | exit 1 por assertion: o draft esperado desaparece. |
| Executor dos quatro negativos (`negative-controls.log/json`) | exit 0: quatro alterações detectadas por assertions, sem timeout, unhandled rejection ou erro de transporte; workspace temporário removido em `finally`. |

## Verificações locais

Comandos em `web/`:

```bash
node node_modules/vitest/vitest.mjs run --maxWorkers=2 src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/service-worker.test.ts src/features/offline/prepare-offline-scene.test.tsx src/features/offline/prepare-offline-session.test.tsx src/components/providers/query-provider.test.tsx src/features/auth/session-cache.test.ts src/features/auth/session-sync.test.tsx src/features/auth/components/session-guard.test.tsx src/features/scenes/drafts/draft-store.test.ts
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js src/features/offline/prepare-offline-scene.tsx src/features/offline/prepare-offline-scene.test.tsx src/features/offline/prepare-offline-session.test.tsx
```

Vitest final: **LOCAL_PASS**, exit 0, **154/154 testes em dez arquivos** (`focused-final-rerun.log`), incluindo F1/F2, limites temporais e as nove regressões de sessão. TypeScript e ESLint: **LOCAL_PASS**, exit 0 (`types.log`, `lint.log`).

A primeira execução ampliada, sem limitar workers e concorrendo com outras verificações, retornou exit 1: **153/154** (`focused-final.log`). O teste preexistente `SessionGuard > logout encerra a sessão, limpa o cache e volta ao login` observou sessão ainda presente na assertion final. O arquivo passou isoladamente, **22/22**, tanto no código atual quanto numa cópia temporária restaurada ao HEAD inicial (`session-guard-confirmation.log`, `session-guard-baseline.log`, ambos exit 0; cópia removida). A falha não foi reproduzida nessas execuções; a causa não foi determinada. Nenhum teste ou implementação de logout foi alterado para obter verde.

Na raiz: `python3 target/issue-304-prepare-session/negative-controls.py` e `git diff --check`, ambos exit 0. A pasta `target/` contém os logs locais; esta nota preserva os resultados no Git.

## Autorrevisão delimitada e pendências

**Spec:** sem novos findings no delta contra o HIGH atribuído. Revogação de sessão observada usa a limpeza vigente; falha de rede e expiração offline não eliminam a retenção independente dos drafts. Nenhuma ampliação da #304.

**Engineering:** sem novos findings no delta. Reutilização do mecanismo global, sem duplicar limpeza ou introduzir abstração de sessão. A senha não entra no cache de mutations. Controles negativos demonstram sinal para omissão de tratamento, perda da guarda de geração, negação ignorada e limpeza indevida de drafts.

**IWrite invariants:** sem novos findings no delta. 401 atual retira a projeção autenticada; negações antigas não revogam B; 403/404 atuais invalidam o working set opcional sem transformar essa preparação em autoridade de edição. `BookExportService`/#208 e as proteções temporais/F1/F2 anteriores não foram alterados. Esta autorrevisão não substitui nova revisão independente vinculada ao SHA final.

**VALIDATION_BLOCKED / NOT_RUN:** os dois MEDIUM do review permanecem pendentes: instalação PWA real com preparação autorizada pelo backend, fechamento/reabertura integral do navegador, concorrência real entre abas, suspensão do SO, revogação real de membership e telemetria autenticada no HEAD final. E2E não executado nem aprovado. Backend/PostgreSQL, build e suítes completas não foram executados nesta correção. Resultados históricos PostgreSQL 7/7 e Playwright 2/2 permanecem HUMAN-REPORTED, sem recertificação. CI é evidência separada das validações locais; não declarar aprovação a partir de jobs sem steps.

Nenhum Docker foi executado ou recurso Docker acessado/criado/removido. PR permanece Draft, sem aceite da #111, merge ou deploy; revisão independente e decisão humana continuam pendentes.
