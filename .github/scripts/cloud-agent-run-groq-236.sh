#!/usr/bin/env bash
# Uses models available to the configured Groq account, without creating credentials.
# A separate trusted worktree-based loop checkpoints changed source files.
set -Eeuo pipefail

: "${RUNNER_TEMP:?RUNNER_TEMP is required}"
: "${GROQ_API_KEY:?GROQ_API_KEY is required}"
models_file="$RUNNER_TEMP/issue236-groq-models.txt"
prompt_file="$RUNNER_TEMP/issue236-agent-prompt.txt"

if [[ ! -s "$models_file" || ! -s "$prompt_file" ]]; then
  echo "::error::Missing provider model catalog or agent task prompt."
  exit 2
fi

failed=0
number=0
while IFS= read -r model; do
  [[ -n "$model" ]] || continue
  number=$((number + 1))
  echo "::group::OpenCode Groq attempt $number — $model"
  log="$RUNNER_TEMP/issue236-groq-attempt-$number.log"

  # Limit each attempt to give other models and the final checkpoint a chance.
  # Edits from earlier attempts remain in the working tree.
  set +e
  timeout --signal=TERM --kill-after=15s 11m \
    opencode run --agent build --model "groq/$model" \
    "$(cat "$prompt_file")" 2>&1 | tee "$log"
  code=${PIPESTATUS[0]}
  set -e

  if (( code == 0 )); then
    echo "OpenCode completed with $model."
    echo "::endgroup::"
    exit 0
  fi
  failed=$code
  if (( code == 124 || code == 137 )); then
    echo "::warning::Attempt timed out; preserving edited files and trying another available model."
  elif grep -Eiq '(^|[^0-9])429([^0-9]|$)|rate.?limit|quota|resource_exhausted|tokens per minute|token budget|too many requests' "$log"; then
    echo "::warning::Groq rate/quota limit detected. Trying next available model."
  elif grep -Eiq '(^|[^0-9])413([^0-9]|$)|request.?too.?large' "$log"; then
    echo "::error::Request is larger than the provider limit. Switching between models with the same token budget will not resolve this; reduce prompt/context size."
    echo "::endgroup::"
    exit "$code"
  else
    echo "::error::Non-rate-limit error with $model (exit $code); refusing unrelated retries."
    echo "::endgroup::"
    exit "$code"
  fi
  echo "::endgroup::"
done < "$models_file"

echo "::error::All configured and available Groq coding models were attempted without completing. Final checkpoint will preserve any source edits."
if (( failed == 0 )); then failed=1; fi
exit "$failed"
