# Docker test resource lifecycle

Database-backed and Docker-backed tests must use fresh, isolated infrastructure created specifically for the validation run. A test must never run against an already-existing developer database, PostgreSQL container, Compose stack, Docker container, volume, or network.

The point is both correctness and safety: pre-existing state can make tests false-green/false-red, and teardown must never risk deleting a developer resource that the test did not create.

## Scope

This rule applies to tests, reviews, benchmarks, migration checks, E2E runs, load validations, and any other temporary verification that needs a database or Docker infrastructure.

- If the validation needs PostgreSQL, provision a fresh database service/container for that run rather than pointing at an already-running local database.
- If the validation needs Docker, create fresh containers and test-owned storage/networking for that run.
- CI service containers and Testcontainers are acceptable when they are created fresh per run and automatically destroyed afterward.
- Reusable Testcontainers and long-lived local Docker services are not acceptable test infrastructure.

This rule does not authorize deleting any developer service, database, container, volume, or network that existed before the verification began. Those resources must remain untouched and must not be used as the test target.

## Isolate before creating

Prefer a unique Compose project name or explicit labels/names so the complete lifecycle is owned by a single validation run. Test storage must also be fresh; do not attach the temporary stack to a volume that predates the run.

Example:

```bash
project="iwrite-test-$$"
cleanup() {
  docker compose -p "$project" -f docker-compose.yml down -v --remove-orphans
}
trap cleanup EXIT INT TERM

docker compose -p "$project" -f docker-compose.yml up -d --wait db
# run the validation against this fresh database only
```

Register the trap or equivalent `finally`/framework teardown before `up` so failures still clean the resources.

If a Compose file declares fixed/external volume or container names that would cause reuse, use a test override or another isolated setup instead. A unique Compose project name is not sufficient if the configuration still points at shared storage.

## Direct Docker resources

For one-off containers, prefer `docker run --rm`. If the test creates a named or anonymous volume outside Compose, capture its exact name/ID and remove it explicitly in teardown.

Do not rely on `docker system prune`, `docker volume prune`, or other broad cleanup commands: they can delete unrelated developer resources and do not prove that the test owns what it removes.

## Framework-managed containers

When a framework such as Testcontainers owns the lifecycle, keep its cleanup/reaper behavior enabled and do not opt into reusable containers for test-only infrastructure. Each validation run must receive a fresh container/database state. If custom lifecycle code creates extra containers or volumes, that code is responsible for their teardown too.

## Completion check

A database/Docker-backed verification is not complete until:

1. fresh isolated infrastructure was created for that run;
2. the test result is known;
3. teardown has run even on the failure path where practical;
4. no container or volume created by that verification remains.

Use the Compose project, labels, or captured resource names/IDs to verify cleanup. Pre-existing developer resources must neither be used by the test nor touched by teardown.

## Required teardown of all new test resources (2026-10-28)

Every newly created test resource must be removed after the run, including
failed tests and Ctrl+C: containers, anonymous/named volumes, networks, and
images built/pulled specifically for that run. Register teardown BEFORE
creating resources, record unique names/IDs/labels, and verify absence
AFTER teardown. Never remove any resource that existed before the test.
Never use `docker system prune`, broad volume/network/image pruning, or a
developer database/container as an integration-test target.

Prefer existing images with `--pull=never`, `docker run --rm` and tmpfs
rather than persistent volumes. If a new image must be built or pulled,
record its exact test-owned reference and delete it in teardown. If Docker
becomes unavailable during cleanup, report cleanup FAILED/UNKNOWN, never PASS.
SIGKILL, host power loss and daemon crashes cannot guarantee trap execution;
recover leftovers by exact test-run labels, with manual inspection where
ownership cannot be proved.

The stock `docker-compose.yml` contains fixed container names, ports and a
persistent volume; DO NOT use it for a disposable test run (a different
Compose project name does not override fixed `container_name`).

For the #304 Owner offline PostgreSQL HTTP test on the WSL host, use
`bash scripts/testing/verify-owner-offline-db.sh <issue-304-worktree>`.
The helper pins the reviewed HEAD, rejects dirty source, uses a cached
`postgres:16` image without pulling, starts a uniquely labeled temporary
container with a random localhost port and tmpfs, explicitly sets all
`TEST_DB_*` variables, and verifies removal. The default
`TestDatabaseInitializer` URL (`localhost:5435/iwrite_test`) must NEVER
be used on a pre-existing PostgreSQL because the test drops that database.

Only small ignored test logs remain in `target/host-validation` as evidence.
Archive their summary in the PR and remove old logs by *exact path* if
needed; do not wipe unrelated build caches, Docker resources or projects.


## E2E Playwright offline #307 — host WSL, sem stack Docker persistente

A Draft PR #307 (`agent/orchestrate/issue-304`, SHA `7b1d162`) pode executar
o E2E de consulta offline por meio do runner em
`scripts/testing/verify-owner-offline-e2e.sh` da branch de ferramentas da
Draft PR #299. Ele **não** usa o Compose do desenvolvedor.

Execute em terminal WSL com ferramentas Java, Node e Playwright já presentes:

```bash
cd ~/dev/IWrite-orchestrator-fix
git fetch origin --prune
git switch --detach origin/fix/orchestrator-preflight-pr-identity-20261028
bash -n scripts/testing/verify-owner-offline-e2e.sh
PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s scripts/agents -p 'test_*.py'
bash scripts/testing/verify-owner-offline-e2e.sh ~/dev/IWrite/.worktrees/orchestrate-304
```

O script exige a worktree no HEAD exato da PR #307, sem mudanças de
código. Não baixa dependências nem instala navegador automaticamente: caso
não existam, registre `NOT_RUN` e configure-as separadamente, com análise de
uso de disco. Compila o backend e o frontend localmente, inicia a aplicação
em portas livres 127.0.0.1, com banco PostgreSQL novo em tmpfs e credenciais
demo sintéticas efêmeras. Executa unicamente
`web/e2e/offline-consultation.e2e.ts`: preparação da cena, recarga realmente
offline, desbloqueio, expiração simulada de 72h e checagem de cache.
`page.clock.fastForward(259200000)` simula o tempo; não requer esperar
três dias. A evidência fica em `target/host-e2e-<run-id>` com permissão
restrita, sem armazenar a senha local nem credenciais da demo. O estado
de cookies criado pelo Playwright é removido; um estado anterior é restaurado.

O `trap` mata apenas os dois processos iniciados pelo runner, remove somente
o PostgreSQL com a label única, e verifica contêineres/volumes/redes ligados
ao run-id. Não cria imagens, redes nem volumes persistentes. Não usar prune.

**Escopo:** a aprovação desse E2E focal **não** atesta instalação PWA real,
todos os interleavings de duas abas, revogação, manipulação hostil de relógio
ou revisão adversarial. Registrar essas lacunas como `NOT_RUN` e implementar
os testes obrigatórios restantes antes de declarar a PR inteira pronta.
