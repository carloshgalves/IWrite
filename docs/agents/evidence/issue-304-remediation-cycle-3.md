# #304 / Draft PR #307 — remediação dirigida, ciclo 3

28/10/2026. Branch `agent/orchestrate/issue-304`; HEAD preservado `6cba854de96c7a6211d305088eec79cb96c86126`, base/merge-base `master` `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. GitHub confirmou os mesmos SHAs e PR aberta como Draft. Este relatório descreve **diff local sem commit**, identificado por `target/issue-304-remediation-cycle-3/changed-file-sha256.json`; não certifica um novo HEAD remoto. Skills aplicadas: diagnosing-bugs, tdd e iwrite-review. A fronteira de evidência de browser-qa também foi consultada para a tentativa de navegador.

Issue e comentários da PR consultados, incluindo o review do HEAD acima. Worktree inicialmente limpo. Escopo restrito aos quatro achados Owner offline enumerados pelo operador; sem orquestração recursiva, commit, push, merge, deploy, comentários externos ou encerramento de Issue.

## Revogação após substituição local

Reprodução determinística no leitor real em VM: A inicia a verificação e fica retida **antes** de consultar a autoridade simulada; B conclui uma substituição na mesma identidade; a autoridade é revogada; A recebe 401/404. Quatro combinações com/sem suspensão falharam por conteúdo ainda acessível, exit 1 (`denial-red.log`). O mock é um controle do agendamento no contrato fetch; não é evidência de autorização backend real.

`rejectOfflineValidation` agora corresponde por identidade e época persistida de invalidação, sem usar troca de snapshot como prova de ordem de autorização. A negação também cerca preparações concorrentes da mesma época. Não usamos `validatedAt`, relógio do navegador ou chegada de resposta como prova de autorização posterior. O comportamento é conservador: um sucesso concorrente sem prova causal posterior pode exigir nova preparação.

A regressão positiva separada inicia uma nova validação **após aplicar a negação**, aceita a preparação na nova época e prova que repetir a negação antiga não a elimina. Outro caso preserva a preparação de uma identidade diferente. Suspensão transitória continua sem imunizar uma cópia contra negação; o mutex de produção e a limpeza já existente foram preservados. O cache público foi versionado para v4 para distribuir o vault corrigido. Substituir o worker perde sua continuidade temporal e requer nova preparação online, limitação ainda não aceita como atendimento da especificação.

Os testes antigos do leitor e da preparação que chamavam uma substituição anterior à negação de “autorização posterior” foram corrigidos. Acrescentadas duas jornadas autenticadas para 401 de sessão e 404 de Scene, segurando a requisição de A antes de `route.fetch`, concluindo B e só então revogando a autoridade real. **Essas jornadas não foram executadas aqui.** Revogação de sessão/Scene não constitui prova de revogação de membership.

## Concorrência E2E

`offline-isolation.e2e.ts` lê a cópia de B antes de A adquirir o mutex e ser pausada pelo debugger. Durante a pausa, B apenas invalida e agenda sua preparação; A pode ser retomada e liberar o lock. Nenhuma espera de desbloqueio foi removida do produto. A execução isolada continua **VALIDATION_BLOCKED**, portanto o achado não está certificado como resolvido em navegador.

Tentativa com servidor HTTP próprio, somente `web/public`, sem backend/banco: `python3 /tmp/iwrite304-browser.py concurrency-blocked.log e2e/offline-isolation.e2e.ts -g 'invalidation between A' --timeout=20000`. O sandbox negou a criação do socket (`PermissionError: [Errno 1] Operation not permitted`), exit 1 **antes de executar Playwright**; `browser-blocked.log`. Não foi contornada a restrição. Nenhum socket de servidor ou processo de navegador foi criado pela tentativa. O helper foi preservado como `target/issue-304-remediation-cycle-3/browser-public-shell.py`.

## Evidência local executada

Artefatos: `target/issue-304-remediation-cycle-3/`, dentro da worktree permitida. A pasta indicada pelo operador em `/home/carlos/dev/IWrite/target/model-orchestration/issue-304/remediation/cycle-3-6cba854de96c` está fora das raízes graváveis; não foi modificada. Comandos Node abaixo executados em `web/`, sem coverage ou suíte completa. Os logs retêm os detalhes das assertions usando exclusivamente canários sintéticos.

| Verificação | Comando/seleção | Resultado medido |
|---|---|---|
| Reprodução da revogação | `node node_modules/vitest/vitest.mjs run src/features/offline/reader.test.ts -t 'authorized after B'` | exit 1, quatro falhas de assertion; `denial-red.log` |
| Correção e controles positivos | `node node_modules/vitest/vitest.mjs run src/features/offline/reader.test.ts src/features/offline/working-set.test.ts -t 'authorized after B\|only reauthorization\|delayed /me\|observed denial awaiting'` | exit 0, sete casos; `denial-green.log` |
| Seleção afetada | `node node_modules/vitest/vitest.mjs run src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/prepare-offline-scene.test.tsx` | exit 1, 40 casos concluídos sem falha e um teste antigo com expectativa incompatível; `focused-final.log` **não é um log de sucesso integral** |
| Expectativas de preparação corrigidas | `node node_modules/vitest/vitest.mjs run src/features/offline/prepare-offline-scene.test.tsx -t 'pre-denial replacement'` | exit 0, dois casos; `preparation-green.log`. Só a seleção alterada foi repetida |
| Shell público afetado pela versão de cache | `node node_modules/vitest/vitest.mjs run src/features/offline/service-worker.test.ts` | exit 0, três casos; `shell-final.log` |
| Controles negativos em cópia temporária | `python3 target/issue-304-remediation-cycle-3/negative-controls.py` (na raiz) | script exit 0; código antigo de negação e fallback de relógio persistido retornam exit 1 por assertion. `negative-controls.json`; cópia removida em `finally` |
| Requisito de disponibilidade ainda aberto | mesmo script, teste adicional em cópia temporária encerra só o worker em lease válido | exit 1 por assertion: esperada Scene, recebida `null`; `availability-unresolved.log`. Reprodução em memória, sem backend/navegador |
| TypeScript | `node node_modules/typescript/bin/tsc --noEmit` | exit 0; `types-final.log` |
| ESLint | `node node_modules/eslint/bin/eslint.js public/offline/vault.js public/offline-sw.js src/features/offline/reader.test.ts src/features/offline/working-set.test.ts src/features/offline/prepare-offline-scene.test.tsx e2e/offline-isolation.e2e.ts e2e/offline-owner-authorization.e2e.ts` | exit 0; `lint-final.log` |
| Descoberta E2E | `node node_modules/@playwright/test/cli.js test e2e/offline-owner-authorization.e2e.ts e2e/offline-isolation.e2e.ts --list --no-deps --project=chromium --reporter=list` | exit 0, 13 casos listados; `discovery.log`. **Zero jornadas de navegador executadas** |
| Diff | `git diff --check` | exit 0 |

Não foram repetidas suítes completas de backend/browser, build ou PostgreSQL. Os testes locais do leitor incluem captura de fetch/console com canários sintéticos e um leitor enfraquecido que vaza o canário para comprovar o detector. Isso não certifica telemetria em uma jornada autenticada real.

## Pendências e revisão final

**Spec — High aberto:** encerrar somente o worker elimina as âncoras de tempo, mesmo sem expiração. A reprodução permanece vermelha. Um armazenamento/checkpoint persistido não distingue retorno dentro de 72h de retorno após 73h com o relógio restaurado. O controle negativo comprova que substituir continuidade por esse fallback reabre a cópia no cenário proibido. Nenhum relógio offline confiável foi inventado e o prazo de 72h não foi reduzido. Solicitada decisão explícita de produto/segurança; nenhuma recebida neste checkpoint. Instalação PWA e documentação não resolvem o contrato. Mantida a negação segura, sem marcar este achado resolvido.

**Engineering — validação bloqueada:** além da restrição de socket, `E2E_BASE_URL`, fixtures `IWRITE_DEMO_AUTOR_A_PASSWORD`/`B_PASSWORD` e opt-in `IWRITE_PWA_INSTALL_E2E` estão ausentes. Host isolado solicitado, sem resposta neste checkpoint. Instalação PWA real, suspensão real do SO, conclusão do caso de concorrência no browser, membership revogada e captura de telemetria das jornadas autenticadas continuam sem evidência executada. Descoberta, VM e os dois casos autenticados novos não substituem essa evidência. O teste autenticado que exige leitura após parar o worker continua exigindo leitura, sem `fixme`, falha esperada ou troca por assertion de negação.

**IWrite invariants:** a regressão de revogação foi reproduzida e corrigida no seam local; controlador Owner-only, negação de EDITOR e contratos do backend não foram alterados. O conjunto local exercitou prazo exato, rollback/restauração, suspensão, rascunhos independentes de sete dias, respostas tardias, exclusão concorrente e identidade/workspace distintos. Isso não é revisão independente nem certificação integral. `BookExportService.java` e `draft-store.ts` continuam idênticos a master. A autoridade de exportação permanece **EXTERNAL #208**, sem correção ou recertificação nesta PR.

**CI_NOT_RUN:** consultas GitHub GET no HEAD preservado confirmaram cinco jobs com `runner_id=0` e `steps=[]`: [CI 40748912564](https://github.com/carloshgalves/IWrite/actions/runs/40748912564), [Container Security 40748912679](https://github.com/carloshgalves/IWrite/actions/runs/40748912679) e [Dependency Review 40748912637](https://github.com/carloshgalves/IWrite/actions/runs/40748912637). `ci-inspection.json` registra IDs/SHA/runner/steps; causa financeira não comprovada. O diff sem commit não tem run próprio. Os 7/7 PostgreSQL e 2/2 Playwright anteriores continuam HUMAN-REPORTED, sem reexecução ou certificação deste diff.

Nenhum Docker foi invocado; nenhum banco/container/volume/rede preexistente foi acessado ou alterado. A cópia temporária dos controles foi removida. Nenhum arquivo protegido foi alterado. A #304 permanece parcialmente atendida, o gate da #111 permanece pendente e nenhum gate novo do beta #274 foi criado. Decisões de merge/release continuam humanas.
