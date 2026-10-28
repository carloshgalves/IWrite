# #304 / Draft PR #307 — orçamento temporal no commit de preparação

28/10/2026. HEAD inicial: `1a9e6c8bac7fcaa36ebed3b1dc792a1e6e8bc9e8`; base da PR: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Branch existente `agent/orchestrate/issue-304`, inicialmente limpa. Escopo autorizado: exclusivamente o HIGH de [6482374902](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6482374902). Skills `tdd` e `iwrite-review` aplicadas. Orquestrador encerrado em **6/6**, sem reinício/ampliação. O SHA final é registrado na PR após commit/push.

## Correção

`saveOfflineScene` amostra novamente `Date.now()` e `performance.now()` depois de aguardar o worker e imediatamente antes de persistir o ciphertext, ainda sob `iwrite-offline-commit`. O orçamento consumido é o máximo entre a observação anterior, a continuidade recebida e os tempos finais desde o início da validação. A gravação é negada no limite inclusivo do prazo original, inclusive quando o relógio de parede só avançou uma hora. Rollback de parede observado durante a espera também nega a gravação.

O registro persistido e a âncora documental usam esse mesmo orçamento e a mesma amostra final; nenhuma nova chamada a `performance.now()` desloca a âncora para depois do tempo contabilizado. A substituição de ciphertext continua atômica. Comparação/invalidação de snapshot sob mutex (F1) e purge de mutation obsoleta preservando B (F2) permanecem intactos. Cache público v8→v9 distribui o vault corrigido.

## TDD e controles

Logs e executor dos controles em `target/issue-304-save-clock/`. Testes usam vault/worker reais, PBKDF2/AES-GCM reais e apenas fixtures sintéticas. As barreiras controlam separadamente a execução do handler de seed e a entrega de sua resposta já calculada; não fabricam decisões temporais. O timer de transporte não é avançado, não há sleeps para produzir a corrida e a gravação ainda está pendente ao alcançar a barreira.

| Prova | Resultado observado | Log |
| --- | --- | --- |
| RED no HEAD inicial, processamento/resposta × 0h/72h/73h | exit 1: quatro assertions falham por gravação aceita; dois controles normais passam | `red.log` |
| GREEN da mesma seleção | exit 0: seis passam; nenhum ciphertext gravado nos quatro casos expirados, nem reabertura após restauração/reinício simulado | `green.log` |
| Retenção do tempo consumido em preparação de 71h, com wall +1h | quatro casos passam no conjunto final: perda somente do worker testa a âncora documental; perda de worker/documento testa orçamento persistido; hora restante expira sem renovação | `focused-final.log` |
| Restaurar vault anterior em cópia temporária | exit 1: quatro assertions falham; dois controles normais passam | `negative-stale-save-restored.log` |
| Persistir orçamento anterior em cópia temporária | exit 1: duas assertions falham por leitura aceita após consumir a hora restante | `negative-stale-persisted-budget.log` |
| Usar orçamento anterior na âncora documental em cópia temporária | exit 1: duas assertions falham por reabertura aceita | `negative-stale-document-budget.log` |
| Remover comparação snapshot/época de F1 em cópia temporária | exit 1 por assertion: B comprometida perdida | `negative-f1-global-invalidation.log` |
| Remover mutex de F1 em cópia temporária | exit 1 por assertion: B enfileirada invalidada | `negative-f1-comparison-without-mutex.log` |
| Restaurar purge padrão de F2 em cópia temporária | exit 1 por assertion: ciphertext B removido | `negative-f2-stale-success-revokes-current-owner.log` |
| Executor dos seis negativos | exit 0; seis mutações detectadas por assertions, sem timeout/erro de transporte; workspace temporário removido em `finally` | `negative-controls.log`, `negative-controls.json` |

Uma primeira execução RED mostrou as mesmas quatro assertions, mas `tee` não encontrou a pasta de evidência; a pasta foi corrigida e o RED registrado foi repetido antes de mudar produção. Não foi contado erro de logging como sinal funcional.

## Verificações finais — LOCAL_PASS

Em `web/`, todos exit 0:

```bash
node node_modules/vitest/vitest.mjs run src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/service-worker.test.ts src/features/offline/prepare-offline-scene.test.tsx src/components/providers/query-provider.test.tsx
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js public/offline/vault.js public/offline-sw.js src/features/offline/working-set.test.ts src/test/offline-runtime.ts
```

Vitest: **95/95 testes, cinco arquivos** (vault 51, leitor 16, shell 3, preparação 7, QueryProvider 18). Inclui F1/F2, quotas, negações observadas, identidade/workspace, suspensão simulada, checkpoints e preparação/reabertura normais. Logs `focused-final.log`, `types.log`, `lint.log`. Na raiz: `python3 target/issue-304-save-clock/negative-controls.py` e `git diff --check`, exit 0. Metadados e hashes dos quatro fontes validados em `validation.json` e `validated-web-sha256.json`.

## Autorrevisão delimitada e pendências

**Spec:** sem novos findings no delta contra o HIGH atribuído. Limite original, opção B aprovada na #304 e controle positivo preservados; nenhuma renovação local.

**Engineering:** sem novos findings no delta. Verificação final e commit continuam no mesmo mutex, sem await entre a amostra final e a persistência; ambas as âncoras usam a amostra contabilizada. Negativos comprovam o sinal das regressões e proteções anteriores.

**IWrite invariants:** sem novos findings no delta. Nenhuma alteração em backend, Owner-only, EDITOR, rascunhos, `BookExportService`/#208 ou limpeza de identidade. Evidência temporal observada é acumulada por máximo. Essa autorrevisão não substitui uma nova sessão independente vinculada ao SHA final.

**VALIDATION_BLOCKED / NOT_RUN:** os dois MEDIUM do parecer permanecem pendentes: instalação PWA real, término/reabertura integral do navegador, revogação real de membership, suspensão do SO, concorrência real entre abas e telemetria autenticada no HEAD final. E2E não executado nem aprovado; testes em VM não certificam jornadas reais. Backend/PostgreSQL, build e suítes completas não foram reexecutados. Resultados históricos PostgreSQL 7/7 e Playwright 2/2 continuam HUMAN-REPORTED, sem recertificação.

Nenhum Docker foi executado, nenhum recurso Docker foi acessado/criado/removido. CI do SHA final é registrado separadamente na PR conforme `docs/agents/ci-billing-fallback.md`; resultados locais não comprovam CI. PR permanece Draft, aguardando review independente e decisão humana. Sem aceite da #111, merge ou deploy.
