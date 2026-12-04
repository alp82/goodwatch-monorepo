# Cookie-free canonical 503s at ordinary traffic — December 4, 2026

**Cause confirmed: the application overload shedder, not a sitemap-only or crawler policy.**

A private proxy sample covered 03:18:09–04:33:25 UTC. The sitemap-checker UA received 1,313 HTTP 200, 83 HTTP 503 and one redirect. Every failed checker response had nonzero upstream duration. In the focused 04:22:30–04:25:50 UTC window, ordinary traffic was approximately 10–15 requests/second, below the recorded scraper flood. No special sitemap UA exception was added.

A sequential public HTTP diagnostic, without cookies or JavaScript, made 40 canonical title requests from 04:34:32–04:35:29 UTC. Seven returned 503. Each carried `GW-Overload: shed`, `GW-Page-Cache: miss`, `Retry-After: 30` and `X-Robots-Tag: noindex`. Raw request and response evidence remains private.

The app's own minute reports showed 248–504 ms stalls and only 6–13 simultaneous requests, below the existing 64-request limit. A stall opens a three-second hold; subsequent cookie-free document misses were rejected even after the backlog emptied. Cookie holders and named monitoring UAs passed. Thus a first-time visitor from a search result could see the small JS retry page while the same visit with a script cookie succeeded.

## Correction and bounds

The existing lag threshold (200 ms), in-flight cap (64) and hold (three seconds) stay unchanged. Query-free documents, including tracking-only equivalents, receive a bounded reserve during lag holds: half the configured request capacity, a 32-request burst at defaults, and an eight-per-second refill per process. This applies to ordinary visitors without requiring a cookie, UA claim, forwarding identity or auth token. Filter query admission remains independently bounded.

At or above the reserved concurrency or token limit, the original busy response remains. At the hard cap the reserve never admits an eligible request. The reserve bounds HTTP admission and starts; it does not claim to cancel already-running backend work after a client disconnects. Existing cookie/UA exemptions remain unchanged. `goodwatch_overload_admission_total` counts eligible/exempt outcomes, including reserved admission, for both-instance monitoring.

Tracking parsing is shared with the page cache through a pure helper; existing page-cache exports and normalization semantics are retained. The change does not add a sitemap-checker allowlist, remove the flood safety valve or recalibrate the rendering performance budget. It applies equally to both indexing-experiment cohorts without changing page content or sitemap entries.

## Verification

The deterministic regression sets thirteen in-flight requests and a 500 ms timer delay: the old code rejects the first canonical visit; the correction admits it. Tests cover real cookie-free HTTP delivery, unchanged filtered-document shedding, tracking equivalents, burst/refill exhaustion, reserved concurrency and the unchanged hard cap. The page-cache suite checks the tracking extraction.

Both instances served the fix by 2026-12-04 05:01:52 UTC. The same forty cookie-free title requests returned **40/40 HTTP200** from 05:03:47–05:04:45 UTC, versus33/40 before deployment. This matched diagnostic does not establish a permanent zero-error rate. Full isolated application replay and calibration against healthy navigation remain required before declaring overall B+D+E acceptance complete.

A separate 05:14–05:19 UTC proxy window contained43 clean canonical429s. All came from the existing named non-search-crawler router, with no origin duration; all carried crawler user agents and none carried a Google/Bing or sitemap-check identity. These are the existing per-UA crawler rate limit, rather than ordinary visitor failures. Monitoring retains these counts separately from the availability numerator. No proxy limit was raised or removed.
