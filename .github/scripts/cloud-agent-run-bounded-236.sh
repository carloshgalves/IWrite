#!/usr/bin/env bash
# Each call is a new OpenCode session. No previous conversation or bulky tool output is replayed.
set -Eeuo pipefail
stage="${1:?stage required}"
: "${RUNNER_TEMP:?}"
gateway_key="$RUNNER_TEMP/iwrite-freeapi-236/unified.key"
if [[ ! -s "$gateway_key" ]]; then
  echo "::error::FreeLLMAPI unified key missing"
  exit 2
fi
export FREELLMAPI_API_KEY
FREELLMAPI_API_KEY="$(cat "$gateway_key")"
echo "::add-mask::$FREELLMAPI_API_KEY"

# OpenCode's standard OpenAI-compatible adapter talks only to FreeLLMAPI,
# which in turn routes among connected upstream providers.
export OPENCODE_CONFIG_CONTENT
OPENCODE_CONFIG_CONTENT='{
  "$schema": "https://opencode.ai/config.json",
  "model": "freellmapi/auto",
  "provider": {
    "freellmapi": {
      "npm": "@ai-sdk/openai-compatible",
      "name": "FreeLLMAPI (GitHub runner)",
      "options": {
        "baseURL": "http://127.0.0.1:3001/v1",
        "apiKey": "{env:FREELLMAPI_API_KEY}",
        "timeout": 90000
      },
      "models": {
        "auto": {
          "name": "FreeLLMAPI route (connected providers only)",
          "limit": {"context": 16000, "output": 1024}
        }
      }
    }
  },
  "permission": {
    "*": "deny",
    "read": {
      "*": "allow",
      "*.env": "deny",
      "*.env.*": "deny",
      "*.env.example": "allow"
    },
    "glob": "allow",
    "grep": "allow",
    "list": "allow",
    "edit": {
      "*": "deny",
      "web/src/**": "allow",
      "web/tests/**": "allow",
      "web/e2e/**": "allow"
    },
    "bash": "deny",
    "external_directory": "deny"
  }
}'

intro='IWrite issue #236. This is a SHORT, fresh coding session with a strict token budget. Read AGENTS.md selectively and ONLY relevant parts of CONTEXT.md or architecture docs (do not dump entire documents). Real files are under web/src/features/scenes/components/scene-editor.tsx and web/src/features/workspace/components/book-workspace.tsx; inspect exact nearby paths with glob/grep before reading short ranges. Source of truth is actual repository, not guessed paths. Do not modify .github, manifests, secrets or external directories; do not run shell, git, commits, or merges. Only change allowed frontend source or test files. Preserve tenant isolation, autosave/contentRevision, ordering and authorization. Explain brief changes and outstanding risks in fewer than 250 words. Never claim unrun tests passed.'

case "$stage" in
  core)
    prompt="$intro

Stage 1/3: Implement the smallest coherent previous/next Scene navigation slice using current canonical outline order across Sections and Chapters, disabling boundary controls. Avoid stale indices and unauthorized destinations. Prefer narrow edits. Do NOT attempt every criterion in this stage; mark gaps for the next stage."
    ;;
  safety)
    prompt="$intro

Stage 2/3: Review current changes in the working tree and strengthen pending autosave/error/conflict handling, mode/capability preservation, accessibility and keyboard focus. Do not discard unsaved content. Avoid unrelated refactors. This is a NEW conversation; inspect the actual current files rather than assuming earlier chat history."
    ;;
  tests)
    prompt="$intro

Stage 3/3: Add targeted regression tests for first/last Scene, crossing Chapters, reorder, pending autosave/conflict, inaccessible scenes, and accessible labels where existing test infrastructure permits. Fix obvious code issues. You cannot run shell; CI runs npm test/lint/build separately. Do not fake test evidence."
    ;;
  *)
    echo "::error::Unknown stage $stage"
    exit 2
    ;;
esac

echo "::group::FreeLLMAPI / OpenCode short session: $stage"
# 5-minute maximum per independent conversation; the router may failover
# between Google and Groq, but no model can bypass upstream quotas.
set +e
timeout --signal=TERM --kill-after=15s 5m opencode run \
  --agent build --model freellmapi/auto "$prompt" \
  >"$RUNNER_TEMP/issue236-stage-$stage.log" 2>&1
result=$?
set -e
# Print only a short tail, not a growing transcript or credential-bearing request.
tail -n 60 "$RUNNER_TEMP/issue236-stage-$stage.log"
echo "::endgroup::"
if (( result != 0 )); then
  echo "::warning::Stage $stage exited with $result; GitHub checkpoint runs even after this failure."
fi
exit "$result"
