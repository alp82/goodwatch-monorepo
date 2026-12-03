#!/bin/bash
set -eu
variant=$1
port=$2
mkdir -p /tmp/gw-inp/lh-$variant
for run in 1 2 3; do
 docker run --rm --network host --shm-size=1g -v /tmp/gw-inp/lh-$variant:/out --entrypoint lighthouse gw-bench-lighthouse:13.5.0-6dd25f05 https://127.0.0.1:$port/ --chrome-flags='--headless --no-sandbox --ignore-certificate-errors --disable-dev-shm-usage' --only-categories=performance --output=json --output-path=/out/$run.json --quiet --blocked-url-patterns='*a.goodwatch.app*' --blocked-url-patterns='*posthog.com*' --blocked-url-patterns='*sentry.io*' --blocked-url-patterns='*supabase.co*' --blocked-url-patterns='*fixture.invalid*' --blocked-url-patterns='*faststats*' --blocked-url-patterns='*google-analytics.com*' --blocked-url-patterns='*googletagmanager.com*'
done
