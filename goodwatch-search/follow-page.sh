#!/usr/bin/env bash
# Coolify updates vector1 last. Follow its single healthy page, never a Git ref or a webhook payload.
set -euo pipefail
cd "$(dirname "$0")"
exec 9>.follow.lock
flock -n 9 || exit 0
[[ ! -e .pause-rollout ]] || exit 0
image=ghcr.io/alp82/goodwatch-webapp
page() {
  docker ps --filter 'name=^/gk4owk8-' --format '{{.Image}} {{.Status}}'
}
current=$(page)
[[ $current != *$'\n'* && $current == "$image:"*" (healthy)" ]] || exit 0
commit=${current%% *}
commit=${commit##*:}
[[ $commit =~ ^[0-9a-f]{40}$ ]] || exit 1
matched=0
for role in a b; do
  status=$(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' "goodwatch-search-$role")
  [[ $status == *" healthy" ]] || { echo "Waiting for healthy search-$role"; exit 1; }
  if [[ $status == "$image:$commit healthy" ]]; then ((matched+=1)); fi
done
if ((matched==2)); then rm -f .failed-rollout; exit 0; fi
if [[ -f .failed-rollout && $(cat .failed-rollout) == "$commit" ]]; then
  echo "Rollout halted after failure at $commit. See journal and runbook."
  exit 1
fi
# Do not interrupt a rollback or an overlapping page replacement.
sleep 15
latest=$(page)
[[ $latest != *$'\n'* && $latest == "$image:$commit "*" (healthy)" && ! -e .pause-rollout ]] || exit 0
echo "$commit" > .failed-rollout
./deploy.sh "$commit"
rm -f .failed-rollout
