# Política obrigatória — CI indisponível por billing/runner

Aplica-se a **todas** as skills canônicas, wrappers de descoberta, subagentes, revisões, pipelines e orquestradores deste repositório. `AGENTS.md` manda carregar esta política; a skill da fase complementa, nunca contradiz. A falha do GitHub Actions não autoriza pular testes, baixar guarda de segurança, fingir sucesso, pagar pelo usuário ou realizar merge/deploy.

## Detecção — diagnóstico, não suposição

1. Inspecione run, jobs e steps, especialmente `runner_id=0`, `steps=[]`, duração curta e mensagens do GitHub. Esses sinais indicam **job não iniciado**, mas NÃO comprovam sozinhos causa financeira. Classifique como `CI_UNAVAILABLE` e `BILLING_SUSPECTED` até confirmação do billing/quota/permissões pelo proprietário.
2. Se o job recebeu runner e executou steps, inspecione os erros: uma regressão real é `FAILED`, nunca disfarce como billing. Verificação de segurança não disponível por licença (como Dependency Review) é um bloqueio distinto `UNAVAILABLE_ENTITLEMENT`.
3. Registre URL do run, SHA, horário, runner/steps, hipótese/certeza da causa. Não cancele, reconfigure billing/Actions ou altere branches protegidas por conta própria.

## Fallback local proporcional

- **Continuar na branch/worktree existente**, sem recriar trabalho. Executar uma vez os comandos locais equivalentes (ou menores inicialmente) de unit, lint, build, integration e E2E de acordo com risco e mudança, capturando **comando real + exit code + SHA + escopo**. Validar também o próprio diff com `git diff --check`, review e negativos relevantes; CI e testes locais são provas separadas.
- Se mudança sensível exigir banco/containers, usar **somente instância/volume criados por este teste**, teardown registrado antecipadamente, e evidência de cleanup. Reutilizar cache/imagens imutáveis é permitido; NUNCA reutilizar banco, container, volume ou schema mutável do desenvolvedor, staging ou produção. Sem isolamento autorizado, marcar `NOT_RUN`, não improvisar.
- Reportar: `LOCAL_PASS`, `LOCAL_FAIL`, `CI_NOT_RUN` ou `VALIDATION_BLOCKED` por verificação, identificando cobertura e lacunas. Checks obrigatórios não executados permanecem pendentes. Não mudar required checks nem criar status falsos para facilitar merge.
- Persistir findings, logs sanitizados e checkpoints sucintos no Git/PR, preservando evidência real e privacidade. Não publicar chaves, segredos, cookies, PII, conteúdo protegido ou relatórios operacionais privados: manuscritos, isolamento entre usuários, admissão beta, idempotência/autosave e recuperação de rascunhos.
- Se faltar cota do agente, executor ou ambiente, registrar `BLOCKED_QUOTA`/`BLOCKED_ENVIRONMENT` e entregar Draft PR/WIP recuperável; não fazer loop de polling, reruns enormes nem trocar modelo para contornar limite de conta.
- Se CI voltar, conferir a evidência do **HEAD final** e repetir apenas o conjunto afetado pelas mudanças posteriores. Não afirmar que testes antigos provam integração nova.

## Gate humano

**A ausência de billing nunca muda a autoridade de release:** #274, #276, #279 e #85. É permitido abrir/atualizar Draft PR e emitir um parecer de revisão sustentado por provas locais; passar localmente não autoriza merge automático, publicação, uso operacional de PDFs/clientes/manuscritos reais nem encerrar pendência de segurança. A decisão de exceção/aceite pertence ao operador humano e deve ficar explícita na PR.

## Checklist final no handoff

`Issue / PR / base SHA / HEAD SHA / CI run URL / runner + steps / diagnósticos / testes locais com exit codes / controles negativos / limpeza Docker / revisão + findings / checks NOT_RUN / risco residual / decisão humana necessária`.

Não inferir `billing` de uma mensagem vermelha genérica. Não habilitar serviços pagos ou provisionar runners sem autorização explícita.
