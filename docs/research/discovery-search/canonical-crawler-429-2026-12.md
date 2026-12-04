# Canonical search-crawler 429 investigation — December 4, 2026

**Matching real Google requests confirmed; exact origin gate attribution remains open. No proxy or Cloudflare changes.**

The owner reported two candidate-log 429 responses at December 3 17:38:19–20 UTC on `/movie/581526-deliver-us-from-evil`, and a November 29 19:34 UTC title-tropes request. These are canonical routes, not filter queries.

Read-only Cloudflare Security Events returned four Googlebot events for the December title at the supplied seconds and one at November 29 19:34:48 UTC for `/movie/120-the-lord-of-the-rings-the-fellowship-of-the-ring/tropes`. Every matched event was classified `Search Engine Crawler` and logged the existing custom **skip** rule. Independently, all five source addresses passed the application's forward-confirmed reverse-DNS verifier as Google. This follows [Google's verification procedure](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests). Raw events and addresses remain private.

These events establish real Google traffic at the matching path/time, and no denial by that particular edge rule. They are **not yet a one-to-one join to the candidate 429s**: multiple requests occurred in the same second and sampled edge events cannot establish exhaustive coverage. The candidate records, trusted ingress identity and origin access-log status/router fields still need joining by request identifier where available. Do not equate every Googlebot UA with verified identity or infer origin success from an edge skip.

## Gate discrimination from checked-in code

| Gate | Could explain these canonical title/tropes 429s? |
| --- | --- |
| Scriptless scraper guard | No: only browse/person filter documents qualify, not singular `/movie/` or `/show/` routes. |
| Person filter budgets | No: only `/person/` requests qualify; independently verified Google/Bing bypass those budgets. |
| Overload shedder | No for the reported 429: it answers 503, and named Google/Bing already bypass it. |
| Traefik named-crawler **rate** limiter | Not with the checked-in expression: Googlebot and Bingbot do not match that router. Deployed configuration must still be checked. |
| Traefik anonymous **in-flight** limiter | Leading candidate: Google/Bing select the ordinary anonymous router, which shares 120 in-flight slots with all anonymous visitors. That middleware answers 429 regardless of crawler identity. It is distinct from the named-crawler rate limit. |

A private, isolated Docker reproduction used the checked-in Traefik configurations and stub backends. All 54 proxy checks passed. Bursts of 130 requests to a canonical fixture with a Googlebot UA produced **120 HTTP 200 and 10 HTTP 429**; the same Bingbot burst produced the same result. This reproduces the anonymous in-flight gate's crawler-safety flaw independently of application code. It does not authenticate the synthetic requests, nor does it complete the historical log join. Test containers and test networks were removed afterward; existing local services were preserved. Source-level routing discrimination is not proof of the deployed middleware that answered a historical request. Origin access is currently unavailable from this session: the proxy alias does not resolve, and read-only SSH to the privately discovered origin target times out. No host configuration or firewall was changed.

The owner's contemporaneous sitemap live check reports roughly 5% 429/503 on plain anonymous canonical fetches. Treat that as failed availability acceptance, not acceptable baseline or a reason to recalibrate the performance budget. The component replay does not contradict live availability failures.

## Required closure

Obtain a private, read-only export of the exact candidate records and surrounding proxy access logs, including timestamp, request identifier, router, service, downstream status and origin status, plus the active proxy middleware configuration. Retain addresses only in private storage. A zero/absent upstream status distinguishes a proxy-generated limit from an application response where the log format supports it.

After attribution, protect independently verified Google/Bing canonical title, person and browse requests at the rejecting layer. Do **not** solve this by trusting a Googlebot UA, arbitrary forwarding header or cookie; do not remove the anonymous hard cap without replacement capacity protection. The origin currently establishes zone ownership using Cloudflare peer ranges plus its edge key, then restores visitor identity. The proxy needs an equally trustworthy verified-crawler signal or an independently verifying ingress component before giving bypass/reserved admission. Cloudflare remains read-only, and applying proxy configuration through Coolify is outside this session's write permissions.

Keep the crawl-policy patch held. Require fresh verified canonical crawler successes and ordinary anonymous canonical availability after the actual fix; no request-indexing action is authorized.
