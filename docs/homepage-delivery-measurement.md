# Homepage delivery measurement

The existing `$web_vitals` event carrying FCP gets a bounded delivery packet for a
document landing at `/`. There is no new event, observer, cookie, identifier,
request, or delay. The browser reads Navigation Timing once when telemetry starts.
The packet follows the landing document's FCP even after an early in-app
navigation; its current route can differ from its landing route. The existing
`ttfb_ms` still requires the current route to match. Only the first ordinary FCP
can carry the packet; BFCache/restore re-emissions cannot reuse an old request.

Every added duration is an integer in milliseconds, capped at 60,000. Missing,
invalid, unsupported and privacy-hidden values are omitted, not filled with zero.
The browser accepts only the field names below, the five cache results, two-letter
uppercase countries and the application's fixed `MEDIA_LANGUAGES` list. No raw
timing descriptions, headers, URLs, account values or cache keys are sent.

| Event field | Meaning |
| --- | --- |
| `home_nav_redirect_ms` | `redirectEnd - redirectStart`, only when exposed. Zero timestamps can hide cross-origin redirects. |
| `home_nav_dns_ms` | `domainLookupEnd - domainLookupStart`. |
| `home_nav_connect_ms` | `connectEnd - connectStart`, including TLS. |
| `home_nav_tls_ms` | `connectEnd - secureConnectionStart`, only when TLS start is exposed. |
| `home_nav_worker_ms` | `fetchStart - workerStart`; zero when the browser explicitly reports no worker. |
| `home_nav_request_ttfb_ms` | `responseStart - requestStart`; may end at an interim response. |
| `home_nav_final_headers_ms` | `finalResponseHeadersStart - requestStart`, when supported. Use this to compare final HTML wait with server time. |
| `home_nav_interim_ms` | `firstInterimResponseStart - requestStart`, only when an interim response is exposed. |
| `home_server_headers_ms` | Node's existing request-start clock to the final `writeHead`, including application waiting and middleware. It excludes time before Node observes the request. |
| `home_root_data_ms` | Root loader elapsed time through auth, media context, account/navigation data and JSON preparation. |
| `home_route_data_ms` | Homepage loader elapsed time through auth, initial member/catalog data and language presentation. Deferred lists are not awaited. |
| `home_render_ms` | React server render through shell-ready (or all-ready for a crawler), excluding body streaming afterwards. |
| `home_cache_result` | Actual `hit`, `miss`, `stale`, `joined` or `bypass`. Absent when unavailable. |
| `home_country`, `home_language` | Effective root-loader locale used by this document, including a member's resolved preferences. |

Root and homepage loaders run concurrently; their times must not be added.
TLS overlaps connect, and server time is contained within the browser's final
header wait, so those must not be added either. Client caches, service workers and
provider timing visibility can prevent a complete network/server partition.

The render appends bounded `home_root_data`, `home_route_data`, `home_render`,
`home_country` and `home_language` Server-Timing entries. The HTTP metrics' existing
headers hook adds the current `home_headers` duration and actual cache outcome.
Stored HTML retains only the bounded locale entries. Hits, stale responses and
joined requests measure their own header wait and do not inherit the original
request's data or render durations. Existing cache behavior and response policies
are unchanged.

Browser timing references: [workerStart](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/workerStart),
[redirectCount](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceNavigationTiming/redirectCount),
[finalResponseHeadersStart](https://developer.mozilla.org/en-US/docs/Web/API/PerformanceResourceTiming/finalResponseHeadersStart).
