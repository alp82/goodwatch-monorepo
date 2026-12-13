# Verified crawler fetches

The [initial daily counts](googlebot-fetches-2026-12-13.csv) cover the rolling retention window from November 12, 2026 at 20:49:03 UTC through December 13 at 20:48:53 UTC. The first and last dates are partial. The [logged skip rule](googlebot-403-2026-11.md) started November 27 at 05:58 UTC. Earlier zeroes mean no observations were available from this rule.

| Verified crawler | Title | Person | Hub | Trope | Other | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Googlebot smartphone | 58 | 0 | 3 | 0 | 981 | 1,042 |
| Googlebot desktop | 56 | 0 | 11 | 1 | 733 | 801 |
| Googlebot Image | 0 | 0 | 1 | 0 | 110 | 111 |
| Google combined | 114 | 0 | 15 | 1 | 1,824 | 1,954 |
| Bingbot | 132 | 8 | 8 | 0 | 430 | 578 |

All 136 distinct clients passed reverse and forward DNS checks at collection time. These are logged Cloudflare firewall events. Adaptive sampling and the scope of the rule can affect counts. A fetch can be a redirect or an error. Static resources account for 1,565 Google fetches. Other also includes the homepage, robots and sitemaps.

## Reading the weekly report

During December 6–12, 690 verified Google fetches covered 319 distinct URLs. Of those URLs, 228 belonged to the static host. The homepage was the only indexed URL. Search Console reported two crawled but currently unindexed URLs and 316 unknown URLs. All 12 title fetches and the one hub fetch returned HTTP 200, yet all six distinct titles and the hub were unknown at inspection time.

Each Sunday the local daily collector joins the previous seven complete UTC days to read-only URL Inspection alongside the weekly sample. The [first reading](googlebot-index-2026-12-12.json) is a baseline. Each URL combines HTTPS, the observed hostname and path without query parameters. Main-site coverage excludes the static host. Page coverage counts only title, person, hub and trope URLs. The change list compares URLs inspected in both readings. Arbitrary paths outside recognized public routes appear as stable digests.

Search Console reports stored index states at inspection time. A verified fetch can precede a change in those states. This job never submits URLs for indexing.

## Running locally

From the webapp scripts directory, set ARCHIVE to a private directory outside the checkout, TOKEN_FILE to the read-only Cloudflare token file and GSC_KEY_FILE as for gsc.py.

```sh
uv run googlebot_fetches.py backfill --root "$ARCHIVE" --token "$TOKEN_FILE"
uv run googlebot_fetches.py totals --root "$ARCHIVE"
uv run googlebot_fetches.py daily --root "$ARCHIVE" --token "$TOKEN_FILE"
uv run googlebot_fetches.py weekly --root "$ARCHIVE"
```

Backfill uses the rolling 31 days with a small margin at the retention boundary. Daily refreshes yesterday and recovers missing complete days within retention. Weekly manually inspects the last seven complete days. The local user timer runs daily at 02:15 UTC and catches up on login. It depends on a retained checkout with the script and a writable research directory.

The job reserves up to 1,500 attempts per Pacific day, with main-site URLs first. Other consumers share the property quota. Successful results are checkpointed privately. Daily retries an unfinished Sunday report during that week. Only aggregate counts and sanitized changes belong in Git.
