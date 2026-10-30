# #304 / PR #307 — remediação Owner, ciclo 2

Base e HEAD ainda em `4c0f4b5205516f9978634c53071ae5359377ac63`; alterações locais sem commit/push. Merge base com `master`: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Este documento complementa o ciclo 1, sem converter sua limitação de relógio em aceite de produto. **Parecer: FINDINGS; disponibilidade e validação em host continuam pendentes.**

Aplicados `diagnosing-bugs`, `tdd` e `iwrite-review` somente aos achados enumerados. Preservados endpoint Owner-only, negação editorial, lease máximo fixo de 72h e rascunhos independentes de sete dias. Nenhuma mudança backend, exportação, IA, domínio editorial ou autoridade de `draftScope`.

## Correções locais

- **Negação após suspensão:** o token captura namespace, geração persistida de invalidação e ID do snapshot consultado. A negação não depende do fence transitório. O leitor real em VM reproduziu o retorno do conteúdo depois de `401`; a preparação React reproduziu a sobrevivência da cópia depois de `404`. Os testes agora exigem negação nesses interleavings e preservam separadamente uma preparação posterior autorizada, inclusive no mesmo namespace e sem suspensão. A comparação final participa do mutex dos commits; um novo desbloqueio aguarda essa fila, evitando acesso enquanto a negação aguarda um writer. O fence imediato oculta leitores abertos e cerca respostas anteriores.
- **Limpeza antiga versus preparação posterior:** invalidação cerca imediatamente pelo EPOCH; exclusões passam pelo mesmo Web Lock dos commits. Dentro do lock, conferem a geração e o ciphertext capturados, sem apagar outro snapshot. A adoção do namespace recebe um nonce de escrita; isso impede que uma limpeza pendente retire o OWNER readotado antes de seu commit. O formato v2 anterior de OWNER continua legível. Falha na escrita de EPOCH ainda permite a exclusão cercada pelo mutex. Sem Web Locks não há fallback de exclusão concorrente nem de preparação: o ciphertext cercado pode permanecer armazenado, sem acesso. Limpeza assíncrona indisponível não equivale a remoção física concluída.
- **Distribuição:** cache público incrementado para v3 para entregar o vault corrigido. O worker continua sem conteúdo, senha ou chave; nenhum relógio persistente foi promovido a fonte confiável de tempo.

Os testes de concorrência usam módulos/VMs separados com armazenamento e mutex compartilhados. Barreiras instrumentadas modelam pausa do processo após EPOCH e imediatamente antes das exclusões; não substituem a criptografia nem o caminho de escrita. Um caso conclui B antes de retomar A e exige que B continue legível; outro segura A dentro da exclusão e exige que B conclua depois sem perder sua cópia. São provas da fronteira de armazenamento, não provas de autorização HTTP.

## Evidência medida

Logs e scripts reproduzíveis estão em `target/issue-304-remediation-cycle-2/`, ignorado pelo Git. Comandos Vitest partem de `web/`: `node node_modules/vitest/vitest.mjs run <arquivos> [-t <seleção>] --reporter=dot`.

| Verificação | Comando / seleção | Observado |
| --- | --- | --- |
| RED negações | `reader.test.ts` e `prepare-offline-scene.test.tsx`, `-t 'observed 401 after\|delayed 401 preserves\|delayed preparation 404'` | exit 1: leitor reabriu após 401 e preparação reteve cópia após 404; controles de autorização posterior continuaram distintos |
| RED exclusão atrasada | `working-set.test.ts`, `-t 'cleanup paused after EPOCH'` | exit 1: B confirmou preparação, depois A removeu seu ciphertext; reproduzido em namespaces iguais e distintos |
| RED negação na fila | `working-set.test.ts`, `-t 'denial awaiting the commit'` | exit 1: abertura retornou cena enquanto a negação aguardava o mutex |
| RED falha de escrita | `working-set.test.ts`, `-t 'failed persistent fence write'` | exit 1 durante implementação: cópia sobrevivia à falha de EPOCH; corrigido antes da seleção final |
| Seleção offline final | `src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/prepare-offline-scene.test.tsx` | exit 0, 38 casos; `offline-final.log` |
| Reconciliação afetada | `src/features/auth/session-sync.test.tsx -t 'backend unreachable\|late reconciliation answer\|401 durante'` | exit 0, quatro casos, 13 não selecionados; `session-selected.log` |
| Controles negativos | `python3 target/issue-304-remediation-cycle-2/negative-controls.py` (controle de mutex corrigido e repetido isoladamente; controle de desbloqueio acrescentado e executado isoladamente) | cinco mutantes retornaram exit 1 por assertion: recolocar fence na negação, omitir ID do snapshot, omitir comparação da limpeza, omitir mutex da limpeza, omitir espera do desbloqueio; `negative-controls.json` |
| Contrato de disponibilidade não resolvido | cópia temporária acrescenta assertion de leitura após reinício do worker, sem avanço do prazo | exit 1: esperado snapshot, recebido `null`; `availability-unresolved.log`. Reprodutor em memória, não backend/navegador |
| TypeScript | `node node_modules/typescript/bin/tsc --noEmit` | exit 0; `typescript-final.log` |
| ESLint | `node node_modules/eslint/bin/eslint.js` nos sete arquivos JS/TS/TSX tocados | exit 0; `eslint-final.log` |
| Descoberta E2E | `node node_modules/@playwright/test/cli.js test e2e/offline-owner-authorization.e2e.ts --list --no-deps --reporter=list` | exit 0, quatro jornadas listadas; **nenhum navegador executado** |
| Diff | `git diff --check` | exit 0 |

As cópias temporárias de controles/reprodução foram removidas em `finally`. O primeiro ensaio do mutante de mutex teve erro de sintaxe na instrumentação; foi corrigido e não é contado como detecção. O log final desse controle mostra perda da cópia posterior, por assertion. Nenhuma suíte completa de browser/backend, build ou validação PostgreSQL foi repetida.

Identificação dos artefatos locais, SHA-256:

```text
8d7ac58c52294ab6f9f06c758d7f0cbb428e260ec93ad3d89dd7cd5f3a7a0902  web/public/offline/vault.js
d6cbdda7a8f375c7632e2b200e45eb9fc3f899ae38a9e0afad2d7e9cbdbd2075  web/public/offline-sw.js
54fe9bbb2d36190221ddac3d43162f6bb8c7009db3f514cfdf84121679b6d24e  web/e2e/helpers/offline-owner-fixture.ts
b0eaa3f3eef900ba438538189f8ecffabfcb0393fb1efa508e5ffd83a4491f70  web/e2e/offline-owner-authorization.e2e.ts
```

## Pendências e fronteiras

**[High][Spec] Disponibilidade após reinício do worker continua aberta.** Nem localStorage, nem IndexedDB, nem instalação PWA fornece a este código a continuidade de tempo perdida. Sem uma fonte aprovada, reabrir usando apenas wall clock/checkpoints não distingue lease válido de retorno depois de 72h com relógio restaurado. Mantida a negação, conforme a instrução do operador de falhar fechado em decisão de produto/segurança não resolvida. Não há autorização implícita para reduzir o requisito. Solicitada decisão de escopo; nenhuma resposta recebida até este checkpoint.

**[Medium][Engineering] Host autorizado: NOT_RUN.** `E2E_BASE_URL`, senhas das fixtures A/B e opt-in de instalação PWA estão ausentes neste ambiente; Docker foi explicitamente proibido. Solicitado host isolado com este diff e configuração existente. Não foi usado serviço/banco preexistente nem iniciada jornada autenticada sem essa condição. Os testes anteriores sintéticos e a descoberta não certificam sessão/workspace/revogação.

`offline-owner-authorization.e2e.ts` acrescenta jornadas com login UI e respostas reais do backend: preparação Owner, encerramento do worker e recarga desconectada; logout no backend seguido de 401 intercalado com suspensão; exclusão de Scene de teste seguida de 404 real na preparação; duas abas com logout/login A→B, namespaces de identidade/workspace diferentes e 404 para o recurso de A. Interceptadores apenas seguram e devolvem a resposta real para controlar a corrida. Fixtures criam somente conteúdo sintético e removem somente o Book capturado deste teste em `finally`; screenshots, vídeo e traces estão desligados. O caso de reinício exige leitura e não foi convertido em teste de negação bem-sucedida ou falha esperada.

Para executar **apenas as jornadas novas**, num host isolado autorizado com o diff e variáveis de fixtures configuradas: `cd web && node node_modules/@playwright/test/cli.js test e2e/offline-owner-authorization.e2e.ts --project=chromium --no-deps --reporter=list`. O caso de reinício deve evidenciar o requisito pendente enquanto não houver solução/decisão. Instalação PWA real, suspensão real do SO, revogação real de membership e execução das jornadas novas continuam sem evidência. A troca A→B cobre workspaces pessoais de identidades distintas; não simula troca de workspace dentro da mesma identidade. `AuthSessionService.requireSingleMembership` exige uma membership e esta branch não oferece uma jornada de seleção de workspace; não foi inventada uma autoridade para esse fim.

**CI_NOT_RUN:** reinspecionado [run 40745376719](https://github.com/carloshgalves/IWrite/actions/runs/40745376719) do HEAD base. Jobs `123017635223` e `123017635636` vêm sem steps; consulta explícita ao job frontend retorna `steps=[]`. Isso não prova causa financeira. Não há workflow para este diff sem commit. Os resultados anteriores 7/7 PostgreSQL e 2/2 Playwright permanecem HUMAN-REPORTED.

Revisão final por eixos: **Spec** mantém o High de disponibilidade; **Engineering** mantém a lacuna de validação real acima, com duas corridas corrigidas e evidência local delimitada; **IWrite invariants** tem regressões locais para negação após suspensão, autorização posterior, exclusão concorrente, prazo, rascunhos, respostas tardias e canários sintéticos de telemetria. Não é certificação integral da #304 nem revisão independente. Exportação preexistente permanece **EXTERNAL #208**, sem alterações e sem presumir negação HTTP corrigida. Gate da #111 permanece pendente; nenhum gate adicional do beta #274 foi criado.

Sem commit, push, merge, deploy, comentários externos ou encerramento de Issue. Nenhum Docker, banco, volume ou rede foi invocado/criado/reutilizado. Nenhum arquivo protegido ou recurso preexistente foi alterado. Decisões de merge/release continuam humanas.
