# #304 / PR #307 — ciclo 5, findings Owner offline

28/10/2026. HEAD inspecionado/preservado: `d36ffff2d20c6d120e7db9913f0b408ee89db867`. Base/merge-base local: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Worktree inicialmente limpa. Alterações locais sem commit/push; os hashes em `target/issue-304-cycle-5/validated-web-sha256.json` identificam os blobs verificados, sem inventar um SHA final de commit. Skills: `tdd` e `iwrite-review`.

Autoridade lida: [Issue #304, comentário 6479041541](https://github.com/carloshgalves/IWrite/issues/304#issuecomment-6479041541), [PR #307, comentário 6479042397](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6479042397) e finding confirmado [6480006152](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6480006152). Comparação com master inspecionada antes de reutilizar o WIP. Somente os dois defeitos temporais e a lacuna de validação enumerados pelo operador foram tratados.

## Correções delimitadas

O vault conserva um mapa de metadados temporais por identificador opaco de snapshot durante a vida do documento. O mapa não contém plaintext, senha ou chave. Bloquear/ocultar continua limpando o leitor; desbloquear novamente consulta a continuidade temporal disponível no documento, independentemente da sobrevivência do worker. Preparação e verificações bem-sucedidas atualizam essa observação, sem alterar o prazo protegido do backend.

Os checkpoints agora têm uma chave independente por documento. Cada verificação lê o máximo dos checkpoints do snapshot atual e também aceita a chave compartilhada anterior. A aba A pausada antes de gravar +1h não pode substituir o checkpoint de +2h da aba B. A atualização síncrona do leitor é preservada. A preparação substituta remove metadados de snapshots anteriores sob o mutex já existente; a invalidação limpa os checkpoints. O leitor reconhece os novos eventos de storage e verifica sem escrever de volta. Cache público incrementado de v5 para v6 para distribuir os assets corrigidos.

Option B permanece vigente: Owner pode reabrir após reinício dentro do lease original, sem exigir memória do worker. Não existe relógio offline confiável contra manipulação arbitrária de relógio/storage enquanto o navegador está fechado. A correção trata tempo observável no documento e perda concorrente de checkpoints; não elimina o risco residual aceito. E2E instalável e E2E Owner já exigem sucesso após reinício dentro do prazo e não foram invertidos para negação.

## Execuções locais e controles

Logs e script dos controles em `target/issue-304-cycle-5/`, dentro da raiz gravável. A pasta de evidência fornecida pelo operador, fora dela, não foi alterada. Vitest executado em `web/`, sem coverage ou suíte completa. Comandos/exit codes em `validation.json`.

| Verificação | Resultado observado | Artefato |
| --- | --- | --- |
| RED de bloqueio/ocultação, perda do worker e 73h monotônicas com wall clock em +1h | exit 1, dois erros de assertion: conteúdo volta a ficar visível | `document-red.log` |
| Mesma regressão e controles de reabertura Owner/expiração após correção | exit 0, seis casos executados | `document-green.log` |
| RED da intercalação A(+1h), B(+2h), retomada de A | exit 1: máximo persistido fica em +1h; controle sequencial sem falha | `checkpoint-red.log` |
| Mesma corrida e controle sequencial após correção | exit 0, dois casos; máximo +2h, rollback +1,5h negado e restauração posterior negada | `checkpoint-green.log` |
| Regressão focada de armazenamento, leitor e shell | exit 0, 33 casos executados e 12 fora da seleção | `focused.log` |
| Remover somente a consulta à âncora documental em cópia temporária | exit 1 por assertion nas duas regressões de re-unlock | `negative-document-anchor-disabled.log` |
| Restaurar somente a chave compartilhada de checkpoint em cópia temporária | exit 1 por assertion na intercalação; controle sequencial sem falha | `negative-shared-checkpoint-restored.log` |
| Script dos controles | exit 0, cópia temporária removida em `finally` | `negative-controls.json` |
| ESLint dos cinco arquivos JS/TS tocados e TypeScript sem emissão | ambos exit 0 | `lint.log`, `types.log` |
| Higiene do diff | exit 0 | `diff-check.log` |

A seleção focada cobre o limite exato de 72h, relógio congelado, 73h normais, rollback persistido, worker sobrevivente e reiniciado, ausência de renovação em falha de rede, rascunhos independentes de sete dias, quota, limpeza concorrente, negações atrasadas 401/404, identidade/Workspace e cache público. O teste de telemetria do leitor usa canários sintéticos e um leitor deliberadamente enfraquecido para demonstrar o detector; ele não comprova telemetria autenticada do backend. Nenhuma suíte completa previamente verde de browser/backend foi repetida.

## Revisão e finding ainda aberto

**Spec:** as duas reproduções confirmadas foram dirigidas RED → GREEN no seam do leitor/armazenamento. O controle positivo de reabertura após reinício continua executado. Prazo original, Owner-only e negação de EDITOR preservados; não se afirma resistência absoluta do relógio offline.

**Engineering:** testes de corrida usam documentos/relógios distintos, storage e mutex compartilhados, com intercalação determinística antes do write. Não há edição manual do storage na reprodução concorrente. Controles negativos executam cópias isoladas dos arquivos reais e falham por assertions esperadas. Review local delimitado sem novos findings nos trechos alterados; review independente do estado final permanece pendente.

**IWrite invariants:** o diff não altera backend, autoridade de exportação (#208), IA, colaboração editorial ou draft store. Cifras e fences existentes permanecem; os metadados documentais não persistem manuscrito ou credenciais. A limpeza de plaintext no leitor continua exercitada, assim como expiração observada persistente, negações atrasadas, troca de contexto e retenção independente de drafts.

**VALIDATION_BLOCKED — terceiro finding não resolvido:** preflight atual demonstra `PermissionError`, errno 1, ao criar socket local. Ausentes `E2E_BASE_URL`, senhas `IWRITE_DEMO_AUTOR_A_PASSWORD`/`IWRITE_DEMO_AUTOR_B_PASSWORD` e opt-in `IWRITE_PWA_INSTALL_E2E` (`host-preflight.json` registra somente presença, nunca valores). Docker está expressamente proibido nesta tarefa. Sem host/executor isolado, não foram executados instalação real, reinício/reabertura em browser real, concorrência/negações atrasadas no browser, suspensão do SO, revogação de membership ou telemetria autenticada. A simulação local não substitui essas jornadas. Não foi usado serviço preexistente, criado recurso Docker ou feita tentativa de escalada.

No host isolado autorizado, executar apenas as jornadas ainda pendentes com os blobs finais: `offline-installed.e2e.ts` com instalação real e opt-in, `offline-owner-authorization.e2e.ts`, casos pendentes de `offline-isolation.e2e.ts`, e as duas novas reproduções dirigidas acima. Para continuidade documental, bloquear e ocultar sem navegar/fechar o documento, encerrar o worker, avançar 73h monotônicas mantendo wall clock em +1h, desbloquear e restaurar o relógio: ambas as tentativas devem negar. Para checkpoints, usar duas abas com relógios distintos, pausar A imediatamente antes do write +1h, concluir B +2h, retomar A e exigir máximo +2h e negação em +1,5h; incluir controle sequencial. Registrar separadamente suspensão real do SO, revogação de membership e captura autenticada de telemetria com canários/controle negativo. Pré-registrar teardown e comprovar remoção apenas dos recursos novos da validação.

Os resultados 7/7 PostgreSQL e 2/2 Playwright continuam **HUMAN-REPORTED**, sem reexecução nem recertificação. Este diff sem commit não possui CI próprio: **CI_NOT_RUN**, sem inferir causa de billing. Nenhuma declaração de PASS, aceite da #111 ou decisão de merge/release foi emitida. Sem commit, push, merge, deploy, fechamento da Issue ou escrita no GitHub.
