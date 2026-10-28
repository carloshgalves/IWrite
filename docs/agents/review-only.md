# Independent review mode for a Draft PR

The focused mode reuses the orchestrator's read-only review agent, schema
and GitHub comment persistence without advancing the parent test checkpoint,
reimplementing the feature, remediating code, merging, or deploying.

## Commands on the authorized WSL host

```bash
cd ~/dev/IWrite/.worktrees/orchestrate-304
git status --short
git fetch origin --prune
git merge --ff-only origin/agent/orchestrate/issue-304

cd ~/dev/IWrite-orchestrator-fix
git fetch origin --prune
git switch --detach origin/fix/orchestrator-preflight-pr-identity-20261028
PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s scripts/agents -p 'test_*.py'
node .agents/validate-skills.mjs
git diff --check origin/master...HEAD

python3 scripts/agents/orchestrate_review.py --issue 304 --pr 307
python3 scripts/agents/orchestrate_review.py --issue 304 --pr 307 --execute
```

The first invocation is a DRY RUN. The second invokes one independent Codex
reviewer on the exact PR SHA with a clean existing worktree. If the worktree
is dirty/outdated, it aborts instead of modifying it. The review writes its
own evidence under target/model-orchestration/issue-304/adversarial/<SHA>/
and an advisory summary comment on PR #307. It leaves the parent #111
checkpoint and all test/release gates unchanged.

Review findings require remediation on the implementation PR and new negative
regressions; only the new commit should be re-reviewed. This mode does not
certify host-run tests or bypass sandbox Docker/network restrictions.

The standard parent workflow can still be used when its mandatory test gate
is legitimately satisfied with auditable evidence; never fake PASS, manually
edit checkpoint tests, bypass sandbox limitations or automatically merge.
No Docker resources are created by review-only mode. Any subsequent external
tests must follow docs/agents/docker-test-lifecycle.md, with strict cleanup.

## Bounded remediation and fresh independent re-review (Issue #304 / PR #307)

After the first review-only call has written the exact-HEAD `review-result.json`,
run from the **orchestrator tools worktree**:

```bash
cd ~/dev/IWrite/.worktrees/orchestrate-304
git status --short
git fetch origin --prune
git merge --ff-only origin/agent/orchestrate/issue-304
cd ~/dev/IWrite-orchestrator-fix
git fetch origin --prune
git switch --detach origin/fix/orchestrator-preflight-pr-identity-20261028
PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s scripts/agents -p 'test_*.py'
python3 scripts/agents/orchestrate_remediate.py --issue 304 --pr 307
python3 scripts/agents/orchestrate_remediate.py --issue 304 --pr 307 --execute --max-cycles 3
```

This mode is scoped to the **existing** Owner-only PR #307. Export authorization
finding in `BookExportService.java` is pre-existing master debt, tracked in
**Issue #208**; the finding remains an explicit external risk, not a code change
inside #307. Other export/security regressions remain in scope if detected.

Each cycle consumes the persisted independent review, runs a distinct Codex
`remediate` session, executes focused WSL Vitest, TypeScript and ESLint checks
(no Docker), checkpoints only if those pass, and starts a **new, separate** Codex
`review` session against the new SHA. It publishes findings as an advisory on
PR #307. Every interruption preserves the state/logs, and a dirty/mismatched
worktree, failed focused test, ambiguous policy decision, blocked review or
unconfirmed review requires manual investigation (no automatic reset).

**Limits**: at most 3 correction/re-review cycles per invocation and 6 total
across invocations, then human triage. This is intentionally **not** an
unbounded AI loop. Only a review with **zero in-scope findings** can report
`OWNER_SCOPE_CLEAN`; Issue #208 remains explicitly tracked and the parent
#111 test gate remains unchanged. The automation NEVER merges, deploys,
marks the global test gate PASS, or launches preexisting Docker services.

The targeted checks do not replace PostgreSQL role-matrix or disconnected
browser E2E for a modified final HEAD. After the review clears the Owner
scope, rerun the existing safe disposable WSL E2E runner **only if changes
require it**: it now verifies the clean feature branch and exact latest remote
SHA rather than a hard-coded old SHA. It removes all newly created containers
and does not create images, volumes or networks. Humans decide final release.
