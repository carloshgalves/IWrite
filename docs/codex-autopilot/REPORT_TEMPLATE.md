# Codex Cloud Autopilot — Run YYYY-MM-DD (RUN_ID)

**Projeto:** REPO · **Tipo:** agendado 06h30 / manual / reset-verificado+10min
**Estado:** IN_PROGRESS / BLOCKED / REPORT_SAVED_EARLY / FINISHED / IDLE
**Baseline branch / HEAD:** …
**Fonte de quota:** VERIFIED (fonte, horário e janela) / UNAVAILABLE
**Quota restante %:** SOMENTE quando medida; caso contrário "não disponível"
**Modelo e reasoning efetivos:** registrar por sessão/agente, não inferir do prompt

## 0. Auditoria de modelos, reasoning, quota e consumo (#318)

**Validador:** `python3 scripts/codex_autopilot_telemetry.py --evidence-json <arquivo>` — status/schema, não atestado do provedor.

| Sessão/role e fase | Modelo pedido / effort | Modelo efetivo / effort | Fonte efetiva ou UNVERIFIED | Tempo ativo | Tokens/custo **observados** ou UNAVAILABLE | Quota medida ou UNVERIFIED |
|---|---|---|---|---|---|---|
| preencher uma linha **por sessão**, inclusive coordenador e revisor independente | … | … | … | … | … | … |

**Limites por fase:** tabela de tempo máximo e tempo apurado (soft), total observável apenas das sessões com recibo; se parcial, indicar parte desconhecida. **Franquia inicial/final da conta:** fonte, janela e timestamp ou UNVERIFIED. **Roteamento aplicado:** VERIFIED/PARTIAL/MODEL_ROUTING_UNVERIFIED. **Consumo:** OBSERVED/PARTIAL/USAGE_TELEMETRY_UNAVAILABLE.

**Execuções integrais por suite+HEAD:** contagem, comando, exit, razão de cada repetição e diagnóstico. Primeira completa `FIRST_FINAL`; **segunda máxima** `TRANSIENT_VERIFY` com causa; terceira requer bloqueio/decisão. Nenhum resultado FAIL vira PASS por execução focal isolada.

## 1. Por que este trabalho foi selecionado?
- **Issue/PR priorizada:** link / status / dependências
- **Release class:** BETA_REQUIRED / BETA_SECURITY_BLOCKER / BETA_ENABLER / POST_BETA (e autoridade #274, link e provas).
- **`beta_urgency_score` e `risk_score`** distintos (0–100), com justificativa; caso de exceção HIGH com prova de exposição atual ou rebaixamento para POST_BETA.
- **Inventário comparativo:** registrar classe, fase e por que cada candidata beta obrigatória foi ou não escolhida.
- **Impacto no beta:** P0/P1, requisito específico e razão objetiva
- **Candidatos rejeitados:** blockers de negócio/custo/deploy, PR em andamento, dependência, baixa prioridade

## 2. Entregas — impacto micro e macro
| PR/Issue e SHA | Mudança observável | Impacto micro (código/teste/UX) | Impacto macro (risco/etapa beta) | Verificação |
|---|---|---|---|---|
| … | … | … | … | PASS/FAIL/NOT_RUN com comando, exit, review |

## 3. Achados e remediações
| Finding | Severidade | Evidência | Estado OPEN/RESOLVED | Próximo passo |
|---|---|---|---|---|

## 4. Pendências e estimativas
**Não inventar prazo de calendário.** Separar horas ativas e sessões possíveis da espera pela cota.

| Atividade | O que falta / bloqueios | Otimista–realista–pessimista (h ativas) | Sessões estimadas | Confiança / hipóteses |
|---|---|---|---|---|

## 5. Oportunidades fora da slice e overengineering evitado
| Melhoria ou possível bug | Observado ou hipótese? | Valor para usuário/beta | Issue vinculada ou PROPOSED | Por que fora do escopo atual |
|---|---|---|---|---|

## 6. Ambiente, CI, revisão e risco
- Capacidade cloud: Docker / PostgreSQL / Node / Java / loopback: PASS/NOT_RUN/BLOCKED
- Checks do GitHub para HEAD: CI_PASS/CI_NOT_RUN/CI_FAIL/unknown
- Revisão independente real: link e SHA
- Merge commit executado? (link) ou bloqueio
- Precisa de validação local humana? comando exato, resultado ainda **NOT_RUN**
- Nenhum deploy/pagamento/dado privado efetuado

## 7. Retomada inequívoca
- Branch / PR / HEAD a reutilizar:
- Fase atual:
- Próxima ação executável:
- Decisão humana realmente necessária:
- Wake-up reset+10min: **ID verificado** / não disponível; fallback 06h30
