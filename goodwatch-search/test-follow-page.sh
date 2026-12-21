#!/usr/bin/env bash
set -euo pipefail
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp "$(dirname "$0")/follow-page.sh" "$tmp/"
cd "$tmp"
export PATH="$tmp:$PATH" SHA=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
cat >docker <<'STUB'
#!/usr/bin/env bash
if [[ $1 == ps ]]; then
 echo "ghcr.io/alp82/goodwatch-webapp:$SHA Up 1 minute (healthy)"
 if [[ -n ${DOUBLE:-} ]]; then echo "other"; fi
else
 echo "ghcr.io/alp82/goodwatch-webapp:${OLD:-$SHA} ${STATUS:-healthy}"
fi
STUB
printf '#!/bin/sh\necho "$1" >> calls\nexit "${FAIL:-0}"\n' >deploy.sh
printf '#!/bin/sh\nexit 0\n' >sleep
chmod +x docker deploy.sh sleep
./follow-page.sh
export OLD=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
DOUBLE=yes ./follow-page.sh
STATUS=starting ./follow-page.sh && exit 1
touch .pause-rollout
./follow-page.sh
rm .pause-rollout
[[ ! -e calls ]]
FAIL=1 ./follow-page.sh && exit 1
./follow-page.sh && exit 1
[[ $(cat calls) == "$SHA" ]]
rm .failed-rollout
./follow-page.sh
[[ $(wc -l <calls) == 2 && ! -e .failed-rollout ]]
