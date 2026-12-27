#!/usr/bin/env bash
# Rolls this host's search role to the release that production serves. A systemd timer runs it every 30 seconds.
#
# - On gw-vector1 (SEARCH_FOLLOW=page) the release is the commit of the one healthy page container. Coolify updates that
#   page last. Never a Git ref, and never a webhook payload.
# - On gw-worker5 (SEARCH_FOLLOW=peer) it's the commit that the role at SEARCH_PEER_URL serves: search-a goes first, and
#   search-b takes the same commit once search-a is ready on it. A rollback of search-a moves search-b too.
#
# The two hosts never restart their roles at the same time: this script moves search-a only while search-b is ready on
# search-a's current commit, and search-b only while search-a is ready on another one.
set -euo pipefail
cd "$(dirname "$0")"
exec 9>.follow.lock
flock -n 9 || exit 0
[[ ! -e .pause-rollout ]] || exit 0
image=ghcr.io/alp82/goodwatch-webapp
setting() {
  local value
  value=$(sed -n "s/^$1=//p" .env | tail -n 1)
  value=${value#[\'\"]}; value=${value%[\'\"]}
  printf '%s' "$value"
}
page() {
  docker ps --filter 'name=^/gk4owk8-' --format '{{.Image}} {{.Status}}'
}
# The commit that the peer serves. Empty unless every one of four requests is answered 200 with the same commit.
peer_commit() {
  local headers commit seen='' try
  for try in 1 2 3 4; do
    headers=$(curl -fsS -m 5 -o /dev/null -D - "$peer" 2>/dev/null) || return 0
    commit=$(tr -d '\r' <<< "$headers" | sed -n 's/^x-goodwatch-release: \([0-9a-f]\{40\}\)\..*/\1/Ip')
    [[ -n $commit && ( -z $seen || $seen == "$commit" ) ]] || return 0
    seen=$commit
  done
  echo "$seen"
}
# The commit to run. Empty while there is no single healthy answer, such as during a page replacement.
target() {
  if [[ $follow == peer ]]; then peer_commit; return; fi
  local current
  current=$(page)
  [[ $current != *$'\n'* && $current == "$image:"*" (healthy)" ]] || return 0
  current=${current%% *}
  echo "${current##*:}"
}

IFS=', ' read -ra roles <<< "$(setting COMPOSE_PROFILES)"
((${#roles[@]})) || { echo "COMPOSE_PROFILES in .env names no role for this host"; exit 1; }
peer=$(setting SEARCH_PEER_URL)
follow=$(setting SEARCH_FOLLOW)
[[ $follow == page || $follow == peer ]] || { echo "SEARCH_FOLLOW in .env is page or peer, not \"$follow\""; exit 1; }
[[ $follow != peer || -n $peer ]] || { echo "SEARCH_FOLLOW=peer needs SEARCH_PEER_URL in .env"; exit 1; }

commit=$(target)
[[ -n $commit ]] || exit 0
[[ $commit =~ ^[0-9a-f]{40}$ ]] || exit 1
matched=0
for role in "${roles[@]}"; do
  status=$(docker inspect -f '{{.Config.Image}} {{.State.Health.Status}}' "goodwatch-search-$role")
  [[ $status == *" healthy" ]] || { echo "Waiting for healthy search-$role"; exit 1; }
  running=${status% healthy}
  running=${running##*:}
  if [[ $running == "$commit" ]]; then ((matched+=1)); fi
done
if ((matched==${#roles[@]})); then rm -f .failed-rollout; exit 0; fi
if [[ -f .failed-rollout && $(cat .failed-rollout) == "$commit" ]]; then
  echo "Rollout halted after failure at $commit. See journal and runbook."
  exit 1
fi
# In "peer" mode the target itself says that the other role is ready, and that it has nothing left to do.
peer_settled() { [[ $follow == peer || -z $peer || $(peer_commit) == "$running" ]]; }
peer_settled || { echo "Waiting for the role on the other host to be ready on ${running:0:8}"; exit 1; }
# A registry error isn't a failed rollout: the next run tries again.
docker pull -q "$image:$commit" > /dev/null || { echo "The image of $commit can't be pulled"; exit 1; }
# Do not interrupt a rollback or an overlapping page replacement.
sleep 15
[[ $(target) == "$commit" && ! -e .pause-rollout ]] && peer_settled || exit 0
echo "$commit" > .failed-rollout
./deploy.sh "$commit"
rm -f .failed-rollout
