# Full application replay — December 4, 2026

The accepted flood replay used the application behavior in `033938875`, including
the canonical page-cache capacity fix. Two real page instances ran behind Traefik
with CrateDB, Redis Cluster, native authentication, actual loaders and SSR.
The [reproducible harness](../../../goodwatch-benchmark/application-replay/README.md)
and [aggregate measurements](scraper-protection-application-replay-2026-12-04.json)
are public; catalog inputs, fake sessions, generated proof credentials and raw logs
remain private. This extends the earlier component-only replay.

## Isolation and workload

No production environment file or database was used by the running application.
The build used a minimal environment and empty Vite environment directory.
Containers ran on an internal local Docker network with no published ports,
mounting only the generated build and dependencies. Each application had two CPUs
and a 2 GiB memory limit. Seven unrelated startup jobs were disabled; request
hooks, loaders, SSR, browser/scraper gates, overload shedding, caches and auth ran.

A bounded public seed supplied 100 movies and 100 shows plus public metadata.
Member tables were schema-only: no production user records were copied. Two
native disposable accounts signed in through the real auth handler and wrote
different fixture scores through the application API. The actual snapshot encoder
built 240,200 rows with synthetic scale. This preserves application code paths,
not the production data distribution, startup-job load or storage latency.

Eight independently paced clients issued 26,000 requests over 130 seconds:
rotating filter combinations, copied browser/real-member/forged-session cookies,
HTML and Remix data, invalid parameters, abandoned requests and locally attested
search crawler fixtures. Healthy HTTP probes ran at two per second throughout.
Actual Chromium navigation ran separately before, during and after flood phases.
The corrected flood also paused its isolated backing Redis Cluster for 30 seconds.

## Measured outcomes

| Phase | Result |
| --- | --- |
| Corrected healthy HTTP baseline | 60/60 HTTP 200; no identity/privacy or readiness failures |
| Corrected flood, including browser requests | 26,434 proxy requests in 130.575 seconds = 12,146.59/minute |
| Hostile ingress alone | 23,399 requests, approximately 10,752/minute |
| Reserved crawler fixtures | 2,600/2,600 HTTP 200 on the reserved search router; homepage/title fixtures |
| Healthy HTTP probes during corrected flood | 260/260 HTTP 200, zero canonical/member HTTP, privacy or readiness failures |
| Automatic pressure | Both instances entered protected mode; fixed cold-work caps remained in place |
| Recovery validation before the page-cache fix | 1,561/1,561 HTTP successes over 781.946 seconds; both instances returned to normal, first observed approximately 718 seconds after flood end |
| Separate kill-switch replay | 26,300 proxy requests / 132.485 seconds = 11,910.75/minute; 2,600 crawler fixtures 200; zero canonical, privacy, auth or readiness failures; both pressure gauges stayed zero |

Before the flood all six Chromium navigations returned 200. During the corrected
flood, home, browse landing, clean Top, title and person stayed 200; the filtered
Top document returned a prompt 503 with the existing retry UI. Navigation timing
included a fixed one-second settling wait: healthy 1.16–1.65 seconds, corrected
flood 1.10–1.48 seconds. A separate recovered-state browser pass returned six 200s.
Healthy HTTP baseline p95 measurements from the earlier same-fixture run were
26.5 ms canonical, 24.9 ms filter and 15.1 ms member. Filter availability under
hostile pressure is deliberately reduced; healthy filter navigation passed with
the existing work limits.

Corrected-flood peak RSS was approximately 984/963 MiB. Neither instance OOMed or
lost readiness. Sampled cache entries peaked at 100/98 and payload bytes at
3.23/5.16 MB. Two-second CrateDB sampling peaked at one active job and had zero
monitor errors; no sampled SQL queue accumulated. Brief synchronous computations
can fall between samples: these measurements do not establish maximum
instantaneous concurrency or SQL cancellation. Separate admission/coalescing tests
verify fixed cold-flight/start/waiter caps and that an abandoned caller does not
release a slot while shared work continues.

## Failures found and corrected

The first full recovery run passed ordinary canonical probes but failed overall
crawler acceptance: three of 2,600 search fixtures received application 503s at
backing-cache outage onset. The page-cache busy counters increased by exactly
three, all reason `pass`. A non-storable response had put the title key into its
pass period; four occupied render slots then caused immediate refusal instead of
waiting for a slot. The failing record is retained in the aggregate artifact.

`033938875` lets clean canonical documents wait within the unchanged global waiter
budget and a single absolute three-second deadline shared with flight joining.
The per-key render cap stays four; each released caller gets its own request and
private/incomplete bodies are never shared. Abort/shutdown cleanup and deadline
exhaustion remain bounded. Title, person and `/all` regression cases pass. The
corrected exact-source flood then passed every crawler fixture. Backend deadlines
and performance budgets were not increased. Full pressure recovery was verified
before this page-cache-only fix; its 13-minute phase was not repeated afterward.

The full recovery run also exposed missing pressure-window advancement on warm
navigation. `6c07c76eb` fixes that in the existing lag sampler; both instances then
entered, held and recovered automatically. The kill switch preserves hard caps.

Backing auth-cache loss remains a real availability limitation. In the corrected
outage phase, 14 member probes returned a private response without a logged-in
user; authentication was available throughout baseline and the separate recovery
validation. An early probe incorrectly called this a privacy failure. A controlled
50-request repeat distinguished 12 unavailable-auth responses from zero shared
cache hits or other-user data. The probe now records authentication and cache
privacy separately; recovery authentication is required by the CLI.

## HTTP and cache contracts

The actual application checks passed clean home/movie/show/category/title/person
indexability, robots and sitemap 200s, filtered HTML `noindex,follow`, document 308
normalization and the equivalent Remix 204/redirect-header protocol. Deep,
contradictory, malformed and duplicate parameters returned 400 before cold work.
No title content, sitemap payload or cohort-specific policy was changed.

Both native fixture members retained their own scores on both instances. Sixteen
member Top requests produced sixteen private result-cache bypasses and zero
shared hits. Anonymous US/en, DE/en, US/de and DE/de identities produced eight
independent cold fills across the two instances, followed by at least eight hits;
root locale values matched the requested identities.

Verification passed 62 page-cache tests, 41 relevant gate/parser/cache/address
tests, 27 offline site-monitor tests and five harness tests. Harness format/lint
checks passed. The repository quality command still exits nonzero for the two
unchanged `EpisodeList.tsx` hook warnings; it reports zero new type errors and
170 existing type diagnostics. No baseline allowances increased.

## Live evidence and limits

This is a local synthetic-scale replay, not a production flood test. It excludes
production storage latency, unrelated startup jobs, full availability/language
distributions, external APIs, preview services and continuous SQL queue maxima.
Finite admission cannot promise unlimited flood resistance. Browser navigation is
separate evidence, not an assertion made by the HTTP-only command.

Live collectors and Discord schedules are enabled on both instances. Normal-load
anonymous canonical refusal was separately attributed to the lag shedder and fixed:
the same 40 cookie-free public titles improved from 7/40 shed responses to 40/40
200s. See [the normal-load investigation](anonymous-canonical-503-2026-12.md).
The later 07:02–07:03 rollout had a genuine burst of 50 query-free title/person
503s, mostly approximately three-second origin responses. That differs from the
initial intentional named-crawler429 false positive. Startup dependency deadlines
are a hypothesis, not a proven backend attribution; no timeout was increased.
By 07:20 the monitor had three healthy checks; the 07:21 five-minute proxy window
had zero unavailable documents among 1,639. The experiment log records this event.

A genuine verified Bingbot used the reserved live router after deployment. Fresh
verified Google use and complete edge coverage remain open observations; the
Free-plan daily result stays unknown when coverage is missing. See
[monitor operations](site-monitoring-operations.md) for stable alerts and initial
false-positive attribution. Keep the existing edge challenge and verified search
skip. No indexing-recovery conclusion follows from this replay.
