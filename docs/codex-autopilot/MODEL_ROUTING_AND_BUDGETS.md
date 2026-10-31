# Codex Cloud Autopilot — roteamento comprovável, cota e custo por fase

**Autoridade:** #318, complementa `POLICY.md`, `WORK_SELECTION.md`, `REPORT_TEMPLATE.md` e a skill. O objetivo não é aumentar autonomia financeira, nem instalar APIs pagas. O executor continua condicionado ao que o produto Codex Cloud realmente expõe.

## 1. Escolha de modelos por atividade

A decisão é sobre **capacidade**, não uma lista fixa de marcas/modelos. Usar as opções de modelo e effort efetivamente disponíveis ao invocador, sem supor que o modelo principal da UI muda ao escrever instruções.

| Fase | Preferência de capacidade | Reasoning solicitado | Escalonamento |
|---|---|---|---|
| DISCOVER, TRIAGE e REPORT | menor custo/consumo que preserve precisão | low | medium se fontes GitHub divergirem |
| PLAN e IMPLEMENT comuns | modelo de programação atual disponível | medium | high se bugs difíceis comprovados |
| TEST repetitivo/checkpoint | modelo econômico disponível, comandos determinísticos | low/medium | high só para diagnóstico adversarial |
| REVIEW_NEW_SESSION, RE_REVIEW_NEW_SESSION | modelo independente, apropriado ao risco | medium | high para auth, tenancy, concorrência e privacidade |
| Arquitetura ou finding de segurança excepcional | modelo forte somente sob justificativa objetiva | high | xhigh **apenas** se a conta permitir e o ganho justificar consumo |

**Antes de cada spawn:** consultar o catálogo de modelos/effort exposto pelo invocador (se houver), selecionar explicitamente os parâmetros `model` e `reasoning` suportados. Se não houver controle/telemetria, usar o modo disponível, registrar `MODEL_ROUTING_UNVERIFIED` e não atribuir economia ou troca real. Nem uma linha no prompt nem o seletor do coordenador prova o modelo de um subagente. Capacidade ocupada ≠ esgotamento comprovado de cota.

**Prova de cada agente:** checkpoint de sessão com `session_id`, `phase`, `agent_role`, `requested_model`, `requested_effort`, `effective_model`, `effective_effort`, `effective_source`, `started_at` e `ended_at` (timestamps ISO 8601 com offset), além de `effective_receipt_ref` apontando para recibo sanitizado versionado ou link de artefato quando houver. Fontes aceitas: `provider_response`, `codex_session_metadata`, `executor_session_receipt`, `runtime_receipt` e `executor_receipt`. O efetivo deve vir de recibo do invocador/provedor ou metadados da sessão, nunca de inferência. Sem recibo: ambos `effective_*` e `effective_source` devem ser `null`, e o relatório declara `MODEL_ROUTING_UNVERIFIED`. Modelos/effort diferentes do solicitado exigem `fallback_reason`. O validador apenas verifica consistência de recibos apresentados; **não acessa nem autentica o provedor**.

## 2. Telemetria honesta, limites de custo e consumo

- Capturar `input_tokens`, `output_tokens`, `cost_usd` **somente** se o executor fornecer valores observados para a **mesma sessão**. Informar `usage_source` (`provider_usage_receipt` ou `executor_usage_receipt`) e `usage_receipt_ref` para um recibo sanitizado quando houver dados; sem esses campos, consumo permanece desconhecido. Sem telemetria, `usage:null`, `usage_source:null`, relatório `USAGE_TELEMETRY_UNAVAILABLE`. Tokens de API **não equivalem necessariamente** à franquia Codex/Work da assinatura; custo $0 só significa custo adicional observado/registrado, não consumo zero de cota.
- Capturar cota separadamente (`quota_observation`) somente de `codex_tui_status`, `provider_account_ui` ou `provider_receipt`, com `window`, percentual e timestamp. `Account: Unknown / Limits: refresh requested` implica `QUOTA_UNVERIFIED`. Não fabricar porcentagens nem inferir reset por tempo de execução.
- Limites *padrão de tempo ativo por fase* (soft, **não convertíveis em tokens ou dinheiro**): PREFLIGHT 3 min; DISCOVER 5; TRIAGE 5; RESUME 3; PLAN 5; IMPLEMENT 30; TEST 20; REVIEW_NEW_SESSION 15; REMEDIATE/REMEDIATION 15; RE_REVIEW_NEW_SESSION 15; MERGE_GATE 5; MERGE_COMMIT 3; CLOSE_ISSUE 3; NEXT 2; REPORT 7. Ao ultrapassar, registrar e parar de despachar trabalho *novo* para salvar checkpoint, não interromper processos de forma que cause perda de evidência.
- **Limite de invocações por fase/run:** PREFLIGHT 1, DISCOVER 1, TRIAGE 1, RESUME 1, PLAN 1, IMPLEMENT 3, TEST 2, REVIEW_NEW_SESSION 2, REMEDIATE/REMEDIATION 2, RE_REVIEW_NEW_SESSION 2, MERGE_GATE 1, MERGE_COMMIT 1, CLOSE_ISSUE 1, NEXT 1, REPORT 2. Antes de cada dispatch usar `--can-dispatch-phase`. Isso é guard de admissão, não interrompe tarefa já iniciada e não substitui limite do provedor.
- Limite financeiro: **nenhuma API com cobrança própria, recarga de créditos, upgrade ou provider adicional** sem autorização explícita. Quando existir métrica verificável de custo/cota por fase, aplicar limites que o usuário/provedor realmente fornecer; se não existir, registrar indisponibilidade e respeitar os limites de tempo, número de spawns e suites, sem simular um teto monetário.
- Checkpoint incremental a cada fase e **antes** de primeira suíte ampla/review; preservar acesso em caso de corte súbito. Não há scheduler cloud comprovado e `/status` interativo sozinho não cria o wake-up.

## 3. Reexecuções e filas (por HEAD)

- Testes TDD: loops **focados** podem rodar conforme necessidade; registrar seam, comando, HEAD e exit code. Não usar suíte ampla como substituto de cada ciclo RED/GREEN.
- Testes amplos: **1 execução final padrão por suite+HEAD**. Permite **uma única segunda execução** por suite+HEAD se houve falha transitória com diagnóstico registrado (`reason: TRANSIENT_VERIFY`, campo `diagnosis`). A terceira é bloqueada em execução automática; abrir diagnóstico/issue ou solicitar decisão explícita. Alteração real de HEAD inicia nova certificação, mas não autoriza executar suites repetidamente sem mudança significativa.
- Se suíte completa demonstrou um erro intermitente isolado, preferir reexecução focal, exclusão de concorrência e análise do harness. Reportar a primeira rodada FAIL mesmo que a focal passe; não converter `644 PASS / 1 FAIL` em PASS integral.
- Reconhecer duplicidade em jobs paralelos: não iniciar full frontend/backend/lint/build novamente se já certificado no mesmo HEAD e escopo. Não confundir testes do implementador com testes executados pelo revisor.
- Checkpoint do executor deve registrar `full_suite_runs_by_head`, causa de cada reexecução e `last_verified_sha`.

## 4. Contrato JSON e validação offline

O executor pode salvar uma evidência **sanitizada**, sem prompts, tokens ou dados pessoais, como arquivo próprio do relatório ou anexo versionado sintético. Exemplo **ilustrativo não executado**:

```json
{
  "sessions": [{
    "session_id": "illustrative-run-implement-1",
    "phase": "IMPLEMENT", "agent_role": "implementer",
    "requested_model": "available-code-model", "requested_effort": "medium",
    "effective_model": null, "effective_effort": null, "effective_source": null, "effective_receipt_ref": null,
    "usage": null, "usage_source": null, "usage_receipt_ref": null,
    "started_at": "2026-10-30T19:33:00-03:00",
    "ended_at": "2026-10-30T19:34:00-03:00"
  }],
  "validations": [
    {"head_sha": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "suite": "backend/maven",
     "kind": "FULL", "reason": "FIRST_FINAL", "exit_code": 0}
  ]
}
```

```bash
PYTHONDONTWRITEBYTECODE=1 python3 scripts/codex_autopilot_telemetry.py --evidence-json /tmp/session-evidence.json
PYTHONDONTWRITEBYTECODE=1 python3 scripts/codex_autopilot_telemetry.py --evidence-json /tmp/session-evidence.json --can-dispatch-phase IMPLEMENT
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts -p 'test_codex_autopilot_telemetry.py'
```

`VALID` significa **schema/limites consistentes**, não modelo certificado se `model_routing=MODEL_ROUTING_UNVERIFIED`, nem consumo conhecido se `usage_telemetry=USAGE_TELEMETRY_UNAVAILABLE`. O relatório deve publicar ambos os campos separadamente; não atribuir consumo de sessões desconhecidas aos modelos declarados.

## 5. Aplicação na próxima execução

1. Ler `WORK_SELECTION.md`, classificar candidatas com `scripts/codex_autopilot_selection.py`, conferir fatos GitHub e registrar `risk_score` e `beta_urgency_score` distintamente.
2. Construir registro antes do spawn com modelo/effort pedidos; confirmar os efetivos no retorno **se o executor os oferecer**. Preservar `null` quando não oferecer.
3. Rodar o guard `--can-dispatch-phase` com a evidência atualizada antes de **cada novo spawn**; aplicar os limites de tempo, número de despachos e reexecução antes de **cada nova** chamada custosa; manter contador para a mesma suite/HEAD.
4. Registrar recortes de telemetria observada e sua ausência no relatório e checkpoint. Medir `/status` somente quando houver resposta confiável.
5. Emitir `ROUTING_NOT_VERIFIED` e/ou `USAGE_TELEMETRY_UNAVAILABLE` explicitamente caso não possa medir. Isto **não interrompe automaticamente desenvolvimento seguro**, mas impede afirmar otimização de custo que não foi comprovada.
