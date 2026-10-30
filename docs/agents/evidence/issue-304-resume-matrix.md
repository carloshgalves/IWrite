# PR #307 — matriz final da retomada F1/F2/F3

2026-10-30 UTC. Base da PR `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`. Retomada na mesma branch `agent/orchestrate/issue-304`, inicialmente limpa em `0c5bdd9`, igual ao remoto. F1 já estava validada/publicada; F2/F3 tinham implementação e validação integrada incompleta. Logs/checkpoints anteriores foram examinados e preservados. Nenhuma branch nova, reset, reimplementação F1, reinício do orçamento 6/6 ou revisão independente.

Checkpoints desta retomada: `6fd9c17` (concorrência observável), `109624b` (recibos e telemetria autenticada), `8ee5e0c` (PWA real). Este checkpoint final acrescenta somente documentação. [Metadados, hashes e cleanup sanitizados](issue-304-resume-results.json).

## Aceite por cenário

| Finding / cenário | Estado | Prova e limite |
| --- | --- | --- |
| F1 — mais de 128 substituições, retenção e ordenação de âncoras | PASS | Checkpoint anterior `3477186`: RED/GREEN 130/130, quatro negativos; preservado. Regressão de 140 substituições também passou na suíte frontend completa desta retomada |
| F2 — instalação, processo inteiro encerrado e relançamento offline Owner | PASS | Chrome 156 gráfico, backend real, perfil exclusivo; quatro cenários + setup, 5/5, exit 0; PIDs/ESRCH, standalone, hash/deadline preservados e zero API após relançar |
| F2 — 72h exatas, 73h, rollback e reabertura depois da negativa | PASS | Negação/artigo oculto; restaurar parede após negativa não permite reabrir. Relógio de documento controlado; não são 72h físicas |
| F3 — 200 antigo de A após preparação B em duas abas | PASS | Backend e PostgreSQL reais, barreira antes da entrega, hash B preservado e B legível offline |
| F3 — 401 antigo de A após preparação B em duas abas | PASS | Resposta real retida, B preservada; barreira limitada à resposta planejada, sem capturar revalidação do cleanup |
| F3 — negativa observada seguida de 200 antigo | PASS | Ciphertext não reaparece, artigo oculto e nenhuma entrada API em CacheStorage |
| F3 — telemetria desde autenticação/preparação | PASS | Captura Java Agent fixado: 32 lotes de logs / 161 traces, spans reais de login/preparação, zero canários vazados, logs de processo limpos; 5/5 na rodada conjunta acima, exit 0 |
| F3 — detector de vazamentos | PASS | Canal negativo separado; oito vazamentos sintéticos nas rotas normais; três mutantes detectados por AssertionError. Quatro coletores e cópias temporárias removidos |
| F3 — revogação persistida de membership/permissão do Owner | VALIDATION_BLOCKED | Contrato atual não oferece essa transição. Não foi criada API administrativa, feito DELETE SQL, nem usado logout/exclusão de cena como equivalente. Requer transição aprovada ou decisão explícita sobre o limite Owner |
| F3 — suspensão/retomada física do SO | VALIDATION_BLOCKED | Preflight WSL exit 2. Requer eventos reais do host Windows ou Linux nativo e procedimento controlado no SHA correspondente; sem suspend/pause/timer como substituto |

Detalhes/recibos: [F1](issue-304-f1-anchor-replacement.md), [F2](issue-304-installed-owner-pwa.md), [JSON PWA](issue-304-pwa-receipts.json), [F3/telemetria e procedimento de suspensão](issue-304-integrated-security.md). Os negativos de concorrência já registrados em VM/MutationCache não são apresentados como mutações E2E do backend. A nova prova de detector trata o coletor; não simula revogação do domínio.

## Validação executada

- `npm test -- --maxWorkers=1`: **640/640**, 62 arquivos, cobertura de linhas **89,09%**, exit 0.
- Backend: `./mvnw -s .mvn/local-settings.xml -Dspring.test.context.cache.maxSize=2 -Dtest=<96 classes restantes> test`, com variáveis TEST_DB explicitamente ligadas ao PostgreSQL novo: **795/795**, zero failures/errors/skips, exit 0; SHA limpo **`8ee5e0cce148f3fb45763703d41a464c385443a6`**. JVM teste 512 MiB / Maven 192 MiB. Seleção e wrapper locais em `target/issue-304-resume/backend-remaining*`.
- As **34 classes / 296 testes** já concluídos no log anterior não foram repetidos; interseção com a seleção nova é zero. O run anterior inteiro segue **INCONCLUSIVE**, pois não tinha exit/cleanup final. Não há alegação de uma nova execução única da suíte backend inteira, nem de cobertura JaCoCo inteiramente nova.
- Builds backend/Next, TypeScript, ESLint completo final e `git diff --check`: exit 0. `python3 scripts/testing/verify-offline-telemetry-controls.py`: exit 0, controles e cleanup confirmados.
- E2E: modos PWA e telemetria do runner #299; cópia local acrescentou o spec integrado à rodada de telemetria e conferiu os hashes WIP. Runner #299 permaneceu intacto. Os documentos por fase identificam **SHA real da execução + hash do arquivo então pendente**, idêntico ao publicado; não se atribuem resultados retroativamente a um checkout limpo posterior.

Logs novos separados dos anteriores em `target/issue-304-resume/`; E2E final PWA em `target/host-e2e-20261030T030305Z-17730-18364/`, telemetria/concorrência em `target/host-e2e-20261030T024707Z-11122-27332/`; PostgreSQL backend em `target/host-validation/owner-offline-postgres-20261030T030844Z-22081-4756.log`. Hashes no JSON vinculado. Falhas intermediárias de expectativas/sincronização dos fixtures foram preservadas como falhas, não convertidas em PASS histórico.

## CI, recursos e revisão delimitada

**CI_NOT_RUN / CI_UNAVAILABLE no código `8ee5e0c`:** [CI 40995668326](https://github.com/carloshgalves/IWrite/actions/runs/40995668326), [Dependency Review 40995668322](https://github.com/carloshgalves/IWrite/actions/runs/40995668322), [Container Security 40995668311](https://github.com/carloshgalves/IWrite/actions/runs/40995668311). Cinco jobs concluídos em 03:08:19–03:08:21 UTC com `runner_id=0`, zero steps. Nenhum teste de CI executado; causa de billing não comprovada, sem rerun/reconfiguração/check falso. O status do commit final de documentação é registrado separadamente na PR.

Inspeção final às **03:16:22 UTC**: `iwrite-db` mantém ID `782022977d9e…`, estado exited e volume `iwrite_iwrite_pgdata`. Ambos preservados e nunca usados para teste. Zero containers/volumes/networks dos dois rótulos de teste e zero diretórios Chrome/perfis PWA temporários restantes. Todas as stacks foram novas, PostgreSQL tmpfs, cleanup registrado antes do start e confirmado. Nenhum prune ou limpeza de recursos preexistentes.

Autorrevisão: **Spec** — F1 preservada, F2 exercitada, F3 parcialmente validada com dois gates explícitos; **Engineering** — barreiras HTTP reais, recibos persistidos, negativos do coletor e vínculo de fontes/hashes; **invariantes IWrite** — autoridade backend/Owner, lease original, limpeza obrigatória e preservação de B comprovados no escopo exercitado, sem conteúdo/credenciais reais nos artefatos. Nenhum finding novo no delta desta retomada; isso não substitui uma sessão independente futura.

**F3 / #111 continuam pendentes.** Opção B e seu risco residual de adulteração coordenada com navegador fechado permanecem. Nenhuma mudança em BookExportService/#208, papéis, schema ou rascunhos; nenhum gate novo do beta #274. PR permanece Draft, sem merge, deploy, fechamento de Issue ou aceite humano presumido. Nenhuma nova revisão independente foi iniciada automaticamente.
