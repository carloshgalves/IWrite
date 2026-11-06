#!/usr/bin/env bash
# The supported entrypoint for the beta compose file. Never reconciles unrelated resources.
set -euo pipefail
instance="${IWRITE_BETA_INSTANCE:-}"
if [[ ! "$instance" =~ ^[a-z0-9][a-z0-9_-]*$ ]]; then
  echo 'IWRITE_BETA_INSTANCE must be a dedicated lowercase beta identifier' >&2
  exit 1
fi
project="iwrite-beta-$instance"
command="${1:-}"
if [[ "$command" != config && "$command" != up ]]; then
  echo 'Usage: compose.sh config|up' >&2
  exit 1
fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
if [[ "$command" = up ]]; then
  # A matching Compose project label alone is not ownership: refuse any foreign resource.
  for kind in container network volume; do
    case "$kind" in
      container) ids=$(docker container ls -aq --filter "label=com.docker.compose.project=$project");;
      network) ids=$(docker network ls -q --filter "label=com.docker.compose.project=$project");;
      volume) ids=$(docker volume ls -q --filter "label=com.docker.compose.project=$project");;
    esac
    for id in $ids; do
      if [[ "$kind" = container ]]; then
        marker=$(docker container inspect --format '{{ index .Config.Labels "com.iwrite.beta.deployment" }}' "$id")
      else
        marker=$(docker "$kind" inspect --format '{{ index .Labels "com.iwrite.beta.deployment" }}' "$id")
      fi
      if [[ "$marker" != "$project" ]]; then echo 'Project contains resources not owned by this beta deployment' >&2; exit 1; fi
    done
  done
  # Enumerate successfully before deciding that an exact name does not exist.
  for kind in volume network; do
    names=$(docker "$kind" ls --format '{{.Name}}')
    while IFS= read -r name; do
      if [[ ( "$kind" = volume && "$name" = "${project}_beta_data" ) ||
            ( "$kind" = network && ( "$name" = "${project}_private" || "$name" = "${project}_edge" ) ) ]]; then
        marker=$(docker "$kind" inspect --format '{{ index .Labels "com.iwrite.beta.deployment" }}' "$name")
        if [[ "$marker" != "$project" ]]; then echo 'Beta resource name already belongs to another project' >&2; exit 1; fi
      fi
    done <<< "$names"
  done

fi
# Do not allow callers or COMPOSE_PROJECT_NAME to choose a different project.
if [[ "$command" = up ]]; then
  exec docker compose --project-name "$project" -f "$root/docker-compose.beta.yml" up -d
fi
exec docker compose --project-name "$project" -f "$root/docker-compose.beta.yml" config --quiet
