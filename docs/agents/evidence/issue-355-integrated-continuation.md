# #355 — continuação integrada da PR #383

18/11/2026. Base de comparação `3ed117cabc391ee36f418170c4400ded7221cd8a`; início desta continuação `648ef0205b948d45586e681d53d9a36106361220`. Branch `agent/orchestrate/issue-355`. Este registro complementa os relatos anteriores; não os transforma em evidência de um HEAD posterior.

## Escopo e correções

O WIP foi preservado. O cabeçalho reserva espaço ao contexto do livro e conserva o contorno de foco dentro da navegação rolável. A cobertura integrada verifica 1279/1280/1281 px, teclado, reload e ausência de overflow. Os testes de navegação e histórico usam nomes acessíveis específicos. O cadastro recupera rascunho criado online após falha de save, desconexão, reload e reautorização; não pressupõe edição offline. O teste de scroll retém diagnósticos categorizados, sem texto de manuscrito.

A revisão independente encontrou uma corrida de restauração: uma resposta N+1 tardia podia substituir o rascunho e a cache depois de observado N+2. O editor agora compara a resposta às revisões aceita, pendente e presente na cache, preservando rascunho e conflito quando a resposta é obsoleta. Testes controlam tanto a reconciliação anterior quanto a atualização da cache antes do effect; verificam rascunho persistido, comparação e conteúdo remoto. O RED original falhou por exibir a restauração atrasada; o controle negativo que remove a proteção da cache também falhou por esse motivo. O arquivo foi restaurado e comparado byte a byte após o negativo.

`playwright.config.ts` encaminha as fixtures editoriais à configuração que sobe suas rotas reais, `playwright.editor.config.ts`; o workflow E2E executa essa configuração como etapa obrigatória separada e conserva seus artefatos em falha. Nenhum cenário foi removido. O workflow alterado não foi executado no GitHub.

O teste de rate limit também foi separado: suas oito tentativas consomem a mesma cota de origem dos demais testes. Ele agora exige oito respostas 401, uma resposta 401 de outra conta antes do 429 da interface e outra depois, provando que a origem ainda tinha orçamento. A stack de CI foi alinhada à Compose sintética deste ciclo, sem combinar `demo,beta`; roda o teste isolado e reinicia somente o backend de teste antes da suíte integrada serial. O helper de cleanup verifica a identidade em `/me` e evita novo login quando a autora correta já está autenticada, preservando o DELETE do livro sintético.

## Evidência local

Logs e artefatos sintéticos ficam em `target/issue-355/` (ignorado pelo Git); caminhos abaixo são relativos a esse diretório. Node 22.23.4, Playwright reporter `list`, `PYTHONDONTWRITEBYTECODE=1` nas execuções E2E. A infraestrutura integrada usa `web/scripts/editorial-baseline-compose.yml`, projeto próprio, PostgreSQL sintético e apenas perfil `demo`. O script registra teardown antes de subir a stack, verifica a recusa do seed em outro banco e verifica ausência dos recursos criados ao terminar.

O `npm test` foi iniciado com a configuração padrão de cobertura e escreveu também em `web/coverage/`; uma cópia está em `target/issue-355/coverage-final/`. O diretório pré-existente não foi removido. O reporter Playwright foi explicitamente `list`, com resultados direcionados a `target/issue-355/`.

| Verificação | Resultado |
| --- | --- |
| Comparação anterior base × `648ef02` | 45 passaram, 18 falharam e 5 ignorados em cada; nenhum novo caso falhou. Não repetida como baseline. |
| E2E direcionado anterior `integrated-cycle-648ef02/host-tests/015-integrated-e2e-scoped.log` | 29 passaram, exit 0; cleanup confirmado; anterior à correção da corrida. |
| `vitest run` de restore, save, recovery e history, `--maxWorkers=2` | 80 passaram, exit 0, `restore-final-focused.log`. |
| `npm test -- --maxWorkers=2` | 859 passaram em 77 arquivos, exit 0; cobertura de linhas 90,28%, `frontend-full-final.log`. |
| `npm run lint` | exit 0, `lint-final.log`. |
| `npm run build` | exit 0, `frontend-build-final.log`. |
| `playwright test --config playwright.editor.config.ts --workers=1 --reporter=list` | 11 passaram, exit 0, `editor-fixture-final.log`: cursor, seleção, formatação, scroll, foco do histórico e reflow. |
| Primeira tentativa integrada desta sessão | exit 127: Node ausente do PATH; Playwright não iniciou; cleanup confirmado, `final-integrated-20261118.log`. |
| Integrada com PATH corrigido, configuração ainda não corrigida | 57 passaram, 17 falharam, 5 ignorados, exit 1; cleanup confirmado, `final-integrated-20261118-node.log`. Dez falhas eram fixtures executadas contra o servidor errado; os mesmos dez casos passaram com sua configuração própria acima. Sete falhas offline são discriminadas abaixo. |
| Integrada final, configuração corrigida | `PYTHONDONTWRITEBYTECODE=1 bash target/issue-355/integrated-cycle-648ef02/integrated-e2e-host.sh "$PWD" "$PWD/target/issue-355/final-integrated-correct-config" iwrite355-final-correct-20261118`: 58 passaram, 6 falharam, 5 ignorados, exit 1; `final-integrated-correct-config.log`. As seis falhas constavam na baseline. `E2E_CLEANUP_OK` confirma remoção dos containers, volume e rede do projeto. |
| Integrada após ajuste de revogação | 55 passaram, 9 falharam, 5 ignorados, exit 1; `final-integrated-stable-revocation.log`; limpeza confirmada. Além das seis falhas da baseline, houve duas falhas de login com 429 da origem e uma de scroll. O teste corrigido de revogação passou. |
| Diagnóstico dos três cenários | `focused-scroll-rate-diagnosis.log`: 4 passaram incluindo setup, exit 0, em stack nova com limpeza confirmada. O trace de scroll mostrou Home recebido pelo scrollport focado pouco antes do fim do movimento anterior; o teste agora aguarda `scrollend` no limite, sem alterar as distâncias exigidas. As falhas de login exibiram 429 real; o isolamento e a redução de reautenticações tratam a interferência sem alterar a política. |
| Rate limit isolado | `rate-limit-isolated-final.log`: 1 passou, exit 0, em stack nova com cleanup confirmado. As respostas 401 antes e depois do 429 da conta demonstram a dimensão de conta sem pressupor orçamento de origem. |
| Integrada final após isolamento | `integrated-final-isolated.log`: 56 passaram, 7 falharam, 5 ignorados, exit 1; `E2E_CLEANUP_OK`. Todas as sete falhas correspondem aos cenários offline/PWA da baseline; o caso de 401 atrasado excedeu 120 s e não comprovou seu invariante nesta execução. Cadastro, scroll, identidade e revogação online passaram. O rate limit foi executado separadamente na linha anterior. |

## Offline, autorização e limites

Na baseline havia sete falhas offline/PWA: consulta e expiração; resposta atrasada 200; resposta atrasada 401; isolamento ao colocar em segundo plano; expiração 73h; rollback de relógio; e negativa de sessão após preparação. Permanecem registradas como falhas da baseline, não como PASS. Nas duas execuções iniciais desta sessão, seis dessas sete voltaram a falhar; o caso de resposta atrasada 401 passou em ambas, sem apagar a falha anterior, e excedeu o limite de 120 s na execução final. O cenário distinto de revogação de sessão concorrente com suspensão, anteriormente aprovado na baseline, falhou na primeira execução antes de completar sua verificação de reabertura e passou nas execuções posteriores. A revisão independente identificou a causa da oscilação: o leitor primeiro anuncia reconexão após o 401 e, quando a remoção assíncrona sob Web Locks termina, anuncia invalidação. O teste esperava apenas o estado transitório. Agora exige cópia inicialmente presente, remoção efetiva, mensagem final de invalidação e artigo oculto antes de tentar reabrir offline; as verificações existentes de indisponibilidade e ausência de texto permanecem. Código e políticas offline não foram alterados.

As verificações integradas online de troca de identidade, revogação e recuperação constam do run direcionado; a falha de revogação offline deixa a garantia específica entre abas sem comprovação completa e não deve ser confundida com aprovação do critério de isolamento em todas as condições. A consulta offline permanece somente leitura. Nenhuma política de autorização ou SessionGuard foi alterada.

## Revisão e gates

Revisão adversarial em agente separado examinou especificação, engenharia e invariantes; apontou a corrida de restauração e depois a lacuna de execução contínua das fixtures. Ambas foram corrigidas e reavaliadas, sem finding acionável remanescente no diff revisado. A revisão não aprova CI nem substitui QA humano.

O checkpoint local anterior registra 11 tentativas, cinco remediações e uma revisão: 3.921,1 segundos somados; 16.405.540 tokens de entrada reportados (15.320.064 cached) e 137.944 de saída. As rotas desses recibos foram `VERIFIED_PROVIDER_REPORTED`; valores são métricas reportadas, possivelmente cumulativas, não custo financeiro nem evidência da sessão atual. `state.json` e atestações permanecem em `integrated-cycle-648ef02/`.

CI remoto: **CI_NOT_RUN** para o novo diff; indisponibilidade por billing informada pelo mantenedor. A consulta aos jobs existentes do [run 43653553476](https://github.com/carloshgalves/IWrite/actions/runs/43653553476) retornou `runner_id=0` e `steps=[]` para frontend e backend: não há execução de testes nesses jobs. Nenhum job foi disparado manualmente ou declarado aprovado. Revisão humana das capturas sintéticas e de zoom real de 200% permanece pendente; 640 px não equivale a zoom real. Merge, deploy e fechamento da issue continuam sujeitos a decisão humana.
