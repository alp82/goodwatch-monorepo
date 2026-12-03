# Filter scraper flood, December 3, 2026

## Incident and cause

On December 3, browser-impersonating traffic enumerated filter combinations on
`/shows`, `/movies`, `/all`, and subsequently `/person/:id`. At 22:00–22:09 UTC,
80,109 requests targeted `/shows` and 23,218 targeted `/movies`. At 22:10–22:19,
person traffic rose to 57,872 requests. These are origin proxy counts, not unique
visitors. No visitor addresses or user handles are recorded here.

The app's overload shedder answered cold anonymous pages with 503. At 22:22 UTC,
a fresh GET of `/` returned a cached 200, while `/movie/603-the-matrix` returned
503 with `GW-Overload: shed` and `Retry-After: 30`. The same movie with the existing
`gw_browser=1` cookie returned 200 at 22:24. App logs showed event-loop delays of
roughly 1–1.8 seconds. The flood preceded the unrelated 22:18 deployment.

Two gaps amplified the flood: browse filter documents had no early browser gate,
and the person limiter (including potential DNS verification) ran before the
cheap browser gate. The rotating traffic therefore consumed rendering or policy
work before rejection.

Client-address collapse was **not observed**: the retiring abio instance recorded
438,409 Cloudflare restorations with no `unkeyed` or `invalid` outcomes; its
replacement also restored addresses. The second serving host independently showed
34,165 Cloudflare restorations with no `unkeyed` or `invalid` outcomes. The diagnostic-channel restoration runs
before request listeners and uses the zone key plus the Cloudflare peer range.
The existing per-visitor limiter therefore receives the restored trusted address.

Traefik logs retain only User-Agent among request headers. They do not retain
CF-Connecting-IP, country or ASN. Cloudflare peer addresses cannot identify the
originating visitors or networks. Network attribution remains unavailable without
owner-provided Cloudflare analytics; browser strings are not identities.

## Mitigation

Commit `5bc0c3df7` adds `filter-flood.server.ts` ahead of the existing person policy,
page cache and shedder. Filtered anonymous documents receive a fixed, small 429
with `Retry-After: 30`, `private, no-store` and `GW-Filter-Flood: check`, before
DNS or rendering. Real browsers set the existing browser cookie and reload;
member and browser cookies pass. Cookie-disabled clients fall back to the
unfiltered page. Canonical pages, APIs, Remix loader requests and tracking-only
browse URLs retain their previous behavior.

Googlebot/Bingbot claims use the existing bounded forward-confirmed reverse DNS
verifier and the restored trusted client address. Verified crawlers pass, spoofed
claims receive the guard, and DNS uncertainty fails open to avoid suppressing
search crawling. Ordinary Chrome-like requests do not consume DNS slots.

The cookie is a script-capability hint, not authentication: an adaptive scraper
can copy it or request loader endpoints. Cloudflare challenges are the stronger
edge defense. No UA-only block, firewall change or Coolify database/API mutation
was made. No local webapp server or production environment file was used.

Live validation found that the browse traffic concentrated on `/shows/top` and
`/movies/top`; follow-up `379d35faf` extends the guard to the browse subpaths. The initial
patch alone did not cover those variants. A regression with an active shedder
reproduced 503 for `/shows/top` before this correction and 429 afterward.

## Owner's Cloudflare action

Open <https://dash.cloudflare.com/>, select **goodwatch.app → Security → Security
rules → Create rule → Custom rule** (older UI: **Security → WAF → Custom rules**).
Name it **Temporary filter flood protection** and use:

```text
(http.host eq "goodwatch.app"
 and http.request.method in {"GET" "HEAD"}
 and not cf.client.bot
 and http.request.uri.query ne ""
 and not http.request.uri.query contains "_data="
 and (
   starts_with(http.request.uri.path, "/person/")
   or http.request.uri.path in {"/shows" "/movies" "/all"}
   or starts_with(http.request.uri.path, "/shows/")
   or starts_with(http.request.uri.path, "/movies/")
   or starts_with(http.request.uri.path, "/all/")
 ))
```

Action: **Managed Challenge**. Review after **30 minutes**; disable after the
flood subsides. Custom rules do not automatically expire after that review time.
Check **Security → Events** filtered to this rule for challenge outcomes,
source ASN/country and verified-bot exclusions. This was sent to the owner;
activation has not yet been confirmed. No Cloudflare token was available.
See [Cloudflare's bot-flag documentation](https://developers.cloudflare.com/waf/troubleshooting/faq/).

## Validation and recovery

The regression first reproduced browse-filter traffic reaching the app (200)
instead of early rejection (429). The fix passes 111 relevant tests covering the
guard, browser gate, person limiter, address restoration, DNS verifier, overload
shedder and page cache. A real HTTP test with an active shedder proves the guard
returns 429 before rendering or person/DNS policy work, and browser-cookie
requests pass. Crawler verification is tested with controlled DNS; no claim is
made that a curl with a crawler User-Agent proves a real Google/Bing visit.

Changed-file lint passes. Full `npm run check` reports two pre-existing
`react-hooks/exhaustive-deps` diagnostics in `EpisodeList.tsx`, which is byte-for-byte
unchanged from the task base, plus 1,519 baseline lint diagnostics. Typecheck has
zero new errors and 170 baseline diagnostics. No baseline or rule was relaxed.

Both webapp hosts were healthy on `379d35faf` by 22:46 UTC. At 22:46:31–33,
fresh public GETs returned:

| Request | Status |
| --- | --- |
| `/`, no cookie | 200 |
| `/movie/603-the-matrix`, no cookie | 200 |
| `/shows/top?with=genre:drama`, no cookie | 429, `GW-Filter-Flood: check` |
| Same filtered browse URL with `gw_browser=1` | 200 |

Complete ten-minute origin windows before and after mitigation:

| UTC window | Requests | 200 | 200 share | 503 | 503 share |
| --- | ---: | ---: | ---: | ---: | ---: |
| 21:50–21:59 | 107,497 | 5,926 | 5.51% | 92,050 | 85.63% |
| 22:00–22:09 | 114,239 | 6,099 | 5.34% | 94,614 | 82.82% |
| 22:10–22:19 | 121,829 | 6,006 | 4.93% | 56,760 | 46.59% |
| 22:46–22:55 (after) | 56,410 | 6,214 | 11.02% | 439 | 0.78% |

The after window is exactly `[22:46:00, 22:56:00)` UTC. It includes the rolling
documentation deployment (same runtime guard). There were also 49,234 responses
with 429 (87.28%). The denominator includes the scraper; it is not a measure
of real-visitor availability. Fresh no-cookie homepage and movie GETs both
returned 200 again at 22:56 UTC. At 22:53, abio logged 14 shed responses in the
latest minute and a 269 ms maximum event-loop delay. Recovery is substantial,
not a claim of zero errors. Cloudflare activation remains unconfirmed, so the
observed improvement cannot be apportioned between origin mitigation, scraper
backoff and any owner-side edge action.

Rollback: revert the two mitigation commits and redeploy. That restores the
previous person/browse behavior but reopens the measured flood path; retain
edge mitigation while doing so. The incident remains exposed to cookie-aware
scraping until the owner confirms the Cloudflare challenge or another stronger
edge control. No global Under Attack mode is needed for this targeted rule.
