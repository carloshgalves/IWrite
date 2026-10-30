# F2 — instalação e relançamento Owner — LOCAL_PASS

Origem: parecer 6511529158. A implementação anterior substituiu o grant sintético por autenticação Owner real, criação da cena no backend e preparação pela UI/endpoint autorizado. A retomada preservou esse trabalho, a branch existente e o orçamento 6/6; nenhuma revisão independente foi iniciada.

## Prova executada em 2026-10-30 UTC

**5/5 Playwright, exit 0** (setup + quatro cenários), em `target/host-e2e-20261030T030305Z-17730-18364/`. PostgreSQL novo em tmpfs, frontend/backend isolados, builds exit 0. `[cleanup] PASS`: processos encerrados e zero containers/volumes/networks de teste. Pacote/binário Chrome temporários e perfis exclusivos removidos; `iwrite-db` e seu volume não foram utilizados.

Chrome oficial **156.0.8078.79**, extraído em `/tmp`, sem instalação no sistema. SHA-256 do pacote: `be1a1e161419f5c8272432f6860912550d8e29985e925913fa800493a0d0c955`. O preflight original demonstrou ausência de Chrome; isso foi superado pelo binário temporário explicitamente provisionado. A instalação CDP inicialmente abriu em aba; a preferência nativa [PWA.changeAppUserSettings](https://chromedevtools.github.io/devtools-protocol/tot/PWA/#method-changeAppUserSettings) seleciona `standalone`. Não há emulação de display-mode.

Cada cenário instala com `PWA.install`, confirma reconhecimento com `PWA.getOsAppState`, registra versão/PID, encerra o processo inteiro e verifica ESRCH. Relança no mesmo perfil, exige about:blank inicial, desativa a rede antes de `PWA.launch`, exige standalone e `navigator.onLine=false`. Nenhuma resposta API bem-sucedida após relançar. Sem `prepareSyntheticScene`, grants fabricados, restauração de storage ou `stopAllWorkers`.

| Cenário | Resultado observado |
| --- | --- |
| Dentro do lease original | PASS: leitura cifrada após relançar; hash inalterado; bloquear/desbloquear preserva o deadline; vencimento posterior nega |
| 72h exatas | PASS: desbloqueio negado e artigo oculto |
| 73h | PASS: desbloqueio negado e artigo oculto |
| Rollback observável de +1h para +30min | PASS: conteúdo previamente legível é ocultado e invalidado |
| Reabrir após cada negação, restaurando a parede para +1h | PASS: ciphertext removido pela invalidação observada, nova tentativa retorna cena indisponível, artigo permanece oculto |

A segunda rodada confirmou standalone e leitura, mas falhou ao exigir somente a palavra `expirada`: a limpeza assíncrona publica também `Consulta invalidada`. O teste final aceita ambos os estados de negação e acrescenta a tentativa negativa de reabertura acima. As duas execuções anteriores continuam registradas como falhas de expectativas do fixture, sem PASS retroativo.

## Vínculo de fonte e artefatos

A execução foi na base real `109624bf0aae523fc95c595f96df01ab808143b6` mais **somente** `web/e2e/offline-installed.e2e.ts` pendente, conferido antes do provisionamento pelo SHA-256 `9bf70438aaac2036636565f02a38f7b7fe4cbd247427559b21c4d3acbb1ca98f`. O arquivo publicado é idêntico. O runner #299 não foi alterado; uma cópia local exigiu exatamente esse caminho/hash. Não atribuir a execução retroativamente a um checkout limpo de commit posterior.

[Recibos sanitizados preservados](issue-304-pwa-receipts.json) contêm os quatro PIDs encerrados, versões, validade original, hashes e flags de standalone/rede/negação, sem senha, cookies, IDs de recursos ou manuscrito. Originais em `playwright-artifacts/*/installed-owner-process-evidence.json`; stdout/cleanup em `target/issue-304-resume/pwa-final.log`. SHA-256 de `playwright.log`: `3c53050f56929b4a05b37d03b506203eb074c352b7d6f0409ce3eafdc8c4b736`.

TypeScript e ESLint do teste final: exit 0. Suíte frontend completa: **640/640 em 62 arquivos**, cobertura de linhas **89,09%**, `npm test -- --maxWorkers=1`, exit 0; log `target/issue-304-resume/vitest-full.log`. `git diff --check`: exit 0. Autorrevisão delimitada: spec F2 exercitada com backend real; engenharia mantém assertions de instalação/processo/rede/cifra; invariantes de Owner, lease e negação preservadas. Nenhum código de produto foi alterado nesta retomada.

Limite aceito da opção B: os limites de tempo usam o relógio controlado do documento, não 72h físicas. Restauração coordenada de relógio/storage com navegador fechado continua fora da garantia. Suspensão física do SO e revogação de Owner continuam gates separados de F3. O PASS de F2 não autoriza merge/deploy nem encerra #111.
