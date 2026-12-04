# Scraper protection rollout

The temporary challenge and verified search crawler exception remain unchanged. The owner separately authorized two narrow request-header transforms for [verified-search proxy admission](verified-search-admission.md) on December 4.

## Monitoring contract

`f/monitoring/site_health` reuses the existing durable Discord incident delivery path and its configured destination. Run it from a private telemetry collector once per minute and immediately on independently verified crawler denials. Supply separate edge/origin five-minute document totals and a two-minute eligible/shed window. Canonical probes must be cookie-free and run independently of the application every minute; two consecutive failures are urgent.

The daily crawler evidence contains a UTC observation time, independently verified success coverage for `google:home`, `google:title`, `bing:home`, `bing:title`, `robots`, `sitemap`, verified denial count, and explicit edge completeness. Never derive verified identity from a user-agent. An incomplete edge view or absent visit is **unknown**, never success. Raw addresses, request headers and logs stay in private storage. A sampled edge event stream cannot establish completeness.

Operational wiring is still required: private proxy/edge collectors, independent probes and the minute/daily schedules are not installed by a source push. Until that is done there is no live site alarm or daily crawler verdict. This is a collector contract and tested evaluator, not a claim of monitoring coverage. The existing Discord destination fits; no new destination is necessary.

## Origin controls

The four browse/person loader entry points use a common normalized query boundary and cold-work admission. Clean documents and `_data`-only navigation bypass this pool. No cookie or UA buys admission priority. For the two current page instances the fixed partition is four computations and four starts/second each (eight fleet-wide); do not add page replicas without dividing this budget. This is a fixed fleet partition, not a distributed lock. Canonical title/person/category work retains its existing independent capacity.

New data caching is deliberately restricted to public Top loader objects: 60 seconds fresh, at most five minutes stale, 128 entries, 16 MB serialized payload plus bounded object overhead, four flights, 64 detachable waiters per flight and a two-second wait deadline. Aborted callers detach immediately; ongoing shared compute retains its cap until completion. Country, language, crawler presentation and semantic URL partition keys. Auth-cookie requests never share entries or flights. Person and other browse filters use the cap without sharing their whole loader result: Person returns consumable Responses and other browse views have additional completeness rules. Existing reusable profile and browse base caches remain in place. Errors and Responses are never stored. Cache rollback: `FILTER_RESULT_CACHE=off` keeps admission active.

Local pressure enters after two consecutive one-minute cold-demand windows with >2% rejects and >=100 requests, or lag >=200ms with rejected work. It holds ten minutes, requires ten healthy observed windows, then ramps one slot per minute. Rejected demand prevents recovery; missing lag telemetry cannot establish health. `FILTER_PRESSURE_MODE=off` disables automatic tightening while retaining hard caps. Metrics on each existing private metrics listener: sum `goodwatch_filter_active` and admission counters across the two page targets; max `goodwatch_filter_pressure`. Never expose the metrics listener publicly.

These are conservative initial limits, not calibrated healthy-navigation maxima. There is no shared fleet controller or distributed cache lock. The component replay uses fixture computations, not a booted Remix app or database. It cannot certify application readiness, root-loader/auth lookup cost, DB cancellation, browser UX, or actual crawler access. Keep the Cloudflare challenge and do not call flood acceptance complete until a full isolated application replay with representative data passes. Independent probes/collectors and genuine post-deploy Google/Bing evidence are still required.

## Isolated component replay — 2026-12-04

`node goodwatch-webapp/scripts/scraper-protection/replay.ts 125` uses two independent guards/caches/HTTP listeners in one Node process with 20 ms fixture work. It does not import the app entry, dotenv, databases, DNS verification or Cloudflare. Results: 25,140 requests in 125.08 seconds (12,059/minute), 8,954 successes and 16,186 deliberate filter-busy responses; 2,514 canonical fixtures, zero canonical failures, maximum canonical 21.1 ms and warm-filter 21.1 ms. Each logical instance peaked at three concurrent computations, retained 128 entries (1,920 fixture payload bytes), and entered protected mode at one slot. Combined client/server RSS grew 143 MB; this is not a production memory bound or separate-process benchmark. The fixture has rotating query combinations and copied cookie/UA headers, including loaders; it does not authenticate real crawlers.

Focused parser, cache, admission, identity, guard, profile and shedder tests pass. Full quality check has zero new type diagnostics (170 existing) and the two pre-existing `EpisodeList.tsx` hook warnings outside this change, alongside 1,519 baseline lint diagnostics. No baseline or performance budget changes.


## Crawl-policy source rollout — December 4

The prepared robots patterns cover browse roots and subpaths only at exact route boundaries. The matching tests and early HTTP noindex-follow tests pass, including clean canonical/data-only routes and crawler files. The owner explicitly authorized pushing the reviewed crawl patch `84a453e4b` on December 4. Both serving instances started the crawl-policy version at 04:14:57 and 04:16:23 UTC. At 04:18:17, public robots returned the new exclusions; origin checks returned filtered Top 200/noindex-follow and canonical title/sitemap 200 without noindex. Full isolated application acceptance remains outstanding. Check whether indexed filter variants need a bounded allow/noindex migration before disallowing them, and append the actual deployment timestamp and commit to the experiment log when released. The current challenge remains in place. No per-cohort title behavior, page text or sitemap content is changed.


The follow-up [canonical crawler 429 investigation](canonical-crawler-429-2026-12.md) confirms the December origin rejections came from the anonymous proxy in-flight gate. A separately attested and bounded [verified-search pool](verified-search-admission.md) is deployed; a genuine DNS-verified Bingbot homepage success was observed at 04:19:29 UTC, while fresh Googlebot use remains an observation requirement. The reported roughly 5% canonical anonymous failures keep end-to-end availability acceptance open.
