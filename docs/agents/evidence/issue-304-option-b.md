# #304 / Draft PR #307 — remediação Owner, opção B

Atualização de 28/10/2026: a remediação dos findings temporais sobre `d36ffff2d20c6d120e7db9913f0b408ee89db867` está no [checkpoint do ciclo 5](issue-304-cycle-5.md). O registro abaixo é histórico; suas execuções não certificam o diff posterior. A evidência de host permanece `VALIDATION_BLOCKED`.

28/10/2026. HEAD preservado: `60ab127e6bb7b02837db7e9ace8440c3a66d97ac`; comparação com `master` local `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Worktree inicialmente limpa. Este checkpoint descreve **alterações locais sem commit/push**, não um novo SHA remoto. Skills aplicadas: `tdd` e `iwrite-review`. Escopo: somente os dois findings confirmados pelo operador; nenhum Docker, backend, exportação, domínio editorial ou orquestração recursiva.

## Autoridade e correção

Consultados os comentários [#304/6479041541](https://github.com/carloshgalves/IWrite/issues/304#issuecomment-6479041541) e [#307/6479042397](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6479042397). A opção B aprova reabertura Owner dentro do lease original após reinício do navegador/worker, aceitando a limitação de relógio offline sob manipulação do host fechado. Esta decisão substitui o impasse descrito no ciclo 3; os registros históricos daquele ciclo permanecem preservados.

`openOfflineScene` deixa de exigir âncora em memória. Sem âncora, continua verificando o prazo cifrado recebido na resposta autenticada do backend, high-water persistido e orçamento do documento. Worker vivo ainda fornece evidência monotônica: sua negação explícita invalida a cópia. A rotina de limpeza não descarta a âncora consultada antes de avaliar sua expiração. Ausência de âncora e negação observada são estados distintos. Não há renovação, novo relógio confiável ou credencial de autoridade criada no navegador. Cache público versionado para v5; formato do ciphertext e senha/chave não persistidas preservados.

Mensagens da preparação e do shell explicam reabertura e risco residual. [Documentação atual do contrato e ameaça](../../wiki/Offline-Consultation.md) inclui retorno normal após 73h, rollback observável e o caso impossível de distinguir quando relógio/armazenamento são restaurados enquanto o navegador está fechado. O antigo teste que exigia detectar 73h sem nenhuma evidência disponível foi substituído pelos controles observáveis autorizados na decisão: expiração normal após reinício, restauração após expiração observada, high-water retrocedido e 73h monotônicas com worker vivo. A regressão positiva exige leitura após reinício; nenhuma expectativa de sucesso virou negação.

E2E Owner conserva o desbloqueio após parar somente o worker e recarregar desconectado. Foram acrescentados os controles de 73h e rollback persistido, seguidos de restauração do relógio e nova tentativa negada. E2E de instalação real agora exige leitura nesse cenário, mantendo opt-in e verificação de standalone real. Esses testes **não foram executados nesta sessão**.

## Evidência executada

Artefatos locais: `target/issue-304-option-b/` nesta worktree. O diretório fornecido pelo operador, fora da raiz gravável, não foi alterado. `changed-web-sha256.json` identifica os blobs web validados. Comandos Node executados em `web/`, sem coverage ou suítes completas.

| Verificação | Comando/seleção | Resultado observado |
| --- | --- | --- |
| TDD antes da correção | `node node_modules/vitest/vitest.mjs run src/features/offline/working-set.test.ts -t 'Owner reopens\|restarted worker rejects\|restart at 73h\|surviving worker detects'` | exit 1: reabertura recebe `null`; três controles negativos sem falha. `clock-red.log` |
| Mesma seleção após correção | mesmo comando | exit 0, quatro testes. `clock-green.log` |
| Regressões proporcionais | Vitest em `working-set.test.ts`, `reader.test.ts`, `prepare-offline-scene.test.tsx`, `service-worker.test.ts`, com seleção `-t` abaixo | exit 0, 25 casos executados e 22 fora da seleção. `focused.log` |
| Controles em cópia temporária | `python3 target/issue-304-option-b/negative-controls.py` | script exit 0; quatro versões enfraquecidas retornam exit 1 por **assertion**, não erro de ambiente. Cópia removida em `finally`; `negative-controls.json` |
| Tipos | `node node_modules/typescript/bin/tsc --noEmit` | exit 0; `types.log` |
| Lint dos oito arquivos JS/TS alterados | `node node_modules/eslint/bin/eslint.js public/offline/vault.js public/offline-sw.js public/offline/reader.js src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/prepare-offline-scene.tsx e2e/offline-installed.e2e.ts e2e/offline-owner-authorization.e2e.ts` | exit 0; `lint.log` |
| Descoberta, sem browser | `node node_modules/@playwright/test/cli.js test e2e/offline-owner-authorization.e2e.ts e2e/offline-installed.e2e.ts --list --no-deps --project=chromium --reporter=list` | exit 0, nove casos listados. **Zero jornadas executadas**; `e2e-discovery.log` |
| Higiene | `git diff --check` | exit 0 |

Seleção de regressão: `Owner reopens|Owner reader unlocks|restarted worker rejects|restart at 73h|surviving worker detects|exact 72-hour|frozen wall|expiry after suspension|a server-authorized scene|network request never renews|network-only online event|only reauthorization|authorized after B|open reader loses|observed denial awaiting|storage quota|outbound reader telemetry|cache contains only|real failed navigation|preparation restores`.

Os quatro controles negativos: restaurar vault/worker do HEAD anterior quebra as duas regressões de disponibilidade; desativar expiração quebra retorno após 73h; ignorar high-water quebra rollback após reinício; ignorar a negação explícita do worker quebra 73h monotônicas com relógio restaurado. A seleção também inclui captura local de fetch/console com canários sintéticos e um leitor que vaza deliberadamente o canário para comprovar o detector. Isso não certifica telemetria de backend ou browser real.

Uma primeira invocação de Vitest foi emitida da raiz com destino de log incorreto e terminou antes de executar o runner; foi corrigida para `web/`. Ela não é a evidência RED. Os logs RED/GREEN acima são execuções reais do Vitest.

## Revisão delimitada e pendências

**Spec:** implementação local alinhada à opção B; disponibilidade exercitada no seam de armazenamento e leitor em VM. Nenhuma afirmação de relógio offline inviolável. Falta a jornada real para certificar o finding High na integração do navegador.

**Engineering — VALIDATION_BLOCKED:** preflight atual (`host-preflight.json`) confirma que criar socket resulta em `PermissionError`, errno 1; faltam `E2E_BASE_URL`, senhas de fixtures A/B e `IWRITE_PWA_INSTALL_E2E`. O pedido de host/executor isolado foi feito ao operador durante esta sessão. Sem esse ambiente, não executamos instalação real, concorrência no browser, negações reais atrasadas, suspensão real do SO ou revogação de membership. Simulação de relógio/visibilidade não comprova suspensão do SO; revogação de sessão/Scene não comprova revogação de membership. O finding Medium continua aberto.

No host autorizado, executar somente os casos pendentes com estes mesmos blobs: `e2e/offline-owner-authorization.e2e.ts`, `e2e/offline-installed.e2e.ts` (opt-in real) e os casos ainda pendentes de `e2e/offline-isolation.e2e.ts`. Preparar infraestrutura nova/isolada, teardown pré-registrado e comprovado. Adicionar evidência operacional de suspensão do SO, revogação de membership e captura de telemetria autenticada com canários e controle negativo. Nunca apontar para banco/stack preexistente. Nenhum comando Docker foi executado aqui e nenhum recurso Docker foi criado ou removido.

**IWrite invariants:** revisão do diff preserva endpoint Owner-only, negação de EDITOR, gerações/épocas, mutex de commit, negações 401/404, troca de identidade/Workspace e draft store independente. As regressões locais cobrem duas abas simuladas, negações após substituição local, reautorização realmente posterior, quota e retenção de rascunhos. A autoridade de exportação preexistente continua EXTERNAL #208; `BookExportService` e draft store não foram alterados ou recertificados. Nenhum conteúdo privado foi enviado a telemetria por esta remediação.

**CI:** este diff sem commit não possui run próprio (`CI_NOT_RUN`); não reutilizamos evidência antiga como prova do diff nem inferimos billing. Nenhuma suíte completa previamente verde de browser/backend foi repetida. Não foi emitido parecer PASS, aceite humano ou decisão de merge/release. Review independente em nova sessão e evidência do host no estado final continuam pendentes. Sem commit, push, merge, deploy, encerramento de Issue ou escrita no GitHub.
