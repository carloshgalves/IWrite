# PR #307 — F1 / parecer 6511529158

Base reproduzida: `bbe6ef6a22180f7458136f4e3bac3474f4cab793`. Sem reiniciar orquestrador (6/6), merge/deploy ou nova revisão independente.

O worker limitava as âncoras históricas ainda dentro do lease a 128. A nova confirmação `OFFLINE_CLOCK_COMMIT` é emitida somente depois da substituição atômica no storage e da conferência de identidade/snapshot sob Web Lock. Ela retira apenas âncoras de sequência anterior à candidata confirmada. `OFFLINE_CLOCK_ABORT` retira somente o UUID da candidata que falhou. Assim, uma confirmação antiga não retira B, e uma falha/timeout não retira a cópia retida. O limite defensivo de 128 candidatas simultâneas permanece; substituições confirmadas não o esgotam. Uma confirmação perdida pode reter evidência extra até a próxima confirmação. A ausência de worker após reinício continua sujeita à opção B; não há relógio confiável com navegador fechado.

O prazo original de 72h e o tratamento anterior de timeout/erro de leitura não mudaram. Cache público v10 → v11 entrega o vault atualizado. Nenhuma mudança backend, schema, exportação ou BookExportService/#208.

## Evidência reproduzível

Em `web/`, executar Vitest para `src/features/offline/anchor-replacement.test.ts`. RED no worker base: exit 1, 1 assertion falha (substituição 129), 4 controles passam. GREEN inicial com working-set e clock-communication: exit 0, 75/75. GREEN ampliado: exit 0, 130/130 em 8 arquivos, incluindo 140 substituições com PBKDF2/AES-GCM reais, 300 candidatas abortadas, mensagens antigas A/B, quota, falha de escrita, timeout de processamento/resposta, reinício, relógio e lease original. São testes de contrato em VM/documento, **não prova PWA ou E2E**.

`python3 scripts/testing/verify-offline-anchor-controls.py`: exit 0. Quatro negativos em cópia descartável: worker base satura; confirmação antes da escrita perde proteção após falha; confirmação sem ordem apaga B; aborto global apaga a retida. Cada mutante resulta em exit 1 com AssertionError, sem timeout/erro de infraestrutura. Cópia removida em finally, `[cleanup] PASS`.

TypeScript (`--noEmit --incremental false`), ESLint dos fontes alterados e `git diff --check`: exit 0. Logs locais em `target/issue-304-f1/`; o comentário de checkpoint vincula commit, hashes e estes resultados. Suítes completas e testes integrados são registrados separadamente após F2/F3. Autochecagem delimitada dos invariantes acima; nenhuma nova revisão independente foi iniciada.
