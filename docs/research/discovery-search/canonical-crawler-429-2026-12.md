# Canonical search-crawler 429 investigation — December 4, 2026

**December origin gate confirmed: Traefik anonymous in-flight admission. A scoped verified-search pool is deployed; November origin attribution remains unavailable.**

The owner reported two candidate-log 429 responses at December 3 17:38:19–20 UTC on `/movie/581526-deliver-us-from-evil`, and a November 29 19:34 UTC title-tropes request. These are canonical routes, not filter queries.

Read-only Cloudflare Security Events returned four Googlebot events for the December title at the supplied seconds and one at November 29 19:34:48 UTC for `/movie/120-the-lord-of-the-rings-the-fellowship-of-the-ring/tropes`. Every matched event was classified `Search Engine Crawler` and logged the existing custom **skip** rule. Independently, all five source addresses passed the application's forward-confirmed reverse-DNS verifier as Google. This follows [Google's verification procedure](https://developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests). Raw events and addresses remain private.

The coordinator supplied the private proxy access export and deployed configuration. The December records at 17:38:19.674300962 and 17:38:20.067005506 show `gw-webapp-https@file`, HTTP 429 and `OriginDuration: 0`: Traefik rejected both before application work. Later retries succeeded. That router produced 8,970 HTTP 429 responses in the supplied three-minute window. The deployed configuration confirms its shared 120-slot in-flight cap. These findings join the supplied origin evidence to the matching genuine Google traffic; the November proxy log is no longer retained, so its precise rejecting origin middleware remains unconfirmed.

## Gate discrimination from checked-in code

| Gate | Could explain these canonical title/tropes 429s? |
| --- | --- |
| Scriptless scraper guard | No: only browse/person filter documents qualify, not singular `/movie/` or `/show/` routes. |
| Person filter budgets | No: only `/person/` requests qualify; independently verified Google/Bing bypass those budgets. |
| Overload shedder | No for the reported 429: it answers 503, and named Google/Bing already bypass it. |
| Traefik named-crawler **rate** limiter | No: the checked-in and supplied deployed expressions both exclude Googlebot and Bingbot from that router. |
| Traefik anonymous **in-flight** limiter | Confirmed for the December records: Google/Bing select the ordinary anonymous router, which shares 120 in-flight slots with all anonymous visitors. That middleware answers 429 regardless of crawler identity. It is distinct from the named-crawler rate limit. |

A private, isolated Docker reproduction used the checked-in Traefik configurations and stub backends. All 54 proxy checks passed. Bursts of 130 requests to a canonical fixture with a Googlebot UA produced **120 HTTP 200 and 10 HTTP 429**; the same Bingbot burst produced the same result. This reproduces the anonymous in-flight gate's crawler-safety flaw independently of application code. It does not authenticate the synthetic requests, nor does it complete the historical log join. Test containers and test networks were removed afterward; existing local services were preserved. The initial session could not reach the public origin SSH endpoint. Subsequent discovery found working private-network access and confirmed the watched-file deployment path. The independently supplied November candidate record alone still cannot identify its historical origin gate.

The owner's contemporaneous sitemap live check reports roughly 5% 429/503 on plain anonymous canonical fetches. Treat that as failed availability acceptance, not acceptable baseline or a reason to recalibrate the performance budget. The component replay does not contradict live availability failures.

## Fix and remaining evidence

The deployed [verified-search admission](verified-search-admission.md) uses a private Cloudflare-attested header and a separate bounded proxy pool. The existing challenge, verified crawler skip and unrelated transform remain unchanged. No UA-only bypass was introduced. Origin and external forged-proof checks passed. A genuine, independently DNS-verified Bingbot homepage request returned 200 through the new pool at 04:19:29 UTC; fresh Googlebot use remains unobserved.

The separately reviewed robots/noindex change `84a453e4b` was explicitly authorized for source rollout on December 4 and is logged in the indexing experiment. No request-indexing action is authorized. The reported roughly 5% anonymous canonical failures still require observation after this change; isolating crawler admission does not itself solve every ordinary-user overload condition.
