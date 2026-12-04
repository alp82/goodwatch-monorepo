# Scraper protection rollout

Cloudflare remains unchanged. The temporary challenge and verified search crawler exception remain required.

## Monitoring contract

`f/monitoring/site_health` reuses the existing durable Discord incident delivery path and its configured destination. Run it from a private telemetry collector once per minute and immediately on independently verified crawler denials. Supply separate edge/origin five-minute document totals and a two-minute eligible/shed window. Canonical probes must be cookie-free and run independently of the application every minute; two consecutive failures are urgent.

The daily crawler evidence contains a UTC observation time, independently verified success coverage for `google:home`, `google:title`, `bing:home`, `bing:title`, `robots`, `sitemap`, verified denial count, and explicit edge completeness. Never derive verified identity from a user-agent. An incomplete edge view or absent visit is **unknown**, never success. Raw addresses, request headers and logs stay in private storage. A sampled edge event stream cannot establish completeness.

Operational wiring is still required: private proxy/edge collectors, independent probes and the minute/daily schedules are not installed by a source push. Until that is done there is no live site alarm or daily crawler verdict. This is a collector contract and tested evaluator, not a claim of monitoring coverage. The existing Discord destination fits; no new destination is necessary.
