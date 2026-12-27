#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$(dirname "$0")/follow-page.sh" "$tmp/"
cd "$tmp"
export PATH="$tmp:$PATH" SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
cat >docker <<'STUB'
#!/usr/bin/env bash
if [[ $1 == pull ]]; then
 exit "${PULL:-0}"
elif [[ $1 == ps ]]; then
 echo "ghcr.io/alp82/goodwatch-webapp:$SHA Up 1 minute (healthy)"
 if [[ -n ${DOUBLE:-} ]]; then echo "other"; fi
else
 echo "$*" >>inspected
 echo "ghcr.io/alp82/goodwatch-webapp:${OLD:-$SHA} ${STATUS:-healthy}"
fi
STUB
# The role on the other host: PEER is the commit that it serves. Empty: it doesn't answer. With PEER2, every second
# answer names that commit.
cat >curl <<'STUB'
#!/usr/bin/env bash
[[ -n ${PEER:-} ]] || exit 22
echo x >>asked
commit=$PEER
if [[ -n ${PEER2:-} ]] && (($(wc -l <asked) % 2 == 0)); then commit=$PEER2; fi
printf 'HTTP/1.1 200 OK\r\nX-GoodWatch-Release: %s.search.1234\r\n\r\n' "$commit"
STUB
printf '#!/bin/sh\necho "$1" >> calls\nexit "${FAIL:-0}"\n' >deploy.sh
printf '#!/bin/sh\nexit 0\n' >sleep
chmod +x docker curl deploy.sh sleep

# Both roles on one host, no other host.
printf 'COMPOSE_PROFILES=a,b\nSEARCH_FOLLOW=page\n' >.env
./follow-page.sh
export OLD=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
DOUBLE=yes ./follow-page.sh
STATUS=starting ./follow-page.sh && exit 1
touch .pause-rollout
./follow-page.sh
rm .pause-rollout
# A failed pull is tried again: it doesn't halt the rollout.
PULL=1 ./follow-page.sh && exit 1
[[ ! -e calls && ! -e .failed-rollout ]]
FAIL=1 ./follow-page.sh && exit 1
./follow-page.sh && exit 1
[[ $(cat calls) == "$SHA" ]]
rm .failed-rollout
./follow-page.sh
[[ $(wc -l <calls) == 2 && ! -e .failed-rollout ]]

# gw-vector1: search-a follows the page, and waits until search-b is ready on search-a's commit.
rm calls inspected
printf 'COMPOSE_PROFILES=a\nSEARCH_FOLLOW=page\nSEARCH_PEER_URL=http://peer.example/health/ready\n' >.env
PEER='' ./follow-page.sh && exit 1
PEER=$SHA ./follow-page.sh && exit 1
PEER=$OLD PEER2=$SHA ./follow-page.sh && exit 1
[[ ! -e calls ]]
PEER=$OLD ./follow-page.sh
[[ $(cat calls) == "$SHA" ]]
if grep -q search-b inspected; then exit 1; fi

# gw-worker5: search-b follows search-a, whatever this host's containers say about a page.
rm calls inspected
printf 'COMPOSE_PROFILES=b\nSEARCH_FOLLOW="peer"\nSEARCH_PEER_URL=http://peer.example/health/ready\n' >.env
PEER='' ./follow-page.sh
PEER=$OLD ./follow-page.sh
PEER=$OLD PEER2=$SHA ./follow-page.sh
[[ ! -e calls ]]
PEER=$SHA ./follow-page.sh
[[ $(cat calls) == "$SHA" ]]
if grep -q search-a inspected; then exit 1; fi

# An unknown mode: nothing happens, and the unit fails.
rm calls
printf 'COMPOSE_PROFILES=b\nSEARCH_FOLLOW=pear\n' >.env
./follow-page.sh && exit 1
[[ ! -e calls ]]

# No role named: nothing happens, and the unit fails.
echo 'SEARCH_FOLLOW=page' >.env
./follow-page.sh && exit 1
[[ ! -e calls ]]
echo 'All tests passed'
