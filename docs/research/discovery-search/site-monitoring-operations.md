# Website availability and crawler monitoring

The host collector is `scripts/proxy/site_collector.py`. Each page host runs its
systemd oneshot every minute. It scrapes only the local serving container's private
metrics port; the primary also reads the shared proxy's JSON access log. It opens
no listening port. Root-owned configuration contains the instance identifier,
Cloudflare peer ranges and a Windmill token scoped to running
`f/monitoring/site_ingest`. Submission requires the fixed public HTTPS ingestion
endpoint. Never put configuration, credentials or raw logs in this repository.

The serialized ingestion script keeps seven bounded snapshots per instance and
24 hours of bounded crawler evidence in Windmill state resources. Only allowlisted
metric names, labels and aggregate counters are accepted. Host/path/identity checks
happen before raw records leave the host; addresses, cookies and user agents are
never submitted. A bot user agent alone is not trusted. Crawler evidence requires
the secret-attested search router and a trusted Cloudflare peer. The credential
itself is neither logged nor collected.

`f/monitoring/site_check` runs every minute. It performs two independent public
cookie-free HTML probes using an ordinary, non-exempt monitor identity, aggregates
eligible/shed deltas across both processes, and checks the primary proxy's five
minute document window. Proxy windows overlap and are never summed. Deliberate
Filter429s and the existing named non-search-crawler rate limit have separate
counts; 5xx and other clean canonical429s contribute to the
availability alarm. Missing samples, process resets without enough new history,
an empty/unparseable log stream, a truncated recent log tail, or failed ingestion
cannot produce a healthy observation. The report retains per-instance pressure,
cold admission, cache and process measurements with bounded labels.

The daily schedule invokes the same checker with `daily_crawler=true`. Its result
is **pass / fail / unknown**. An attested denial or repeated server error is a
failure immediately in the minute check too. Successful origin visits cannot
establish complete Cloudflare edge coverage: until independently complete edge
evidence is available, the daily result remains **unknown**, and raises follow-up
through Discord. No fake Google user agent or missing edge event becomes success.

Both schedules reuse the existing durable monitoring ledger, global delivery
lease, backoff and configured Discord webhook. The minute job retries on the next
minute if another checker owns the lease. The daily job fails on contention and
has six scheduled retries at three minute intervals. One failed synthetic probe
prevents recovery; two simultaneous failures or a repeated failure of the same
probe raise urgency. Stale telemetry has its own alert. Daily evidence and minute
availability use separate incident identities, so a healthy availability check
cannot resolve an unknown crawler incident.

Deployment order: sync the scripts with the schedules disabled, install the
collector and private configuration on both hosts, verify accepted samples and
fresh complete observations, then enable and read back both schedules. Confirm
an actual Discord delivery through the existing notification path. The GitHub
Windmill workflow owns only the two `site*.schedule.yaml` schedules; it does not
rewrite other monitoring schedules or deploy resources/secrets.

To roll back collection, disable the two host timers. To pause delivery, disable
the two Windmill schedules. Neither operation changes application hard limits,
the existing Cloudflare challenge, verified crawler rules, or public caching.
Collection is independent of `FILTER_PRESSURE_MODE=off`, which disables automatic
pressure changes while retaining the static work cap. This monitor does not claim
that HTTP admission bounds work continuing after a client disconnect; the isolated
application replay must measure that separately.
