## Summary

-

## Scope

- [ ] Backend
- [ ] Frontend
- [ ] Database migration/schema
- [ ] Docker/infrastructure
- [ ] Documentation
- [ ] Dependencies
- [ ] Security

## How to test

-

## Checks performed

- [ ] Build: backend compile
- [ ] Build: frontend build
- [ ] Tests: backend tests
- [ ] Tests: frontend tests
- [ ] Lint/typecheck
- [ ] Smoke test
- [ ] Security check
- [ ] Migration/schema review
- [ ] Changelog updated
- [ ] Components catalog updated
- [ ] ADR added/updated
- [ ] Not applicable; explain in Notes

## Risk areas

-

## Documentation updated

- [ ] `CHANGELOG.md`
- [ ] `AGENTS.md`
- [ ] `.aidev/CODE_STYLE.md`
- [ ] `.aidev/DEPENDENCIES.md`
- [ ] `.aidev/PROCESS.md`
- [ ] `.aidev/QUALITY.md`
- [ ] `.aidev/SECURITY.md`
- [ ] `.aidev/INFRASTRUCTURE.md`
- [ ] `.aidev/COMPONENTS.md`
- [ ] `.aidev/GLOSSARY.md`
- [ ] `.aidev/ACTIONS.md`
- [ ] `.aidev/METRICS.md`
- [ ] `.aidev/CODE_REVIEW.md`
- [ ] `.aidev/TESTING.md`
- [ ] `.aidev/RELEASE_NOTES.md`
- [ ] Not applicable

## Screenshots/Videos

-

## Pipeline de evidências

- Issue/spec e ADRs aceitos:
- Base/HEAD e escopo fechado:
- RED reproduzido (ou N/A justificado):
- Testes focais e suite relevante (comandos, contagem, exit codes):
- PostgreSQL real em stack **isolada** e limpeza comprovada, quando aplicável:
- Controles negativos/regression-audit e mutantes detectados, quando o risco justificar:
- Revisão independente (`iwrite-review`: spec, engenharia, invariantes) e findings OPEN:
- Browser QA/export/autosave/offline/migrações reais: PASSOU / NÃO EXECUTADO / MANUAL PENDENTE:
- Privacidade/tenant/role/idempotência/concorrência auditadas:
- Gate humano do beta/release: GO / NO-GO / PENDENTE:

> Siga `docs/agents/implementation-pipeline.md`. Evidências faltantes não equivalem a aprovação de merge/deploy.

## Notes

- Considere os resultados efetivos dos workflows em `.github/workflows/`; a presença do YAML não comprova execução green.
