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
