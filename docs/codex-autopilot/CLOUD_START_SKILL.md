# Codex Cloud IWrite — Start skill

This skill belongs to the published Codex Cloud environment for carloshgalves/IWrite. It never starts production services.

1. Confirm repository, remote branch and HEAD; read AGENTS.md, docs/codex-autopilot/POLICY.md and active Issue/PR.
2. Run: bash scripts/codex_cloud/verify.sh preflight. Record true tool capabilities.
3. Reuse installed dependencies; missing JDK/Node/Docker are environment blockers, not test PASS. Do not access Windows/WSL volumes.
4. Choose validation by scope: frontend: bash scripts/codex_cloud/verify.sh frontend; backend/Flyway: bash scripts/codex_cloud/verify.sh backend; cross-layer: bash scripts/codex_cloud/verify.sh full.
5. Backend mode creates one fresh PostgreSQL container without reusing any existing DB/volume; it removes only its own container. If Docker is inaccessible, mark DB/E2E NOT_RUN.
6. Record actual commands, exit codes and SHA. No real manuscripts, production data, external deploy, purchased infrastructure or secrets.
7. Independent review must run in another Codex task/context on the pushed HEAD. Do not confuse a self-review with a GitHub required approval.
