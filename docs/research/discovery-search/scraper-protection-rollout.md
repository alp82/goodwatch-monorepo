# Scraper protection rollout

The temporary challenge and verified search crawler exception remain unchanged. The owner separately authorized two narrow request-header transforms for [verified-search proxy admission](verified-search-admission.md) on December 4.

## Monitoring contract

`f/monitoring/site_health` reuses the existing durable Discord incident delivery path and its configured destination. Run it from a private telemetry collector once per minute and immediately on independently verified crawler denials. Supply separate edge/origin five-minute document totals and a two-minute eligible/shed window. Canonical probes must be cookie-free and run independently of the application every minute; two consecutive failures are urgent.

The daily crawler evidence contains a UTC observation time, independently verified success coverage for `google:home`, `google:title`, `bing:home`, `bing:title`, `robots`, `sitemap`, verified denial count, and explicit edge completeness. Never derive verified identity from a user-agent. An incomplete edge view or absent visit is **unknown**, never success. Raw addresses, request headers and logs stay in private storage. A sampled edge event stream cannot establish completeness.

Both private host collectors and the minute/daily Windmill schedules are installed and enabled. Actual Discord delivery was confirmed during setup. See [operations and alert stability](site-monitoring-operations.md): incidents require sustained failures and recover after three healthy checks; attested denials remain immediate. Full edge coverage is unavailable, so crawler unknown remains an explicit diagnostic. The existing Discord destination is reused; no owner destination is needed.

## Origin controls

The four browse/person loader entry points use a common normalized query boundary and cold-work admission. Clean documents and `_data`-only navigation bypass this pool. No cookie or UA buys admission priority. For the two current page instances the fixed partition is four computations and four starts/second each (eight fleet-wide); do not add page replicas without dividing this budget. This is a fixed fleet partition, not a distributed lock. Canonical title/person/category work retains its existing independent capacity.

New data caching is deliberately restricted to public Top loader objects: 60 seconds fresh, at most five minutes stale, 128 entries, 16 MB serialized payload plus bounded object overhead, four flights, 64 detachable waiters per flight and a two-second wait deadline. Aborted callers detach immediately; ongoing shared compute retains its cap until completion. Country, language, crawler presentation and semantic URL partition keys. Auth-cookie requests never share entries or flights. Person and other browse filters use the cap without sharing their whole loader result: Person returns consumable Responses and other browse views have additional completeness rules. Existing reusable profile and browse base caches remain in place. Errors and Responses are never stored. Cache rollback: `FILTER_RESULT_CACHE=off` keeps admission active.

Local pressure enters after two consecutive one-minute cold-demand windows with >2% rejects and >=100 requests, or lag >=200ms with rejected work. It holds ten minutes, requires ten healthy observed windows, then ramps one slot per minute. Rejected demand prevents recovery; missing lag telemetry cannot establish health. `FILTER_PRESSURE_MODE=off` disables automatic tightening while retaining hard caps. Metrics on each existing private metrics listener: sum `goodwatch_filter_active` and admission counters across the two page targets; max `goodwatch_filter_pressure`. Never expose the metrics listener publicly.

There is no shared fleet controller or distributed cache lock. Healthy navigation and real application behavior were subsequently measured in the [full isolated replay](scraper-protection-application-replay.md), including two native members, locale partitioning, HTML/data floods, browser navigation, backing-cache loss, pressure recovery and the kill switch. Healthy filter navigation passed with the existing limits. These synthetic-scale results do not model production storage latency or prove SQL cancellation. Keep the Cloudflare challenge; complete real crawler coverage remains an observation requirement.

## Isolated component replay — 2026-12-04

`node goodwatch-webapp/scripts/scraper-protection/replay.ts 125` uses two independent guards/caches/HTTP listeners in one Node process with 20 ms fixture work. It does not import the app entry, dotenv, databases, DNS verification or Cloudflare. Results: 25,140 requests in 125.08 seconds (12,059/minute), 8,954 successes and 16,186 deliberate filter-busy responses; 2,514 canonical fixtures, zero canonical failures, maximum canonical 21.1 ms and warm-filter 21.1 ms. Each logical instance peaked at three concurrent computations, retained 128 entries (1,920 fixture payload bytes), and entered protected mode at one slot. Combined client/server RSS grew 143 MB; this is not a production memory bound or separate-process benchmark. The fixture has rotating query combinations and copied cookie/UA headers, including loaders; it does not authenticate real crawlers.

Focused parser, cache, admission, identity, guard, profile and shedder tests pass. Full quality check has zero new type diagnostics (170 existing) and the two pre-existing `EpisodeList.tsx` hook warnings outside this change, alongside 1,519 baseline lint diagnostics. No baseline or performance budget changes.


## Crawl-policy source rollout — December 4

The prepared robots patterns cover browse roots and subpaths only at exact route boundaries. The matching tests and early HTTP noindex-follow tests pass, including clean canonical/data-only routes and crawler files. The owner explicitly authorized pushing the reviewed crawl patch `84a453e4b` on December 4. Both serving instances started the crawl-policy version at 04:14:57 and 04:16:23 UTC. At 04:18:17, public robots returned the new exclusions; origin checks returned filtered Top 200/noindex-follow and canonical title/sitemap 200 without noindex. The full isolated application subsequently passed clean-page/indexability, filtered noindex and redirect contracts. Actual deployment times are recorded in the experiment changes log. Watch indexed filter variants for a possible bounded allow/noindex migration. The current challenge remains in place. No per-cohort title behavior, page text or sitemap content is changed.


The follow-up [canonical crawler 429 investigation](canonical-crawler-429-2026-12.md) confirms the December origin rejections came from the anonymous proxy in-flight gate. A separately attested and bounded [verified-search pool](verified-search-admission.md) is deployed; a genuine DNS-verified Bingbot homepage success was observed at 04:19:29 UTC, while fresh Googlebot use remains an observation requirement. The roughly 5% canonical anonymous failures were separately attributed to the app lag shedder, repaired with bounded canonical capacity, and rechecked with the same forty cookie-free titles: 40/40 returned 200. See [the normal-load investigation](anonymous-canonical-503-2026-12.md). Ongoing live monitoring remains necessary.

## Final application verification

See the [full application replay report](scraper-protection-application-replay.md) for measured ingress, healthy navigation, private-result checks, recovery and limitations. The pressure recovery follow-up `6c07c76eb` is live on both page instances since 06:02:47 UTC December 4. No performance-budget baseline, cohort content or sitemap payload was changed by scraper protection.

The full replay also caught immediate canonical503s in the existing HTML cache's
no-store pass period. `033938875` keeps the four-render cap and shares the existing
waiter/deadline bounds while waiting for a slot. The corrected application replay
passed all2,600 reserved search fixtures at12,147 requests/minute, including a
backing-cache outage; limits and caveats are in the measured report.

## Shipped commits

All changes below reached main after focused checks and review. Runtime dates and
shared experiment exposures are recorded in the Experiment A changes log.

| Area | Commits | Verification |
| --- | --- | --- |
| B parsing, normalization, public results and cold-work bounds | `ba3598dd6`, `c7f91c29c` | Parser/admission/coalescing tests; real auth bypass and four-locale HTTP contracts |
| D local pressure, warm-navigation recovery and kill switch | `ba3598dd6`, `6c07c76eb` | Both processes entered and recovered; separate automatic-mode-off application flood |
| E robots and filtered-document noindex | `84a453e4b` via `6e8bde944` | Live rollout and actual application canonical/filter/robots/sitemap contracts |
| E evaluator, host telemetry and live Discord | `e338f1033`, `e2defc6da`, `61f101428` | Two installed host collectors, enabled minute/daily schedules, confirmed delivery |
| E stable alerts, address diagnosis and durable observations | `fc475440a`, `ca826e33c` | Consecutive failure/recovery, daily coverage, busy delivery lock and pending-incident regressions |
| First-visit anonymous canonical reserve | `8a7d8a7ab` | Same40 cookie-free public titles: seven shed responses before,40 successful responses after |
| Attested verified-search proxy capacity | `98370e8cd` | Actual Traefik integration and genuine verified Bingbot200; fresh Google observation remains open |
| Canonical HTML render-capacity wait | `033938875` | 62 page-cache tests and corrected full application flood with all2,600 crawler fixtures200 |
| Reproducible application replay and cohort-safe probe | `46ccd2bac` | Approximately12,147 requests/minute, native members/locales, backing-cache outage, private aggregates and CSV probe exclusion |

Both page instances served `46ccd2bac` by07:38:56 UTC December4. Windmill's new
non-cohort probe source was created at07:37:27; the matching-hash scheduled job
passed both public probes by07:39:40. Earlier setup used Godfather, a test-arm
page; its possible cache-warming confound is explicitly logged, with no reassignment.
