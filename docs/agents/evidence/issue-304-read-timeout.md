# #304 / Draft PR #307 — negação temporal perdida no timeout

Remediação dirigida somente ao HIGH do [parecer independente 6511111104](https://github.com/carloshgalves/IWrite/pull/307#issuecomment-6511111104).
HEAD inicial: `f9e7b7c1670077bc98bfdf669fbf863ae25d292e`.
Base da PR: `e0ae013b7cbb282d38248cbe41f1d18df3564ebe`.
Branch preservada: `agent/orchestrate/issue-304`.
Orçamento do orquestrador preservado em **6/6**; nenhum executor/review automático relançado.

## Contrato e correção

`workerClock` distingue resposta explícita `null` (âncora ausente), worker indisponível (API/registro/worker ativo ausente), âncora válida, `{ invalid: true }`, timeout e erro de comunicação/resposta malformada. Apenas ausência explícita, indisponibilidade real e âncora válida seguem para as verificações locais do prazo original.

Timeout/erro são indeterminados: podem esconder uma negação já calculada pelo worker. Negam a leitura e invalidam conservadoramente **aquele snapshot**, exigindo revalidação online. Isso também impede que descartar o canal e depois perder worker/documento transforme a resposta perdida em permissão. O motivo público continua `locked` para indeterminação e `expired` para negação temporal explícita.

A invalidação reutiliza a comparação de snapshot id + época sob o mutex dos commits. Suspensão não descarta a negação; autorização posterior de B não é apagada. Canais/timers são encerrados; erros de lookup, envio e `messageerror` são tratados. O cache público muda de v9 para v10 para distribuir o vault corrigido.

Opção B mantida: reinício legítimo do worker/documento sem outra negação ou resultado indeterminado permite reabrir a cópia válida. `deadline`, orçamento persistido e âncoras continuam consumindo o lease original, sem renovação offline. O risco residual aceito de relógio/storage adulterados durante navegador fechado não mudou. Nenhuma mudança em autoridade backend/Owner/EDITOR, rascunhos, exportação ou Issue #208.

## TDD e controles

- **RED, exit 1:** três casos no vault inicial; duas falhas de assertion e controle imediato passando. Sem suspensão, resposta retida além de 3s permite leitura indevida; com suspensão, a primeira tentativa nega pelo fence, mas a cópia reaparece após perda de worker/documento. Nenhuma edição de storage ou reinício de worker antes da primeira tentativa.
- **GREEN inicial, exit 0:** os mesmos três casos passam após a correção.
- **GREEN ampliado:** 19 casos de comunicação. Worker real criado em VM, vault real em documento novo, PBKDF2/AES-GCM reais e dados sintéticos. O worker conserva 73h monotônicas enquanto a parede volta a +1h; documento novo tem origem monotônica independente. Barreira retém a resposta real `{ invalid: true }`; timers de transporte avançam deterministicamente (pendente em 2999ms, negado em 3001ms), sem sleeps.
- Controles: resposta imediata também nega; suspensão e restauração posterior não recuperam A; conta B autorizada antes/depois do timeout permanece legível após entrega atrasada e após reinício; worker novo responde explicitamente sem âncora; API/registro/worker ativo ausentes permitem leitura até 72h menos 1ms, negando em 72h exatas sem alterar ciphertext/deadline.
- Falhas: lookup rejeitado/síncrono/estagnado, envio que lança erro, `messageerror`, resposta `undefined`, malformada ou elapsed negativo; resposta válida ou explicitamente sem âncora também não autoriza quando retida além do timeout.
- Uma execução intermediária revelou que `new MessageEvent` converte `data: undefined` em `null`. O fixture foi corrigido para entregar `undefined` diretamente ao handler; o código de produção já o rejeitava. Essa execução intermediária não é o GREEN final.

Cinco controles negativos em cópia temporária (fontes reais, sem alterar a worktree):

| Mutação | Evidência |
| --- | --- |
| Restaurar vault de `f9e7b7c` | exit 1, assertion de leitura/reabertura indevida |
| Negar timeout sem invalidar o snapshot | exit 1, assertion de reabertura após perder worker/documento |
| Invalidar globalmente sem comparar snapshot/época | exit 1, assertion de ciphertext B perdido |
| Tratar ausência/indisponibilidade como negação | exit 1, assertions de reinício legítimo |
| Retirar mutex da comparação de snapshot | exit 1, assertions de substituição enfileirada invalidada |

Executor dos controles: exit 0, cinco mutações detectadas por assertions, sem erro de infraestrutura ou timeout de teste. Cópia temporária removida em `finally` e ausência confirmada.

## Validação local

Comandos em `web/`:

```bash
node node_modules/vitest/vitest.mjs run src/features/offline/clock-communication.test.ts src/features/offline/working-set.test.ts src/features/offline/reader.test.ts src/features/offline/service-worker.test.ts src/features/offline/prepare-offline-scene.test.tsx src/features/offline/prepare-offline-session.test.tsx src/components/providers/query-provider.test.tsx
node node_modules/typescript/bin/tsc --noEmit --incremental false
node node_modules/eslint/bin/eslint.js public/offline/vault.js public/offline-sw.js src/features/offline/clock-communication.test.ts src/test/offline-runtime.ts
```

Vitest: **LOCAL_PASS, 123/123 em sete arquivos, exit 0**. TypeScript e ESLint: **LOCAL_PASS, exit 0**. Na raiz, `python3 target/issue-304-read-timeout/negative-controls.py` e `git diff --check`: **exit 0**. Logs, script dos negativos e resultados locais em `target/issue-304-read-timeout/` (não versionados). O comentário de publicação registra o SHA final e a observação disponível de CI.

## Autorrevisão delimitada e gates pendentes

- **Spec:** sem novo finding no delta; HIGH reproduzido/corrigido, opção B, limite original e preservação de B verificados.
- **Engineering:** sem novo finding no delta; classificação do transporte centralizada, invalidação existente reutilizada, barriers determinísticas e negativos detectando enfraquecimentos. Cache público atualizado para entregar a correção.
- **Invariantes IWrite:** sem novo finding no delta; negações por snapshot/época sob mutex, suspensão e troca de conta cobertas; sem plaintext/chave persistidos ou conteúdo real nos testes/evidências. Verificação local não prova autorização backend em navegador real.

Autorrevisão não substitui a **nova sessão independente no SHA publicado**. PR permanece Draft; sem merge/deploy/aceite da #111. **CI não aprovado; E2E NOT_RUN / VALIDATION_BLOCKED.** Os dois MEDIUM de evidência do parecer permanecem pendentes: instalação/reabertura integral com autorização backend real, suspensão real do SO, membership revogada, duas abas reais e telemetria autenticada. Nenhum resultado histórico foi recertificado. Build, backend/PostgreSQL e suítes completas não foram executados nesta remediação. Docker não foi executado; nenhum recurso Docker foi acessado, criado ou removido.
