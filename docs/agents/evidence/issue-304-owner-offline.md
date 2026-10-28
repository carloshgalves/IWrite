# #304 — checkpoint da fatia Owner (28/10/2026)

Status: implementação em worktree, sem commit, push ou PR. **Não é aceite completo da #304 nem autorização de merge/release.** Branch `agent/orchestrate/issue-304`; base e HEAD inicial `e0ae013` (PR #294 integrada). A etapa posterior de testes continua responsável pela validação abrangente.

## Evidência existente × lacuna

A worktree #304 estava limpa. Foram examinados o histórico, o diff de `master...agent/orchestrate/issue-300`, o checkpoint `e7ee8ff`, as evidências anteriores em `target/model-orchestration/issue-111` da worktree principal, a #304 e os comentários de arquitetura/produto da #111.

| Origem | Reutilização / correção |
| --- | --- |
| #278 / PR #294 em master | Mantidos draft store, retenção de 7 dias, operação imutável, idempotência, recuperação e conflito. Nenhuma nova fila ou persistência de rascunhos. |
| WIP #300: endpoint e projeção por Scene | Reutilizados e restringidos a Book Owner explícito; leitura Book-scoped não comprova assignment. Prazo corrigido de 24h para 72h. |
| WIP #300: namespace e geração contra respostas tardias | Reutilizado o princípio; geração é capturada antes de HTTP/criptografia e conferida antes/depois da gravação. Namespace nunca é credencial. |
| WIP #300: armazenamento em claro e leitor dependente do shell Next | Substituídos por uma cena cifrada e shell estático próprio; nenhum documento autenticado entra no CacheStorage. |
| WIP #300: pausa do editor na desconexão | Mantida a consulta somente leitura; teste #278 adaptado para capturar digitação pendente antes da transição offline, com transporte do save bloqueado. Edição offline permanece na fatia sucessora. |

## Comportamento entregue

- `GET /api/scenes/{sceneId}/offline` resolve sessão/membership/Workspace/Book pelo caminho existente de autorização. Somente Owner recebe a cena solicitada, revisão, título/texto, namespace derivado do par identidade/Workspace, capability efetiva de consulta e timestamps com intervalo de 72h. `Cache-Control: no-store`. Sem planning, JSON do editor, exportação ou authority de mutation.
- AUTHOR, EDITOR, READER e legado continuam sem preparação offline. EDITOR permanece dependente da prova de recursos atribuídos nas #145/#184/#65. Não foi criado domínio editorial, ticket ou gate do beta individual.
- Preparação explícita no editor Owner instala/verifica o shell e substitui **uma** cena por vez. Armazenamento limitado a 256 KiB de payload UTF-8 antes de cifrar. AES-GCM 256, IV/salt aleatórios e PBKDF2/SHA-256 com 210.000 iterações; senha local de pelo menos 16 caracteres. Senha e chave não são persistidas. O registro local contém ciphertext e metadados mínimos de controle, nunca manuscrito/título em claro. Não há fallback em claro.
- Falha de quota ou escrita preserva o ciphertext anterior. Falta de WebCrypto, HTTPS/service worker ou armazenamento utilizável impede informar preparação bem-sucedida. Perda/limpeza do armazenamento exige preparar novamente online. Senha esquecida não é recuperável.
- `/offline/index.html` usa módulos estáticos compartilhados com a preparação, texto via `textContent`, CSP restritiva e nenhuma biblioteca de analytics. Manifest e ícones permitem instalação nos navegadores compatíveis; **instalação e comportamento reais ainda não foram validados no navegador**.
- Worker mantém allowlist somente de HTML/JS/CSS/manifest/ícones públicos de consulta. Navegação em `/library` ou `/books/…` com fetch de documento realmente falho recebe o shell. Respostas de `/api/…`, documentos Next autenticados e manuscritos nunca são cacheados pelo worker. Mensagem de preparação repõe assets evictados e confirma sucesso somente se todos forem armazenados. Mudanças futuras dos assets exigem atualizar a versão do cache no worker.
- Prazo fixo limitado por expiração do servidor e início da requisição + duração concedida. Rede falha, leitura e recarga não renovam. Wall-clock high-water persistido e tempo monotônico consomem o orçamento; rollback observado, expiração ou geração inválida bloqueiam consulta. Expiração remove somente o snapshot, sem chamar limpeza dos rascunhos da #278.
- Leitor esconde/limpa conteúdo ao bloquear, ocultar/suspender ou sair da página. Retorno requer desbloqueio e nova conferência. Timer e foco conferem expiração. Reconexão esconde conteúdo imediatamente; servidor alcançável exige voltar à biblioteca, revalidar sessão/permissões e preparar outra vez. Não existe renovação automática.
- Logout, nova identidade/Workspace, reconciliação e negação observada invalidam a consulta. Checkpoints de relógio ficam separados do ciphertext para não sobrescrever preparação mais recente de outra aba. A senha local é uma proteção adicional para dispositivo compartilhado/perdido; revogação remota não pode ser observada enquanto o dispositivo estiver desconectado.

## Validação executada

Logs locais sanitizados estão em `target/issue-304-validation/` (ignorado pelo Git); a pasta de evidência indicada na worktree principal foi apenas lida, respeitando o sandbox.

- RED backend: `OfflineSceneAuthorizationTest` contra a semântica do WIP falhou com 5 assertions: 24h em vez de 72h e quatro papéis aceitos indevidamente. Erros iniciais de ambiente/fixtures foram corrigidos antes de registrar esse RED válido.
- GREEN backend: teste focado passou com 6 casos, incluindo grant mínimo, `no-store`, negação de colaboradores e revogação. A matriz real HTTP/PostgreSQL foi ampliada e compilada, mas **não executada** nesta etapa.
- RED armazenamento: preparação sem implementação falhou nos 7 casos iniciais. GREEN final inclui cifragem/desbloqueio, senha errada, prazo exato, recarga, rollback, relógio congelado, suspensão, retenção independente, quota, identidade/Workspace, invalidação e interleavings de geração.
- Controle negativo adicional: trocar a geração capturada pela geração atual na construção do registro faz o teste `invalidation between the final check…` falhar ao expor o canário sintético. Código corrigido restaurado e testes verdes.
- Frontend: 70 testes focados passaram em 7 arquivos; após a última alteração de quota/readiness do shell, os 19 casos offline passaram novamente (71 casos distintos no conjunto final). Inclui regressões existentes de sessão/cache/provider e novos casos de desconexão/revalidação.
- TypeScript (`node node_modules/typescript/bin/tsc --noEmit`), ESLint dos arquivos afetados e `git diff --check`: exit 0.
- Maven usou cópia isolada de dependências em `/tmp/iwrite-304-m2`, modo offline e `JAVA_TOOL_OPTIONS=-javaagent:/tmp/iwrite-304-m2/net/bytebuddy/byte-buddy-agent/1.15.11/byte-buddy-agent-1.15.11.jar`, evitando self-attach proibido pelo sandbox. Comando: `./mvnw -o -s .mvn/local-settings.xml -Dmaven.repo.local=/tmp/iwrite-304-m2 -Dtest=OfflineSceneAuthorizationTest test` (exit 0). Checagem adicional com `-Dtest=OfflineSceneAuthorizationTest,BookCapabilityPolicyTest` passou com 123 casos (exit 0), incluindo a policy de negação de exportação editorial; log `iwrite-304-backend-final.log`.
- Nenhum Docker, banco, volume ou rede foi criado ou reutilizado. Não há recursos de teste Docker a remover.
- `CI_NOT_RUN`: nenhum PR/commit/push criado e nenhum workflow disparado nesta etapa. Nenhuma inferência de billing.

## Revisão semântica e continuação

Aplicada `iwrite-review`: Spec — fatia Owner somente consulta, sem expansão editorial ou sincronização. Engineering — shell público separado da persistência protegida; mesma implementação de vault no online/offline; sem nova dependência de runtime. IWrite invariants — backend permanece autoridade, gerações cercam trabalho assíncrono, nenhuma escrita de consulta altera os rascunhos ou aceita scope como credencial; sem chamadas novas de telemetria com conteúdo privado. A revisão encontrou e corrigiu a janela de geração e o risco de checkpoints sobrescreverem ciphertext novo.

Pendências da etapa de testes: build de produção; matriz HTTP com PostgreSQL novo/isolado e teardown; E2E `offline-consultation.e2e.ts` com reload sem rede **sem catch**, prazo/suspensão, instalação PWA, duas abas, identidade/Workspace, revogação e resposta tardia; regressões adaptadas de draft recovery; negação HTTP de exportação editorial e captura de rede/telemetria sem conteúdo. E2E, build e suites completas não foram executados, conforme o escopo desta etapa.

Limite de segurança: relógios e armazenamento de um navegador não são uma fonte de tempo confiável contra SO/JavaScript hostil ou restauração integral de snapshots. As defesas implementadas cobrem prazo fixo, suspensão e alterações observáveis de relógio, mas não constituem prova criptográfica de 72h reais sob adulteração completa do dispositivo. A avaliação adversarial dessa fronteira deve permanecer explícita antes de aceitar o requisito integral. Não declarar a #304 inteira concluída com base apenas nos testes locais.
