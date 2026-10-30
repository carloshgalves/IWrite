# #304 / PR #307 — ciclo 6, Owner offline

28/10/2026. HEAD inicial preservado: `51b53e826b298939d0a5d2d7ef39fc63a6532583`; base/merge-base com master: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Worktree inicialmente limpa, branch `agent/orchestrate/issue-304`. Remediação local sem commit/push. Os hashes dos arquivos em `target/issue-304-cycle-6/validated-web-sha256.json` identificam o código verificado; não existe SHA de commit novo para este diff.

Autoridade confirmada por leitura: [decisão da Issue #304, comentário 6479041541](https://github.com/carloshgalves/IWrite/issues/304#issuecomment-6479041541), [PR #307, comentário 6479042397](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6479042397), Issue e discussão/review da PR. Skills `tdd` e `iwrite-review`, AGENTS, CONTEXT, arquitetura, ADRs, Quality-and-Review e fallback de CI aplicados. Comparação do WIP com master inspecionada antes de reutilizar o vault e seu mutex existentes. Somente os três findings enumerados pelo operador foram considerados.

## Correções delimitadas

A negação temporal do worker agora compara o snapshot ainda válido na época de invalidação vigente sob o mutex de commit. Suspender em outra aba muda a cerca de exibição, mas não descarta a expiração já observada daquele snapshot. A invalidação publica suas cercas imediatamente; sua limpeza é aguardada depois de liberar o mutex, evitando aquisição recursiva bloqueante. Uma preparação posterior já comprometida ou enfileirada antes dessa comparação é preservada.

Ao semear o relógio de uma possível substituição, o vault identifica o snapshot ainda armazenado, sob o mesmo mutex. O worker conserva a âncora desse snapshot, inclusive expirada, ao coletar outras âncoras expiradas. Assim, falha de quota na gravação de uma cena/Book distintos não remove a evidência temporal de A. Leituras não coletam âncoras de outros snapshots; chamadas antigas sem o identificador conservam metadados, ainda limitados a 128 entradas. Não se altera deadline, cifra, conteúdo, capabilities ou retenção. Cache público incrementado de v6 para v7 para distribuir o vault corrigido.

Opção B permanece: Owner reabre dentro do lease original após reinício, sem exigir memória sobrevivente do worker. A expiração autenticada do backend e os checkpoints disponíveis são verificações best effort. **Tempo offline não resiste à manipulação arbitrária do relógio/storage pelo proprietário enquanto o navegador está fechado.** Nenhum relógio confiável foi inventado. Expiração/rollback observáveis, 401/404 conhecidos, logout, troca de contexto e cercas continuam vinculantes. `offline-installed.e2e.ts` e `offline-owner-authorization.e2e.ts` já exigem sucesso após reinício dentro do prazo e foram preservados.

## Provas focadas

Artefatos locais e comandos/exit codes: `target/issue-304-cycle-6/`. A pasta sugerida pelo operador fora da raiz gravável não foi alterada. Nenhum backend, banco, Docker, host compartilhado ou suíte completa de browser/backend foi executado.

- RED 1: resposta de expiração do worker retida; suspensão; entrega; reinício do documento/worker e relógio restaurado. Exit 1 por assertion: A reabre. Controles sem suspensão e com substituição posterior não falharam (`expiry-red.log`).
- RED 2: A armazenado, 73h no worker vivo; preparação autorizada de B em outro Book; somente a gravação do ciphertext falha por quota; relógio retorna a +1h; outra aba ainda viva abre A. Exit 1 por assertion; sem tentativa de B, negação correta (`quota-red.log`). Não houve reinício ou edição do storage antes da primeira tentativa.
- Após cada correção, seleção do finding com exit 0 (`expiry-green.log`: três casos; `quota-green.log`: dois casos). A seleção final também inclui uma preparação nova enfileirada antes da comparação da expiração antiga.

| Verificação final | Resultado observado | Artefato |
| --- | --- | --- |
| Seleção focada de armazenamento, leitor e shell | exit 0; 26 casos executados, 25 fora da seleção | `focused.log` |
| Quatro intercalações após reforçar a barreira de fila | exit 0; quatro casos executados, 28 fora da seleção | `expiry-final.log` |
| Reintroduzir comparação pelo fence de suspensão em cópia temporária | exit 1 por assertion na reabertura após suspensão | `negative-suspension-discards-expiry.log` |
| Remover mutex da comparação de expiração em cópia temporária | exit 1 por assertion: preparação nova enfileirada é invalidada | `negative-expiry-comparison-without-mutex.log` |
| Permitir coleta da âncora retida em cópia temporária | exit 1 por assertion: A reabre depois da quota de B | `negative-retained-anchor-pruned.log` |
| Script dos três controles | exit 0; workspace temporário removido em `finally` | `negative-controls.log`, `negative-controls.json`, `negative-controls.py` |
| ESLint dos quatro arquivos JS/TS alterados e do ajuste final de teste; TypeScript sem emissão/incremental | exit 0 em cada execução | `lint.log`, `lint-final-test.log`, `types.log` |
| Higiene do diff | exit 0 | `diff-check.log` |

A seleção inclui o limite exato de 72h, reabertura positiva após reinício, preservação de rascunhos, quota com A ainda válida, limpeza concorrente, negação atrasada 401/404, suspensão e privacidade do leitor. Os 25 casos não selecionados não foram reexecutados; nenhuma suíte completa foi repetida. Os controles negativos alteram somente cópias temporárias dos fontes reais; o código da worktree permaneceu corrigido.

A primeira rodada de controles também apresentou uma falha adicional de espera pela fila de criptografia sob carga, além da assertion esperada de reabertura. Logs preservados com prefixo `initial-`. A barreira recebeu espera limitada de cinco segundos e uma assertion de que a abertura ainda aguarda a resposta retida: timeout de transporte não pode substituir a negação. Somente as quatro intercalações foram reexecutadas depois desse ajuste de teste; as mutações passaram a selecionar individualmente o cenário correspondente para separar o sinal esperado daquele ruído. Nenhuma mudança adicional de produção ou suíte completa foi necessária.

Os testes usam código real do worker/vault, criptografia real e documentos separados com storage/mutex compartilhados; o controle retém a entrega da resposta já calculada, sem fabricar uma decisão temporal. Restauração do relógio e perda de memória são explícitas. Os controles de quota lançam erro somente no write do ciphertext, preservando o funcionamento dos metadados/fences.

## Revisão delimitada

**Spec:** ambas as reproduções dirigidas ao seam de armazenamento/worker, com controles positivos Owner dentro de 72h. Nenhuma ampliação editorial ou renovação offline. O finding de browser continua aberto abaixo.

**Engineering:** comparação do snapshot feita dentro do mutex; limpeza aguardada fora dele; falha de substituição conserva ciphertext e sua âncora. Testes de corrida usam barreiras determinísticas. Metadados adicionais no canal contêm somente identificador opaco, nunca conteúdo/chaves/senha. Revisão local não substitui o review independente por SHA solicitado na decisão humana.

**IWrite invariants:** escopo limitado ao vault/worker e testes/documentação correspondentes. Backend Owner-only, negação de EDITOR, autoridade de exportação preexistente (#208), IA e colaboração não foram alterados. Rascunhos da #278 conservam retenção independente de sete dias. O controle de telemetria local usa canários sintéticos; não comprova captura autenticada do backend.

## VALIDATION_BLOCKED — browser real ainda pendente

Preflight deste ciclo: criar socket local resulta em `PermissionError`, errno 1. Ausentes `E2E_BASE_URL`, senhas de teste Owner A/B e opt-in `IWRITE_PWA_INSTALL_E2E`. `host-preflight.json` registra somente presença de variáveis, nunca valores. Docker e acesso fora do sandbox estão proibidos nesta tarefa. Não foi tentado contorno do sandbox, usado serviço preexistente ou alterado asset Docker.

Portanto, não há evidência dinâmica nova de instalação PWA real, reinício do navegador, jornadas concorrentes/negações atrasadas em browser real, suspensão do SO, revogação de membership ou telemetria autenticada. O terceiro finding não está resolvido. Descoberta de testes, opt-in ausente, VM e testes de leitor não constituem execução dessas jornadas.

Para concluir em host isolado autorizado, vincular o checkout final e hashes dos assets à evidência e executar somente as jornadas pendentes, com recursos novos e teardown pré-registrado:

1. Instalação real com opt-in em `offline-installed.e2e.ts`, reabertura Owner de `offline-owner-authorization.e2e.ts` e reinício completo do navegador dentro do lease original: exigir leitura, sem renovar o prazo. Manter negativos de 73h e rollback detectável.
2. Expiração observada: preparar A; avançar o worker vivo a 73h mantendo wall clock em +1h; reter sua resposta inválida; suspender por outra aba; entregar; reiniciar worker/documento; exigir negação em todas as novas aberturas. Controle: uma autorização posterior de B, inclusive enfileirada antes da comparação, continua válida.
3. Quota: preparar A; avançar o worker a 73h; preparar B autorizada em outro Book; falhar somente o write de B; restaurar relógio a +1h; exigir negação de A na outra aba ainda viva, depois de reinício e nova restauração. Controle sem B também nega; falha de quota antes de A expirar conserva A utilizável.
4. Jornadas ainda pendentes de `offline-isolation.e2e.ts` e `offline-owner-authorization.e2e.ts`, suspensão real do SO, revogação de membership e captura autenticada de telemetria com canários sintéticos/controle negativo. Não registrar credenciais ou manuscritos reais.

Os resultados PostgreSQL 7/7 e Playwright 2/2 continuam **HUMAN-REPORTED**, sem reexecução ou recertificação. Nenhuma declaração de aceite, merge/release ou encerramento da Issue foi emitida.

## CI

Consulta read-only dos workflows associados ao HEAD inicial: [CI 40770279827](https://github.com/carloshgalves/IWrite/actions/runs/40770279827), [Container Security 40770279835](https://github.com/carloshgalves/IWrite/actions/runs/40770279835), [Dependency Review 40770279847](https://github.com/carloshgalves/IWrite/actions/runs/40770279847) reportam `failure`. O conector não expõe runner; os dois jobs de CI retornam lista de steps vazia em consulta específica. Isso não demonstra falha de teste de código nem causa de billing. Evidência sanitizada: `ci.json`. Classificação: **CI_NOT_RUN**. O diff sem commit não possui execução própria de CI. Gates humanos e review independente permanecem pendentes.
