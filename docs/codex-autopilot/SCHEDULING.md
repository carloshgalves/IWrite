# IWrite Codex Cloud — política de disparos e renovação de cota (#309)

## Configuração aprovada pelo proprietário — 30/10/2026

- **Agenda canônica:** `06:30` todos os dias em `America/Fortaleza`. Expressão para provedores que suportam cron+timezone: `30 6 * * *` + `America/Fortaleza`.
- **Piloto de hoje, 30/10/2026:** único disparo pretendido às `18:55` em `America/Fortaleza`, se (e somente se) um executor **Codex Cloud IWrite** com agendamento vinculado ao ambiente/repo estiver disponível. Esse disparo **não** substitui permanentemente o padrão. Não repetir o piloto diariamente.
- **Execução manual:** pode ocorrer a qualquer momento a partir do ambiente publicado **IWrite**, usando `docs/codex-autopilot/PROMPT.md` e o marcador `CODEX_CLOUD_AUTOPILOT — MANUAL_RUN`. Exatamente o mesmo pipeline que a rotina automática: discovery, branch/HEAD, issue, testes, review independente, gate, checkpoint e relatório.
- **Modelo de execução:** todas as entradas (06:30, piloto, manual, quota reset) devem usar o mesmo **executor remoto Codex Cloud**, com repositório `carloshgalves/IWrite`, `master` como branch canônica e uma trava de escritor verificável por branch/PR. Dedupe: não iniciar outra execução equivalente enquanto existe writer ativo na mesma branch. Revisores podem operar em sessão separada e read-only.
- **Status:** a disponibilidade de **tarefas Codex Cloud** foi provada; não foi provado neste projeto que a interface nativa oferece um scheduler para dispará-las automaticamente em um horário. Um lembrete do ChatGPT/automação web genérica **NÃO** equivale a iniciar tarefa Codex Cloud no ambiente. Não registrar `SCHEDULED` sem id, plataforma, ambiente, horário, link e primeiro recibo de execução do executor correto.

## Cota: consultar /status, não presumir que esteja invisível

1. **Consultar o `/status` da sessão Codex autenticada**, usando o terminal **interativo/TUI** do Codex, quando esse canal existir. O comando exibe a cota restante e os horários de reset de janelas como 5h e semanal. Registrar somente percentuais, data/hora, timezone, janela, versão do Codex e horário da leitura; não copiar account tokens nem logs privados. A página de uso autenticada pode ser fonte alternativa, mas verificar conta/workspace.
2. `/status` **não é um comando normal do shell** (`codex exec '/status'` não executa a slash command). Não alegar que foi lido em subprocesso não interativo, nem forçar TTY inseguro. Se existir uma interface de status confiável e autorizada do executor, utilizá-la, sem reutilizar API key paga ou credenciais do browser.
3. Quando qualquer limite **necessário à execução** estiver com `remaining_percent <= 10`, registrar um checkpoint e o relatório antes de esgotar. Determinar o próximo horário em que **todos os limites bloqueadores** terão renovado: se mais de uma janela relevante estiver sem cota, selecionar o reset **mais tardio** dentre elas (por exemplo, limite 5h e semanal). Não confundir renovação semanal com renovação 5h.
4. **Agendamento de recuperação:** executar `run_at = último reset bloqueador + 10 minutos`. A data/hora deve ser completa, timezone e fonte conhecidos, futura e da MESMA conta. Antes de criar o agendamento, consultar se um `once` com o mesmo repositório/issue/clock já existe. Criar **no máximo um** agendamento de recuperação para esse reset e salvar no checkpoint `schedule_id`, `source`, `reset_at`, `run_at`, `environment_id` e `status`. O próximo disparo deve revalidar a cota antes de usar tokens e não assumir que horário estimado garante renovação.
5. A recuperação deve ser criada **apenas** se há uma ferramenta nativa autorizada que agende **uma NOVA execução do ambiente Codex Cloud correto**, sem custos de API/assinatura adicionais não autorizados. No CLI, `/status` pode fornecer o reset mas não cria por si só a tarefa futura. Se a ferramenta de agendamento não existir, registrar `RESET_KNOWN_SCHEDULER_UNAVAILABLE` e manter o fallback fixo das 06h30 + execução manual, sem spam de polling, sem loops de `sleep` e sem prometer o restart autônomo.
6. Se `/status` estiver indisponível, faltar timezone/data completa, a informação divergir ou houver `model at capacity` (isso não é necessariamente reset de cota), registrar `QUOTA_UNVERIFIED`/ `MODEL_CAPACITY` e parar ordenadamente; não inventar reset. Eventual novo banco de resets/créditos só com consentimento específico.

## Idempotência, não duplicação e trabalho existente

- Todo disparo começa lendo `docs/codex-autopilot/WORK_SELECTION.md` e **revalidando PRs/HEADs ao vivo**. O piloto não começa novamente #304: o exemplo de 30/10 era a PR #307 aguardando REVIEW_NEW_SESSION.
- Não rodar simultaneamente dois escritores na mesma PR (piloto 18h55, rotina 06h30, manual ou reset+10). Caso haja uma sessão ativa, registrar `SKIP_LOCKED` ou entregar um follow-up seguro à execução existente, se o produto suportar.
- Uma execução manual **não desativa nem altera** a agenda 06h30. Uma recuperação `once` também não substitui o disparo diário.
- Qualquer merge depende de revisão independente real no HEAD final, zero findings, testes efetivos (CI Actions sem billing = CI_NOT_RUN, sem checks obrigatórios configurados), `expected_head_sha` na operação de merge. O modo piloto pode operar como `DRY_RUN` antes de autorizar mutações de produto.

## Aceite da configuração

Para declarar `SCHEDULER_READY`, anexar no GitHub:
- ID e URL da automação **no produto certo**; timezone `America/Fortaleza`, tarefa cloud e `environment_id` IWrite; confirmação de notebook desligável
- Um recibo real do piloto `18:55` em 30/10/2026 (ou, se o horário passou sem scheduler, registrar `MISSED_NOT_SCHEDULED` e rodar piloto manual, nunca falsificar start)
- Teste de `Run now`/entrada manual usando o mesmo prompt, sem colisão de writer
- Exemplo `/status` **real** e sanitizado, com janela e timezone; cálculo de reset+10 e confirmação de dispositivo `once` no executor Codex Cloud, ou `RESET_KNOWN_SCHEDULER_UNAVAILABLE`
- Só após o piloto completo, fixar `06:30` diário, sem duplo agendamento de teste.
