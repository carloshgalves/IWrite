#!/usr/bin/env bash
# Trusted checkpoint helper. Copied to RUNNER_TEMP before an agent is started.
set -euo pipefail

MODE="${1:?usage: cloud-agent-checkpoint-236.sh init|sync}"
WORKSPACE="${GITHUB_WORKSPACE:?GITHUB_WORKSPACE missing}"
SNAPSHOT="${RUNNER_TEMP:?RUNNER_TEMP missing}/iwrite-issue236-checkpoint"
BRANCH="agent/issue-236-groq-checkpoints"
REPO="${GITHUB_REPOSITORY:?GITHUB_REPOSITORY missing}"

case "$MODE" in
  init)
    # HEAD is either default branch (first run) or the existing checkpoint branch.
    git -C "$WORKSPACE" worktree add --detach "$SNAPSHOT" HEAD
    git -C "$SNAPSHOT" config user.name "github-actions[bot]"
    git -C "$SNAPSHOT" config user.email "41898282+github-actions[bot]@users.noreply.github.com"
    git -C "$SNAPSHOT" rev-parse HEAD > "$RUNNER_TEMP/iwrite-issue236-checkpoint-base.sha"
    echo "Checkpoint snapshot prepared."
    ;;
  sync)
    if [[ ! -d "$SNAPSHOT" ]]; then
      echo "Checkpoint worktree is missing" >&2
      exit 1
    fi
    # Serialize periodic and final snapshots, never touching the agent's git index.
    exec 9>"$RUNNER_TEMP/iwrite-issue236-checkpoint.lock"
    flock -x 9

    # Deliberately conservative allowlist: no .github/, secrets, config files,
    # package manifests, build products, or arbitrary documentation.
    paths=(web/src web/tests web/e2e src/main src/test)
    present=()
    for path in "${paths[@]}"; do
      if [[ -d "$WORKSPACE/$path" ]]; then
        mkdir -p "$SNAPSHOT/$path"
        rsync -a --checksum --delete \
          --exclude '.env' --exclude '.env.*' \
          --exclude 'node_modules' --exclude 'target' --exclude 'dist' \
          --exclude 'coverage' --exclude '*.key' --exclude '*.pem' \
          "$WORKSPACE/$path/" "$SNAPSHOT/$path/"
        present+=("$path")
      fi
    done
    if (( ${#present[@]} == 0 )); then
      echo "No allowed source directories to checkpoint."
      exit 0
    fi
    git -C "$SNAPSHOT" add -A -- "${present[@]}"
    if git -C "$SNAPSHOT" diff --cached --quiet; then
      if [[ "$(git -C "$SNAPSHOT" rev-parse HEAD)" == "$(cat "$RUNNER_TEMP/iwrite-issue236-checkpoint-base.sha")" ]]; then
        echo "No source changes for checkpoint."
        exit 0
      fi
      # A prior push/PR creation might have failed: retry it even without new diffs.
      echo "Retrying publication of existing checkpoint commit."
    else
      # Work-in-progress must be preserved even with trailing whitespace defects.
      git -C "$SNAPSHOT" diff --cached --check || echo "::warning::Checkpoint has whitespace findings (saved anyway)."
      git -C "$SNAPSHOT" commit -m "wip(agent): issue #236 checkpoint from run $GITHUB_RUN_ID"
    fi

    # GitHub credential is only supplied to this helper's process.
    git -C "$SNAPSHOT" -c credential.helper='!gh auth git-credential' \
      push origin "HEAD:refs/heads/$BRANCH"

    # First source change creates a Draft PR; later changes update that PR.
    pr_number="$(gh pr list --repo "$REPO" --state open --head "$BRANCH" --json number --jq '.[0].number // empty')"
    if [[ -z "$pr_number" ]]; then
      gh pr create --repo "$REPO" --base master --head "$BRANCH" --draft \
        --title "WIP: Issue #236 — scene navigation (cloud checkpoints)" \
        --body "Automated checkpoints from the cloud coding agent for #236. This PR is **Draft**, may contain incomplete work, and must not be merged before independent code review and tests. Only allowlisted source paths are checkpointed. See GitHub Actions logs for errors and tests."
    else
      echo "Draft PR #$pr_number updated with checkpoint."
    fi
    ;;
  *) echo "Unknown mode: $MODE" >&2; exit 2 ;;
esac
