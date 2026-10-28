# #304 / Draft PR #307 — remediação dirigida de F1 e F2

28/10/2026. HEAD inicial: `c36b8f65144340d4b2eb5e80702c2fd1764512a2`; base da PR: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Branch existente `agent/orchestrate/issue-304`, inicialmente limpa. Autoridade: [parecer independente 6481888730](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6481888730), instrução explícita do operador e [opção B aprovada na #304](https://github.com/carloshgalves/IWrite/issues/304#issuecomment-6479041541). Skills `tdd` e `iwrite-review` aplicadas. Os seis ciclos do orquestrador continuam encerrados em **6/6**; esta remediação dirigida não reinicia nem amplia esse contador.

## Correções

**F1:** as três negações temporais de `checkOfflineReading` encaminham a invalidação ao mesmo helper usado pela expiração observada no worker. O helper compara identificador do snapshot e época de invalidação ainda armazenados sob `iwrite-offline-commit`, antes de publicar fences. O leitor continua negando A imediatamente; uma preparação autorizada de B, comprometida ou enfileirada antes da comparação, sobrevive. A limpeza é aguardada fora do turno do mutex para evitar aquisição recursiva. O cache público passa de v7 para v8 para distribuir o vault corrigido.

**F2:** somente a limpeza de projeções após sucesso de mutation obsoleta chama `purgeAuthenticatedCaches(client, true)`, usando o parâmetro existente `preserveOfflineWorkingSet`. A projeção obsoleta é removida; o ciphertext posteriormente preparado pelo Owner B permanece legível. Logout, troca efetiva de identidade e negações observadas da identidade atual conservam a invalidação obrigatória.

## TDD e controles negativos executados

Logs locais em `target/issue-304-f1-f2/`; o SHA final do commit que contém este checkpoint é registrado na conversa da PR. Os testes usam apenas canários sintéticos, PBKDF2/AES-GCM reais, vault/worker reais e MutationCache real. As contas e respostas HTTP são fixtures; isso não constitui autorização de backend ou jornada de browser real.

| Prova | Resultado medido | Log |
| --- | --- | --- |
| F1 RED: pausa após leitura real de A; B comprometida/enfileirada; retomada da negação de A | exit 1: seis assertions falham; três controles sem substituição passam | `f1-red.log` |
| F1 GREEN: mesmos nove casos, incluindo expiração, rollback wall/monotônico e troca de identidade | exit 0: 9 passam | `f1-green.log` |
| F2 RED: mutation A em voo, login B, preparação cifrada B, sucesso tardio de A | exit 1: ciphertext B removido; sete controles de limpeza obrigatória passam | `f2-red.log` |
| F2 GREEN: mesma regressão e controles | exit 0: 8 passam | `f2-green.log` |
| Retirar comparação de snapshot/época em cópia temporária | exit 1 por assertion: B comprometida perdida | `negative-f1-global-invalidation.log` |
| Retirar mutex da comparação em cópia temporária | exit 1 por assertion: B enfileirada perde autorização de commit | `negative-f1-comparison-without-mutex.log` |
| Restaurar purge padrão no sucesso obsoleto em cópia temporária | exit 1 por assertion: ciphertext B removido | `negative-f2-stale-success-revokes-current-owner.log` |
| `python3 target/issue-304-f1-f2/negative-controls.py` | exit 0; três mutações detectadas sem timeout/erro de transporte; cópia temporária removida em `finally` | `negative-controls.log`, `negative-controls.json` |

O documento A do teste F1 é tornado awaitable somente na barreira de observação, permitindo a pausa determinística; as decisões de produção e o armazenamento compartilhado não são substituídos. B é preparada pelo fluxo real de gravação cifrada. A barreira `offlineRuntime.hold()` agora aguarda aquisição efetiva do mutex, inclusive quando a adoção de identidade já enfileirou limpeza. A primeira rodada também apresentou erro dessa barreira (`f1-initial-red.log`); o RED conclusivo foi repetido após corrigir a infraestrutura e falhou somente pelas assertions esperadas. O primeiro ESLint apontou `prefer-const`; o ajuste da referência da barreira foi seguido por nova validação final.

## Validação final executada — LOCAL_PASS

Em `web/`:

```bash
npx vitest run src/features/offline/working-set.test.ts src/components/providers/query-provider.test.tsx src/features/offline/reader.test.ts src/features/offline/service-worker.test.ts -t 'QueryProvider|stale reader|reload and local reads|clock rollback after a read|frozen wall clock|rolling the clock back after observed expiry|Owner reopens|observed worker expiry|invalidation and identity/workspace|a late response cannot undo|only reauthorization|expiry after suspension|an observed denial awaiting|failed persistent fence|Owner reader|an open reader loses plaintext|suspension hides plaintext|installed cache|real failed navigation|preparation restores'
npx tsc --noEmit --incremental false
npx eslint public/offline/vault.js public/offline-sw.js src/features/offline/working-set.test.ts src/components/providers/query-provider.tsx src/components/providers/query-provider.test.tsx src/test/offline-runtime.ts
```

Todos exit 0. Vitest: **50 testes passam, 28 fora da seleção**, quatro arquivos; nenhuma suíte completa foi repetida. Logs `focused-final.log`, `types.log`, `lint.log`. `git diff --check` na raiz também exit 0 (`diff-check.log`). Metadados locais em `validation.json`, hashes dos seis arquivos verificados em `validated-web-sha256.json`.

A seleção inclui prazo exato de 72h sem renovação, reabertura Owner após perda de worker/documento em simulação, rollback observável, expiração após suspensão, negação observada e resposta antiga, troca de identidade, sete limpezas com ciphertext real (logout e queries/mutations 401/403/404), limpeza de plaintext no leitor e exclusão de respostas autenticadas do cache público.

## Revisão delimitada e validação pendente

**Spec:** somente F1/F2 corrigidos; opção B, lease original de 72h e risco residual aceito de adulteração de relógio/storage enquanto o browser está fechado preservados. Reabertura local não renova o lease.

**Engineering:** comparação e publicação de invalidação serializadas com commits; sem deadlock na limpeza; regressões exercitam cifras e cache reais, com barreiras determinísticas e controles negativos. TypeScript e ESLint verdes.

**IWrite invariants:** backend, Owner-only, negação editorial, `BookExportService`/autoridade #208 e retenção independente de rascunhos não alterados. Logout e revogação observada continuam vinculantes. Esta autorrevisão delimitada não substitui a nova sessão independente por SHA.

**VALIDATION_BLOCKED / NOT_RUN:** F3 permanece pendente conforme o parecer: instalação real, reinício integral do navegador, concorrência/suspensão do SO, revogação de membership e captura autenticada de telemetria no SHA final exigem host isolado autorizado. Não foram executados nesta remediação. Docker é expressamente proibido pelo operador; nenhum recurso Docker foi criado, reutilizado ou removido. Backend/PostgreSQL, build e suítes completas não foram reexecutados. PostgreSQL 7/7 e Playwright 2/2 históricos continuam **HUMAN-REPORTED**, sem recertificação.

**CI:** resultados locais não comprovam execução de Actions. O status dos runs do SHA final será registrado separadamente na PR, sem inferir billing de steps vazios ou classificar `CI_NOT_RUN` como falha de código. A PR permanece Draft, aguardando review independente e decisões humanas; nenhum merge, deploy ou aceite da PR/#111 é autorizado por este checkpoint.
