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
minute document window. Proxy windows overlap and are never summed. Eligible/shed deltas measure load. A high shed rate alone cannot page for document availability.
The collector excludes the named non-search-crawler router from both sides of
the document error rate. It keeps first-visit anonymous traffic, members and
the verified search lane in scope. Filter query 429s and loader calls retain their
existing handling. Refusal counters remain available across all lanes. The checker computes separate failure rates for member documents and
browser-reported user-activated navigations. Each rate requires at least 100
documents over five minutes. Above two percent the checker reports visitor
unavailability. Above ten percent it reports an urgent incident. Automation can
imitate user activation. Broad document failures and shedding trigger extra public
probes on a fixed person page and Discovery. A failed public probe independently
raises urgent severity, subject to the existing consecutive-check policy.
A broad spike with insufficient navigation evidence stays unknown when there is
no independent failure. A sufficiently sampled navigation rate within budget,
passing probes and complete availability telemetry can count toward recovery.
Older host collectors support
the probe checks during rollout. Member and navigation counts require the updated
primary collector and both updated metrics collectors respectively. Missing samples, process resets without enough new history,
an empty/unparseable log stream, a truncated recent log tail, or failed ingestion
cannot produce a healthy observation. The report retains per-instance pressure,
cold admission, cache and process measurements with bounded labels.

The daily schedule invokes the same checker with `daily_crawler=true`. Its result
is **pass / fail / unknown**. An attested denial or repeated server error is a
failure immediately in the minute check too. Successful origin visits cannot
establish complete Cloudflare edge coverage: until independently complete edge
evidence is available, the daily result remains **unknown**. Missing origin evidence
raises follow-up only after two distinct UTC days; expected edge-only incompleteness
with attested Google and Bing successes stays diagnostic. No fake Google user agent
or missing edge event becomes success.

Both schedules reuse the existing durable monitoring ledger, global delivery
lease, backoff and configured Discord webhook. The minute job retries on the next
minute if another checker owns the lease. The daily job fails on contention and
has six scheduled retries at three minute intervals. A failed synthetic probe
prevents recovery and contributes to the same-cause two-check incident threshold.
Recovery requires three complete healthy checks. Stale telemetry has its own alert.
Daily evidence and minute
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

## Alert stability and the initial setup notices

On December 4 the first monitor runs overlapped rolling application starts. Fresh
processes need a new two-minute counter baseline: that is unknown availability,
not a stale-collector incident. Separately, proxy hosts use Python3.8, so all
RFC3339Nano fractional timestamp lengths are normalized to microseconds before
parsing. Unsupported scoped records make coverage incomplete.

The 05:22:40 UTC run used the primary snapshot observed at05:22:09.472278 UTC.
All 33 unavailable records in its 05:17:09–05:22:09 window were intentional 429s
from PerplexityBot on `gw-webapp-crawler-https`, with zero origin duration and no Google/Bing
identity. Its snapshot predates the separate `crawler_limited` count. The simultaneous
33 `origin_refused` count was a separate breakdown, not another 33 failures in
the availability numerator. The current collector separates named-crawler limits
and filter429s from canonical visitor failures; it retains all counts for diagnosis.

Availability and stale-telemetry alerts now require two consecutive observations
of the same cause. Recovery requires three consecutive complete healthy checks;
unknowns, changed causes and gaps reset the appropriate streak. A verified search
crawler denial still alerts immediately. Existing durable incident delivery sends
transitions rather than a message on every run. Missing verified origin evidence
must hold on two distinct UTC days before raising follow-up; same-day retries
and manual checks do not advance that streak. If recent independently
attested Google and Bing 200s exist, an expected Free-plan edge-coverage gap stays
unknown and diagnostic, without an Action needed notice or a claimed pass.

The original address-restoration `unknown` outcome means no single usable
`X-Real-IP` header was present; it does not mean an unverified visitor was trusted.
The hook runs before health handling and also observes the private metrics server,
so internal health and metrics probes are included in that total. The new bounded
`goodwatch_edge_client_address_unknown_total{kind}` counter distinguishes health,
metrics, static files, documents, loader data and other requests. `direct` remains
the separate outcome for a usable proxy address outside Cloudflare's ranges.
Only aggregate request kinds leave the host; no source addresses or raw targets
are introduced into telemetry.

At 06:00 UTC on December 4, the deployed counter fully accounted for unknowns:
page-a had 233 unknown = 205 health + 28 metrics requests; page-b had 76 unknown = 53
health + 23 metrics requests. Neither sample had unknown documents, loaders,
static files or other requests. The older aggregate 407 unknown requests was not
partitioned, so it cannot be retroactively classified request by request from
that counter alone. The new live evidence identifies internal probing rather
than an address-restoration failure on ordinary documents. Direct requests with
a usable non-Cloudflare proxy address remain a separate outcome.

Each completed check persists its bounded stability state before trying the shared
Discord delivery lease. The site-check script is serialized, and daily/minute
states use separate fixed resources. Other monitors can delay delivery but cannot
erase consecutive website observations or manufacture recovery. Incident ledger
writes and Discord delivery still require the existing global lease. A live review
found several minute checks contending on that lease; a regression test covers two
completed bad checks while delivery remains busy.
A compact pending observation also retains a qualified incident across a busy
lease and subsequent healthy samples. It is acknowledged only after the durable
incident ledger confirms its causes were announced; delivery failures keep it
pending. Current healthy observations continue counting toward the three-check
recovery and are applied after that handoff. This avoids silently losing a short
but sustained outage while another monitor is delivering.

The canonical title probe targets the historical incident title outside the ten
Experiment A cohort URLs; a regression checks the authoritative CSV manifest.
The original probe used Godfather (pair5, test arm). Its possible read-cache warming
confound and the actual replacement deployment are recorded in the experiment log.
No title content or cohort-specific request policy is changed by the probe.

The replacement deployed as `46ccd2bac`: Windmill created the source at07:37:27 UTC
December4, and the scheduled job with that source hash passed both probes by
07:39:40. Both page instances ran the same version by07:38:56. This is a verified
cutover, not a proposed probe target.

## December 7 availability alerts

Both cookie-free public probes passed in all five alerting runs. The two-minute
shed counters and five-minute document totals cover different requests and
intervals. The original document classifier omitted Discovery. The proxy splits
below use each primary collector's observation time, before Discord delivery.

| Alert (CET) | Windmill trigger | Origin and application evidence |
| --- | --- | --- |
| 05:43 | Shed 14 of 564 eligible requests. Zero of 1,603 monitored documents unavailable. | 23 anonymous Discovery 503s, all on queries. A title snapshot reload and event-loop stalls coincided with shedding. |
| 08:03 | 81 of 2,152 documents unavailable. Shed 1 of 894. | Anonymous lane returned 76 document 503s and one 500. The named crawler lane returned four 503s. Cold person reads waited for capacity and title reads hit their deadline during shared CrateDB latency. |
| 12:03 | 80 of 2,608 documents unavailable. Shed 7 of 1,201. | Anonymous lane returned 71 document 503s and three 500s. The named crawler lane returned five 503s and one 500. Both serving instances logged title timeouts and person queue waits. |
| 13:38 | Shed 23 of 897. One of 2,183 documents unavailable. | 35 anonymous Discovery 503s, one show 503 with a logged Crate failure, and one API 502. Snapshot reloads and country-index builds coincided with event-loop stalls. |
| 15:29 | Shed 74 of 1,178. Three of 2,033 documents unavailable. | 71 anonymous Discovery 503s and three movie 503s. One edge client accounted for 50 Discovery errors and also requested scanner paths. Both instances logged lag, and the movie 503s finished in roughly one millisecond inside the application. |

No deployment overlapped these windows. Both filter-pressure gauges read zero
at every alert snapshot. The member router returned no 5xx up to the monitor's
recorded recovery in any episode. Some member connections closed before a
response completed. There were no verified-search router requests in those
intervals. Sampled failing edge client addresses matched neither the published
Googlebot nor Bingbot ranges. Browser-shaped clients on the Baidu network also
fetched page APIs. Neither network ownership nor a browser user agent establishes
a human visit or a verified search crawler. Other anonymous visitor impact is
undetermined.

At 07:02 and 11:02 UTC CrateDB nodes logged garbage-collection overhead as
title SQL attempts timed out. The hourly provider detector was building a
registry of about 1.53 million titles. Its SQL materialized catalog-wide offer
IDs and returned a full media type in one response. Bounded ID ranges now
limit both sides of that read. An isolated CrateDB comparison returned the same
36,000 registered titles from 60,000 parents and 240,000 offer rows. The
largest result was 4,096 rows. The timing implicates the registry read as a
contributor. The first subsequent scheduled runs are needed to measure the
production effect.

## December 8 availability bursts

At 02:05 UTC Cloudflare observed 8,725 requests in one minute. Rotating
Windows Chrome identifiers over HTTP/1.1 accounted for 6,065 responses with
status 429 and 675 with status 503. Requests came from multiple hosting and
residential networks and traversed title, person and browse routes, including
nonexistent title subpaths. The same profile was already present at 00:38 and
01:17 UTC. The anonymous proxy refused requests before forwarding them, and
the application also shed requests. No page deployment overlapped these bursts.

At 04:27 UTC the anonymous router returned 429 on both the public homepage
and title probe before either reached the application. At 06:36 UTC 757 of
1,955 broad documents were unavailable, compared with 20 of 765 user-activated
navigations (2.6%). All four probes passed at 06:36. The member lane recorded
no unavailable document. Five verified Bing origin requests succeeded in the
pre-mitigation capture. No verified Googlebot visit was observed in that period.

The revised evaluator uses the member and activated-navigation failure rates
for severity. Replaying the 02:06–06:41 UTC observations retained sustained
visitor availability alerts in the 04:17, 04:28, 05:01, 06:21 and 06:36 bursts.
The edge challenge changes are recorded in the
[five-page indexing experiment](experiment-a-5-page-test.md).
