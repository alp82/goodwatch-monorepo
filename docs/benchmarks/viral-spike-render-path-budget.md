# The render path budget

This page holds the render path budget for the landing surfaces, the measurements it comes from, and what still
stands between today's pages and good mobile Core Web Vitals. It belongs to the "Serve a viral traffic spike" map.
The limits are in [`goodwatch-benchmark/urls/budget.json`](../../goodwatch-benchmark/urls/budget.json), and
`./bench.sh budget` checks them (see the [benchmark README](../../goodwatch-benchmark/README.md#render-path-budget)).

The landing and Explore budgets enforce a 300 ms limit on each visit's observed navigation to first
byte and full HTML request. The simulated mobile LCP has a separate limit for each surface, enforced
on the slowest visit as well as the median. Lighthouse's mobile simulation includes network round
trips, resource downloads and browser rendering. The observed HTML timings include transport
between the generator and its target. Missing timings or an unsuccessful HTML response fail these
rows. The element assertions still run independently.

## Summary

- **The budget has 15 lines per surface** for a first-time mobile visitor who doesn't scroll: bytes, requests, the LCP
  element, LCP, TBT, CLS, and the Lighthouse performance score. Each limit is a measured value plus a margin.
- **Lighthouse on the generator observed the first paint about one second late.** The cause was the measurement
  setup, not the page. With `--hide-scrollbars`, the observed first paint is at 0.4 to 0.7 s (1.2 to 2.3 s before).
- **With the corrected setup, the scores are 65 to 87** (63 to 82 with the old setup on the same build), and LCP is
  3.6 to 5.1 s. With the brand font on every page, the first run reads 63 to 85 and passes every line.
- **Three changes on October 5, 2026** cut the scripts of a first page view by 30 to 117 KB and Discover's posters
  before scrolling from 26 to 14. Scores are 70 to 86, and LCP is 3.4 to 3.8 s outside Discover. See
  [Skipped sections on title pages](#skipped-sections-on-title-pages), [Posters on Discover](#posters-on-discover),
  and [Scripts on first use](#scripts-on-first-use). The budget table below shows the limits of the calibration
  run: the current limits are in the budget file.
- **Since October 7, 2026, Lighthouse runs with a CPU slowdown of 2.7 instead of 4,** the value that Lighthouse's
  calculator gives for the generator's CPU benchmark. TBT falls by 40% to 75% and the score rises by 0 to 5 points.
  LCP, TBT, and the score of earlier runs aren't comparable with later ones. Every table above
  [CPU slowdown of the generator](#cpu-slowdown-of-the-generator) on this page is from the old setting.
- **No surface meets the targets yet.** The largest gaps are the first render's style and layout work, hydration on
  title pages, and the posters that Discover loads before scrolling.

## Conditions

| Item | Value |
| --- | --- |
| Date | Sunday, October 4, 2026 |
| Generator | worker3, 4 vCPUs, shared with a Windmill worker. Lighthouse's CPU benchmark reads 1,060 to 1,240 there when the host is idle |
| Tool | Lighthouse 13.5.0 with Chromium 154 in Docker, mobile emulation, simulated throttling (slow 4G, 4x CPU) |
| Target | Production over the public path, without cookies, median of 3 runs |
| Build | `origin/main` at `72200599` for the calibration run |

Lighthouse's documentation puts a CPU benchmark of 1,000 to 1,500 in the "low-end desktop" class and calibrates the
4x slowdown for a benchmark of 1,500 to 2,000. On worker3, 4x therefore models a slower phone than Lighthouse
intends, and the development machine (benchmark 4,700) models a much faster one. Until October 7, 2026, the budget
kept 4x on worker3: read TBT and the score of those runs as pessimistic. Since then the slowdown is 2.7 (see
[CPU slowdown of the generator](#cpu-slowdown-of-the-generator)).

## The late first paint on the generator

Earlier runs on worker3 observed the first paint at about 2.3 s on every page, even on `/about`, while
`example.com` painted at 0.1 s. Headless Chromium on the development machine painted the same pages at 0.2 to 0.7 s.

### Cause

Chromium holds the page's first frame for about one second when the blank page's overlay scrollbar is still fading
out as the navigation starts.

- Lighthouse's mobile emulation gives the blank start page an overlay scrollbar. It fades out while the navigation
  to the measured page begins. The fade draws compositor frames for 130 to 200 ms.
- When the page's first frame becomes ready after the fade's last frame, Chromium doesn't draw it. The next draw
  comes 1,026 to 1,028 ms after the fade's last frame (or one second later again).
- When the page is ready before the fade ends, or long after it, nothing is delayed. `example.com` is ready early.
  The development machine has a faster CPU and a shorter route, so pages were usually ready early there too.

### Evidence

Traces of `/about` (`--save-assets`), times in ms after the navigation start:

| Run | Stylesheet loaded | First frame painted by the renderer | Frames drawn | First paint |
| --- | --- | --- | --- | --- |
| worker3 | 193 | 300, committed at 308, activated at 333 | 130 to 257, then 1,260 | 1,283 |
| Development machine, same image | 165 | 174 | 177 | 181 |
| Development machine, 120 ms of added request latency | 425 | 1,355 | 287 to 335, then 1,360 | 1,362 |

Between 333 and 1,260 ms in the worker3 trace, no thread is busy: the renderer's main thread runs 276 ms of script,
and the compositor receives a frame signal every 16.7 ms without drawing. The observed first paint on worker3 takes
one of two values, about 1.25 s or about 2.3 s, in every run: a timer, not a slow resource.

What changes the result, on `/about` (the development machine with 120 ms of added latency, and worker3):

| Variant | Observed first paint |
| --- | --- |
| The benchmark's flags (`--headless=new --no-sandbox --disable-dev-shm-usage`) | 1.24 to 2.33 s on worker3 (7 runs), 1.36 s locally (3 runs) |
| `--disable-gpu` | No change: 2.29 and 2.33 s on worker3 |
| Without `--disable-dev-shm-usage` | No change: 2.30 s on worker3 |
| The private path | No change: 1.24 s on worker3 |
| `--enable-unsafe-swiftshader`, `--ozone-platform=headless`, `--window-size=412,823` | No change locally |
| `--disable-features=PaintHolding` | 0.45 and 0.47 s locally |
| `--hide-scrollbars` | 0.42 and 0.44 s locally, 0.27 to 0.32 s on worker3 (3 runs) |

Ruled out by these runs: software rendering, the shared memory setup, the container's CPU share, the route and TLS
setup of the public path, and the page itself. Puppeteer starts headless Chromium with `--hide-scrollbars` by
default, which is why the development machine's own measurements never showed the delay.

### What changed

`goodwatch-benchmark/lighthouse/run.sh` starts Chromium with `--hide-scrollbars`. Mobile emulation uses overlay
scrollbars, which take no space, so the layout is the same.

Lighthouse's simulation takes the observed first paint to decide which requests and tasks came before the paint.
With a late paint, it counted scripts and hydration as work before the first paint. The same build with both
setups, median of 3 runs:

| Surface | Observed FCP | Score | LCP | TBT |
| --- | --- | --- | --- | --- |
| Home | 1,250 to 502 ms | 70 to 83 | 5.16 to 3.85 s | 221 to 105 ms |
| Movie | 2,278 to 575 ms | 68 to 68 | 4.17 to 3.77 s | 425 to 586 ms |
| Show | 1,329 to 653 ms | 63 to 65 | 4.38 to 4.02 s | 567 to 637 ms |
| Person | 1,246 to 482 ms | 82 to 82 | 3.85 to 3.95 s | 143 to 158 ms |
| Discover | 1,227 to 596 ms | 67 to 69 | 4.98 to 5.14 s | 361 to 304 ms |
| Share list | 1,251 to 421 ms | 79 to 87 | 4.36 to 3.62 s | 110 to 67 ms |

On title pages, TBT rises: hydration now runs after the first paint, where TBT counts it. Numbers from before this
change aren't comparable with numbers after it.

## The budget

The limits, with the calibration run's values in parentheses. The run is from before the brand font change
("Load the brand font on every page"), so the limits for requests, fonts, and total bytes already include that
change: one font request of 34 KB per page, and two card font files less on the share list page.

| Line | Home | Movie | Show | Person | Discover | Share list |
| --- | --- | --- | --- | --- | --- | --- |
| HTML, compressed (KB) | 18.5 (16.4) | 54.5 (49.3) | 57.5 (52.3) | 32 (29.1) | 28.5 (25.8) | 24 (21.8) |
| Requests to the webapp host | 39 (37) | 36 (33) | 36 (33) | 30 (27) | 41 (37) | 28 (27) |
| Scripts | 18 (18) | 24 (24) | 24 (24) | 20 (20) | 31 (31) | 12 (12) |
| Script bytes (KB) | 320 (304) | 320 (304) | 320 (304) | 308 (293) | 354 (337) | 267 (254) |
| Images before scrolling | 20 (18) | 12 (10) | 10 (8) | 19 (17) | 30 (28) | 33 (31) |
| Image bytes before scrolling (KB) | 370 (294) | 86 (68) | 152 (121) | 225 (179) | 930 (741) | 220 (175) |
| Font requests | 2 (2) | 1 (0) | 1 (0) | 1 (0) | 1 (0) | 2 (3) |
| Render-blocking requests | 2 (2) | 1 (1) | 1 (1) | 1 (1) | 1 (1) | 1 (1) |
| Third-party origins | 1 (1) | 1 (1) | 1 (1) | 1 (1) | 1 (1) | 1 (1) |
| Total bytes (KB) | 790 (717) | 540 (456) | 600 (512) | 630 (535) | 1,300 (1,137) | 640 (608) |
| LCP (ms) | 4,300 (3,847) | 4,300 (3,772) | 4,550 (4,025) | 4,450 (3,947) | 5,800 (5,138) | 4,700 (3,616) |
| TBT (ms) | 300 (105) | 900 (586) | 1,000 (637) | 400 (158) | 550 (304) | 250 (67) |
| CLS | 0.01 (0) | 0.01 (0) | 0.01 (0) | 0.01 (0) | 0.04 (0.028) | 0.02 (0.011) |
| Performance score, minimum | 76 (83) | 61 (68) | 58 (65) | 75 (82) | 62 (69) | 80 (87) |

The `host_requests` line now means "Site and static host requests": requests to the webapp host and the static hostname together. `origin_requests` ("Requests to the webapp host") and `static_requests` ("Requests to the static hostname") show the split as information without limits. `third_party_origins` excludes the static hostname. The static origin is `BENCH_STATIC_HOST`, or an origin serving `/assets/*.js` scripts whose hostname is the site's hostname or a subdomain of it. The recorded values and limits above are unchanged.

The LCP element per surface, which the budget also checks:

| Surface | LCP element | Source |
| --- | --- | --- |
| Home | The living room photo | A local AVIF, 90 KB, `fetchpriority="high"` |
| Movie, show | The hero backdrop | `image.tmdb.org`, `w780`, 30 to 80 KB, `fetchpriority="high"` |
| Person | The hero backdrop | `image.tmdb.org`, `w780`, 28 KB, `fetchpriority="high"` |
| Discover | The first poster | `image.tmdb.org`, `w342`, `fetchpriority="high"` |
| Share list | The card's title | Text in the card font (Anton), in the server HTML. Since the card fonts are WOFF2 slices, the card's first title image: see [Card fonts on the share list](#card-fonts-on-the-share-list) |

### Margins

- **Bytes:** 5% on scripts, 10% on HTML and total bytes, 25% on images, because the catalog changes the images.
- **Counts:** none on scripts, fonts, blocking requests, and third-party origins. Two on images and host requests.
- **LCP:** 12% to 14%. Runs of one surface differ by 2% to 4%, with two outliers of 20% to 23% in 18 runs. The
  share list page is the exception: its LCP reads either about 3.6 to 3.8 s or about 4.2 to 4.4 s, so its limit
  sits above the higher value.
- **TBT:** the widest margin. One of three runs can double (show: 532, 637, and 1,089 ms).
- **Score:** 7 points below the median. Runs of one surface differ by up to 10 points, with one outlier of 25.

A limit that a change improves for good gets lowered in the same commit.

## Targets and gaps

The targets: LCP 2.5 s, TBT 200 ms, CLS 0.1, and a score of 90. CLS meets its target on every surface. The values
below are from the calibration run.

| Surface | Score | LCP gap | TBT gap | Simulated FCP |
| --- | --- | --- | --- | --- |
| Home | 83, 7 short | 1.35 s | Met | 2.87 s |
| Movie | 68, 22 short | 1.27 s | 386 ms | 3.02 s |
| Show | 65, 25 short | 1.53 s | 437 ms | 2.98 s |
| Person | 82, 8 short | 1.45 s | Met | 2.74 s |
| Discover | 69, 21 short | 2.64 s | 104 ms | 2.93 s |
| Share list | 87, 3 short | 1.12 s | Met | 2.56 s |

What stands between today and the targets, with measured sizes. Times are Lighthouse's, under 4x CPU throttling.

| Gap | Surfaces | Measured size | Ticket |
| --- | --- | --- | --- |
| Style and layout of the first render | All, title pages most | Main-thread time of the document itself (parsing, style, and layout): 1.0 to 1.2 s on home, Discover, and the share list, 1.7 s on person, 1.9 to 2.3 s on title pages (2,401 and 2,783 elements). It's why FCP is 2.6 to 3.0 s everywhere, and FCP is where LCP starts | Proposed, 1 |
| Hydration | Movie, show | React runs for 2.5 s. TBT 586 and 637 ms | Proposed, 2. Carousels: "Render title carousels on the server without a Swiper instance" |
| Scripts that don't run | All | 84 to 138 KB compressed per page by Lighthouse's estimate (0.3 to 0.6 s of LCP): `headless` 35 of 40 KB, `shell` 27 of 50, `remix` 24 of 36, `supabase` 20 of 27, and `motion` 32 of 35 on person pages. By coverage, 31% to 40% of own script bytes run | Proposed, 3 |
| Posters before scrolling | Discover | 26 posters, 730 KB, next to the LCP poster. Lighthouse estimates 543 KB of savings | Proposed, 4 |
| The stylesheet | All | 33 KB compressed, 359 KB raw, about 4,300 rules for all routes. Lighthouse estimates 150 to 450 ms of blocking time | Proposed, 5 |
| Local and oversized images | Home, person, show | Estimated savings: 164 KB on home (a 40 KB provider logo as SVG among them), 136 KB on person, 89 KB on show | Proposed, 6 |
| Card fonts | Share list | Anton as a 53 KB TTF transfer for the LCP text. 16 card fonts are declared as TTF | Proposed, 7 |
| CPU calibration of the generator | All | 4x on a host with benchmark 1,100: TBT and the score read worse than on Lighthouse's reference | Done: [CPU slowdown of the generator](#cpu-slowdown-of-the-generator) |
| The trailer | Title pages | Nothing loads before a click, after "Load the trailer player on click" | None needed |
| Loader data in the HTML | Title pages | 46 to 52 KB of compressed HTML | "Stop the JSON round trip of loader data" |

## Proposed tickets

1. **Skip the layout of title page sections below the fold.** A title page lays out 2,401 to 2,783 elements before
   its first paint, and the document's parsing, style, and layout cost 1.9 to 2.3 s under Lighthouse's throttling. Give the sections below the hero
   `content-visibility: auto` with a reserved size, or render them after the first paint. Done when the simulated FCP
   of the movie and show page is under 2.2 s with CLS still 0, and the budget's LCP lines are lowered to match.
2. **Decide how title pages hydrate less.** React needs 2.5 s to hydrate a title page, and TBT is 586 to 637 ms.
   Compare hydrating sections when they scroll into view, server-only sections, and less markup. Done when the
   owner has picked one and a task exists with a TBT limit under 300 ms for both title pages.
3. **Load the sign-in client, the dialogs, and the animation library on first use.** Per page, 84 to 138 KB of
   compressed script doesn't run before the page is interactive. Load the Supabase client and the dialog library when
   a visitor opens something that needs them, and keep `motion` off the person page. Done when script bytes are under
   240 KB on title pages, sign-in still works, and the budget's script lines are lowered.
4. **Load only the first screen of posters on Discover.** Discover loads 26 posters (730 KB) before scrolling,
   and its LCP is 5.1 s. Check the `sizes` values against the rendered widths, and keep lazy posters out of the
   first load. Done when image bytes before scrolling are under 350 KB and Discover's LCP is under 4.0 s.
5. **Cut the stylesheet to the rules that pages use.** The one blocking stylesheet has about 4,300 rules (359 KB
   raw, 33 KB compressed). Find what the safelists and the prototype routes add, and remove it. Done when the
   stylesheet is under 22 KB compressed and screenshots of the landing surfaces are unchanged.
6. **Shrink the remaining local images.** Lighthouse estimates 164 KB of image savings on home, 136 KB on person
   pages, and 89 KB on the show page. Done when its estimate is under 30 KB on each landing surface and the
   budget's image lines are lowered.
7. **Serve the share card fonts as WOFF2.** The share list page's LCP element is the card title in Anton, which
   arrives as a 53 KB TTF transfer. Done when the browser loads card fonts as WOFF2 subsets, the card looks the same
   in the browser and in the image, and the share list's total bytes are under 560 KB.
8. **Calibrate Lighthouse's CPU slowdown for the generator.** (Done on October 7, 2026.) worker3's CPU benchmark is about 1,100, below the
   1,500 to 2,000 that Lighthouse's 4x is made for. Pick the multiplier from Lighthouse's calibration guidance,
   record how the six surfaces shift, and reset the budget's time lines. Done when the multiplier is a documented
   setting and the budget passes with it.

## First run

Run `20261004T171747Z-lighthouse-budget-first-2` on production at `78d91b1e`, with the brand font on every page: 90
of 90 lines pass.

| Surface | Result | Score | LCP | TBT | CLS | Requests to the host | Fonts | Total bytes | Observed FCP |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Home | Pass | 83 | 3,831 ms | 92 ms | 0 | 37 | 2 | 717 KB | 471 ms |
| Movie | Pass | 67 | 3,856 ms | 614 ms | 0 | 34 | 1 | 487 KB | 482 ms |
| Show | Pass | 63 | 4,157 ms | 597 ms | 0 | 34 | 1 | 543 KB | 589 ms |
| Person | Pass | 80 | 4,070 ms | 186 ms | 0 | 28 | 1 | 568 KB | 493 ms |
| Discover | Pass | 70 | 4,976 ms | 292 ms | 0.028 | 39 | 1 | 1,170 KB | 440 ms |
| Share list | Pass | 85 | 3,838 ms | 48 ms | 0.010 | 26 | 2 | 572 KB | 413 ms |

Against the calibration run from before the brand font change, LCP is 0.08 to 0.13 s later on the movie, show, and
person page, and the score is 1 to 2 points lower: the font's 34 KB download next to the LCP image. Home and
Discover didn't move, and CLS is the same on every surface.

### A disturbed run

The run before it, `20261004T170726Z-lighthouse-budget-first`, failed on home, movie, and the share list, on time
lines only. Another job ran on the generator from about 17:08 to 17:11 UTC: the load average was above 2, the CPU
benchmark fell to 972 to 1,049, and the observed FCP rose to 1.07 s. The movie page's TBT read 946, 2,116, and
5,136 ms in its three runs, and home went from a score of 84 in its first run to 63 in its second. Every byte and
request line passed. The share list's LCP of 4,153 ms was above the first limit of 4,100 ms without a disturbance:
that limit was too tight and is now 4,700 ms.

A run whose header lines show a CPU benchmark under 1,050 or an observed FCP near one second is disturbed. Repeat it.

## Skipped sections on title pages

Ticket "Skip the layout of title page sections below the fold". The sections under the fingerprint have
`content-visibility: auto` on a document load, with a reserved height each.

### How it was measured

The lane's build ran as a container on the generator, next to Lighthouse, before the merge:

- The image of `origin/main`, with each build's `build/` directory mounted over it. A throwaway single-node Valkey
  with the title snapshot copied in. Production Crate and Qdrant, read only.
- A TLS proxy in front that answers HTTP/2 and passes Brotli through, as production's proxy does. Lighthouse over
  plain HTTP reads different numbers: Chromium doesn't ask for Brotli there, and Lighthouse's simulation of HTTP/1.1
  differs.
- `./bench.sh budget` with `BENCH_TARGET_URL` on the proxy and `LH_EXTRA_CHROME_FLAGS=--ignore-certificate-errors`.

The baseline build in this setup reads like production: the movie page scores 68 with an LCP of 3,977 ms there, and
68 with 3,850 ms on production on the same day.

### Result

Median of 3 runs each, same setup:

| Surface | Style and layout | Observed FCP | Simulated FCP | LCP | TBT | Score |
| --- | --- | --- | --- | --- | --- | --- |
| Movie | 1,719 to 1,430 ms | 583 to 479 ms | 3,077 to 3,050 ms | 3,977 to 3,948 ms | 539 to 412 ms | 68 to 71 |
| Show | 2,152 to 1,411 ms | 667 to 458 ms | 2,902 to 2,887 ms | 4,090 to 4,093 ms | 985 to 578 ms | 60 to 68 |

- A phone lays out 7 or 8 sections less before its first paint. Lighthouse's time for style and layout falls by 17%
  on the movie page and by 34% on the show page, and the first paint it observes comes 100 to 200 ms earlier.
- **The simulated FCP didn't move, and the ticket's 2.2 s isn't reached.** The cause is in the next section.
- CLS stays 0. Every byte and request line is the same, so no budget line changes with this ticket.

### What sets the simulated FCP

Lighthouse's simulation counts a request as render-blocking when it has a high priority and finished before the
observed first paint. Remix preloads a page's scripts with `<link rel="modulepreload">`, which Chromium fetches at
high priority. On the generator, they arrive within 100 ms, before the first paint. The simulation therefore puts
all 300 KB of script in front of the first paint, on a 1.6 Mbit/s connection: that is the 2.6 to 3.0 s that every
surface shows, whatever its layout costs.

An experiment confirms it. With `fetchpriority="low"` added to the script preloads by the test proxy, and nothing
else changed, the simulated FCP falls to 1.4 s:

| Surface | Simulated FCP | LCP | TBT | Score |
| --- | --- | --- | --- | --- |
| Home | 3,033 to 1,377 ms | 3,858 to 3,861 ms | 124 to 713 ms | 81 to 71 |
| Movie | 3,050 to 1,452 ms | 3,948 to 3,953 ms | 412 to 921 ms | 71 to 66 |
| Show | 2,887 to 1,397 ms | 4,093 to 4,247 ms | 578 to 997 ms | 68 to 64 |

It isn't shipped: LCP doesn't move, and TBT and the score get worse, because the simulation then counts hydration
after the first paint. Fewer script bytes lower the simulated FCP without that cost, which is what the ticket "Load
the sign-in client, the dialogs, and the animation library on first use" does.

### Checks

- **Layout:** after scrolling to the bottom, every element's box is the same as before the change, on 12 title pages
  at 412, 768, 1,024, and 1,440 px (titles without a poster, backdrop, cast, trailer, or streaming offers, and shows
  with 22 and 38 seasons). Screenshots differ only in the antialiasing of text inside a skipped section.
- **CLS while scrolling to the bottom:** the same as before on every page (0 on phones).
- **Section links** land on the same pixel as before in Chromium, WebKit, and Firefox, on phones and desktops.
- **A URL with a section hash** lands on the section in Chromium and Firefox. Before the change, it ended above it.
  In WebKit on production it still ends above the section: content that arrives later moves the page, and WebKit
  doesn't keep the scroll position anchored.
- **In-page search** finds text in a skipped section and scrolls to it in WebKit and Firefox (`window.find`). In
  headless Chromium, `window.find` finds nothing with or without the change, so Chromium is unchecked.
- **Reserved heights:** exact for the cast, crew, and sequels sections, and within 8 px for related titles and the
  episode grid (68 px on a title with few related titles). The media, about, and questions sections are off by up to
  25, 170, and 255 px. A wrong height moves nothing a visitor sees: a section gets its real height while it is still
  more than a screen away.

## Posters on Discover

Ticket "Load only the first screen of posters on Discover".

- **Cause:** Chromium requests a lazy image up to 3,000 px ahead of the viewport in Lighthouse's browser (1,250 px on
  a real 4G connection). That is ten rows of the grid on a phone: 26 posters.
- **Change:** a card past the first six skips its poster box with `content-visibility: auto`. A skipped box doesn't
  request its image. Chromium lays a box out when it is within one and a half screens, which is 14 posters on
  Lighthouse's phone.
- **`sizes`:** correct as they are. A poster is 167 px wide on Lighthouse's phone, and at its pixel ratio of 1.75 the
  browser requests the 342 px file. The next smaller file is 185 px wide and would be blurred.

Median of 3 runs, same setup as above:

| Line | Before | After |
| --- | --- | --- |
| Images before scrolling | 28 | 16 |
| Image bytes before scrolling | 741 KB | 357 KB |
| Total bytes | 1,167 KB | 783 KB |
| LCP | 5,182 ms | 5,023 ms |
| TBT | 377 ms | 165 ms |
| Score | 67 | 74 |

- **Image bytes are 357 KB, 7 KB above the ticket's 350 KB.** The posters are 346 KB, and two logos make up the
  rest.
- **LCP isn't under 4.0 s.** The simulation gives every image on a connection the same share of it, so the first
  poster arrives with the other 13. Six posters would be needed, and the browser decides the distance at which it
  lays out a skipped box. The way there is a loader of our own that holds a poster back until it is a few hundred
  pixels away, at the price of posters that appear late during fast scrolling.
- The poster box keeps its 2:3 shape while skipped. The grid's rows, the page height, the appended pages while
  scrolling, and CLS are the same as on production (14 wheel steps on a phone and on a desktop).

## Scripts on first use

Ticket "Load the sign-in client, the dialogs, and the animation library on first use".

- **The Supabase client (27 KB)** loads at once for a member, for a URL with a sign-in answer, and on the sign-in
  and sign-up pages. Elsewhere, it loads when the page is interactive.
- **The dialog library (40 KB)** is off every page except Discover, whose filters use its list box. The hub and the
  search dialog load when the page is interactive, and the other dialogs when a visitor reaches for their button.
- **The animation library (35 KB)** is off the person page: the type filter's popover and sheet load on first use.
  Home and Discover still load it.

Median of 3 runs, same setup as above, against the build with the two changes before it:

| Surface | Scripts | Script bytes | Total bytes | Simulated FCP | LCP | TBT | Score |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home | 18 to 16 | 301 to 229 KB | 714 to 643 KB | 2,894 to 2,586 ms | 3,719 to 3,411 ms | 134 to 139 ms | 82 to 86 |
| Movie | 24 to 22 | 300 to 230 KB | 486 to 415 KB | 2,921 to 2,637 ms | 3,870 to 3,491 ms | 446 to 568 ms | 73 to 73 |
| Show | 24 to 22 | 301 to 230 KB | 542 to 471 KB | 3,009 to 2,490 ms | 4,099 to 3,735 ms | 516 to 590 ms | 67 to 70 |
| Person | 20 to 14 | 289 to 172 KB | 566 to 448 KB | 2,743 to 2,123 ms | 4,072 to 3,485 ms | 186 to 213 ms | 78 to 85 |
| Discover | 32 to 32 | 332 to 302 KB | 783 to 753 KB | 3,052 to 2,777 ms | 5,023 to 5,092 ms | 165 to 132 ms | 74 to 75 |
| Share list | 12 to 11 | 252 to 181 KB | 569 to 499 KB | 2,585 to 2,278 ms | 3,859 to 3,778 ms | 89 to 81 ms | 84 to 86 |

- Script bytes on title pages are 230 KB, under the ticket's 240 KB.
- LCP falls by 0.3 to 0.6 s on every surface but Discover and the share list. The simulated FCP falls with it, to
  2.5 to 2.6 s on title pages: still above the 2.2 s of the first ticket.
- TBT on title pages is within the spread of its runs (401 to 713 ms on the movie page).

### Checks

In a local production build, in Chromium, WebKit, and Firefox, on a phone and a desktop viewport:

- No request for the Supabase client or the dialog library before the first interaction. Both arrive after the
  first key press.
- The hub opens, lists its destinations, closes with Escape, and returns the focus to its button. The search dialog
  opens from its button and with Ctrl K, with the focus in its field. The trailer dialog opens with the player and
  closes. The country list opens with its options. The person page's type filter opens as a popover and as a sheet
  at the same place and size, takes the focus, and returns it.
- **Sign-in:** wrong credentials reach Supabase and show "Invalid login credentials". "Sign in with Google" sends
  the browser to Supabase's authorize URL with the right return path. A URL with a sign-in code and a stored code
  verifier starts the code exchange, as before.
- Every element's box is the same as before on 21 pages at four widths.

Not checked: a completed sign-in or sign-up, a member's page (the account menu, sign-out, the password change), and
the rating limit dialog. No member session and no test account were available.

## Production after the three changes

Runs `20261005T002135Z-lighthouse-prod-before` at `c09b526f` and `20261005T005340Z-lighthouse-prod-after` at
`74170b05`, 30 minutes apart, median of 3 runs each. The second run passes 90 of 90 lines of the lowered budget.

| Surface | Score | Simulated FCP | LCP | TBT | CLS | Script bytes | Image bytes | Total bytes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Home | 84 to 85 | 2,882 to 2,571 ms | 3,709 to 3,455 ms | 104 to 148 ms | 0 | 304 to 232 KB | 294 KB | 717 to 645 KB |
| Movie | 68 to 74 | 2,899 to 2,725 ms | 3,850 to 3,550 ms | 560 to 501 ms | 0 | 304 to 234 KB | 68 KB | 490 to 420 KB |
| Show | 67 to 68 | 2,899 to 2,601 ms | 4,089 to 3,781 ms | 584 to 519 ms | 0 | 304 to 234 KB | 121 KB | 546 to 476 KB |
| Person | 80 to 86 | 2,875 to 2,139 ms | 4,075 to 3,460 ms | 159 to 197 ms | 0 | 293 to 175 KB | 179 KB | 569 to 451 KB |
| Discover | 70 to 76 | 3,033 to 2,788 ms | 5,200 to 4,896 ms | 280 to 194 ms | 0.028 | 337 to 307 KB | 751 to 388 KB | 1,182 to 786 KB |
| Share list | 81 to 85 | 2,561 to 2,418 ms | 4,430 to 3,843 ms | 48 to 48 ms | 0.010 | 254 to 184 KB | 322 to 174 KB | 719 to 502 KB |

- Against the tickets: script bytes on title pages are 234 KB (under 240 KB). The simulated FCP of the movie and
  show page is 2.7 and 2.6 s (not under 2.2 s). Discover's image bytes are 388 KB and its LCP is 4.9 s (not under
  350 KB and 4.0 s).
- **The image host answers the same URL with files of different sizes.** The share list's 31 images were 322 KB in
  the first run and 174 KB in the second, with the same URLs and no change to the page. Discover's 14 posters were
  346 KB on the test container and 377 KB on production. The first run failed the share list's image and total
  lines for that reason. A failed image line needs a second run before it counts.

## The stylesheet and local images

Tickets "Cut the stylesheet to the rules that pages use" and "Shrink the remaining local images". These numbers are
from a production build on the development machine, not from Lighthouse. The Lighthouse run and the budget lines
are still open.

### The stylesheet

| Line | Before | After |
| --- | --- | --- |
| Raw | 460,087 bytes | 355,554 bytes |
| Brotli | 39,634 bytes | 31,205 bytes |
| Rules | 4,810 | 3,547 |
| Utility classes | 3,967 | 2,873 |

The sheet had grown since the calibration run (359 KB raw, 33 KB compressed), because the prototypes moved to
`main`.

- **Prototypes: 6.4 KB less, compressed.** Tailwind read the files of the prototypes that a production build leaves
  out, which added 1,093 classes. A production build now tells Tailwind not to read them (`PROTOTYPES` in
  `vite.config.js`). A development build still reads them. The build stops when a module of the build is one of
  those files.
- **Swiper's icon font: 1.6 KB less.** Swiper's stylesheet embeds a font for its own arrow buttons, and every
  carousel here brings its own buttons. The build stops when app code uses Swiper's arrow classes.
- **Two unused blocks: 0.4 KB less.** The trope text rules moved next to their component, which no route renders,
  and the `animate-shimmer` rule had no user.
- **The new sheet is the old sheet with rules taken out.** Every declaration of the new sheet is in the old one,
  and declarations of the same property keep their order.

The ticket's 22 KB isn't reached. What is left has no single large part: 1,841 plain utilities (10.9 KB of the
compressed sheet), the color variables (2.5 KB), the `color-mix` variants of colors with opacity (2.3 KB),
gradients (2.1 KB), hover variants (1.7 KB), and shadows and rings (1.6 KB). Taking a whole feature's files out of
the scan saves about 1 KB each. Getting further needs one of these decisions: delete the 74 app files outside the
prototypes that no bundle of the build contains (1.0 KB), drop the `color-mix` variants, or accept a second
stylesheet for routes outside the landing surfaces, which changes the order of utilities and adds a request.

### Local images

Transfer bytes of the local images that a first page view on a phone requests:

| Surface | Before | After |
| --- | --- | --- |
| Home | 165,540 | 133,009 |
| Movie, show | 23,807 | 11,349 |
| Person | 15,434 | 10,379 |
| Share list | 1,749 | 1,749 |

- **The Disney+ key of the Remote: 41.0 to 9.1 KB.** The SVG was a wrapper around a 589 x 320 PNG. The Remote uses it
  as a mask about 21 px high, so it now gets the image's alpha channel at 160 px. The "How it works" page gets the
  same pixels as a lossless WebP.
- **Lossless re-encodes:** the IMDb logo (6.5 to 3.5 KB) and the GoodWatch score logo (9.5 to 4.4 KB) as WebP, with
  the same pixels.
- **Metadata removed, image data untouched:** the Metacritic icon carried 4.4 KB of XMP, EXIF, and an sRGB profile
  around 1.7 KB of image (6.1 to 1.7 KB). The two 96 px rating logos lose their sRGB profile.
- **SVG cleanup:** the Prime Video logo on the Remote (3.2 to 2.6 KB compressed) and the JustWatch logo in the
  footer (4.9 to 2.1 KB). The footer isn't in the table: its images are lazy.
- **Not inlined on purpose.** Vite inlines a file under 4 KB as a data URL. The smaller files are imported with
  `?no-inline`, so the HTML keeps its size: the score logo is on a title page about 25 times.

Left as they are: the room photo and the hand (re-encoding a lossy file again would show), and files that sit
just above the 4 KB inline limit and repeat in the HTML (the header logo, the poster placeholder).

Lighthouse's estimates for the person and the show page are mostly TMDB images, which these tickets don't touch.
The person photo is requested as `h632` (55 KB) for a 120 px slot, because TMDB's profile steps jump from 185 to
421 px.

## Card fonts on the share list

Ticket "Serve the share list card's fonts to the browser as WOFF2 subsets". These numbers are from production
builds on the development machine with the benchmark's share list, not from the generator. The time lines of the
budget are still open.

A page now loads each card font as WOFF2 slices (`latin`, `latin-ext`, and `rest` for everything else the TTF
file has) and only the slices whose characters the card shows. The image renderer keeps reading the TTF files.
The share list page declares only its design's fonts and preloads the font of the card's title. Gabarito's Latin
characters come from the brand font's files. `scripts/subset-share-card-fonts.py` in the webapp builds the files.

| Line | Before | After |
| --- | --- | --- |
| Anton, the title's font | 54,647 bytes (TTF with Brotli) | 11,329 bytes (`latin`) |
| Font bytes of the page | 89,139 | 45,821 |
| Font requests | 2 | 2 |
| HTML | 23,197 bytes | 23,662 bytes |
| Scripts | 423,721 bytes | 425,838 bytes |
| Total bytes | 762,271 | 721,538 |
| CLS | 0.0104 | 0 |

The values are medians of 5 Lighthouse runs. The local build requests more scripts than production does, so
only the differences carry over: 40.7 KB less in total. The page's rules for the fonts and their fallback fonts
add 0.5 KB to the HTML and 2.1 KB to the script that holds them.

- **The title was the LCP element only in its fallback font.** The designs name one font per element and no
  fallback, so a title whose font hadn't arrived showed in the browser's default serif font. That text is wider
  than Anton: 34,968 px² against 28,469 px² on a phone. The card's first title image covers 30,824 px². A run
  whose first paint came before Anton reported the title, with a shift of 0.010 when Anton arrived. A run whose
  first paint came after Anton reported the image. This is why the share list's LCP read either 3.6 to 3.8 s or
  4.2 to 4.4 s. Of 5 local runs before the change, 3 reported the title (2.8 to 3.2 s) and 2 the image (3.7 and
  5.4 s).
- **The LCP element is now the image, in every run.** The title shows in Anton from the first paint, or in a
  local font of Anton's width. Local LCP: 3.0 to 4.2 s, median 3.5 s (before: median 3.2 s). The simulated FCP
  fell from 2.76 to 2.48 s. The budget's LCP element for the share list is the image now, as on title pages.
- **The LCP no longer depends on a font.** What is left between the first paint and the LCP is the image from
  `image.tmdb.org`, which already has `fetchpriority="high"`.
- **No shift when a font arrives late.** With every font held back for 1.5 s, CLS is 0.001 (before: 0.0105). Each
  card font has a local stand-in with its width, ascent, and descent.

## CPU slowdown of the generator

Ticket "Calibrate Lighthouse's CPU slowdown for the generator". Since October 7, 2026, `./bench.sh lighthouse` and
`./bench.sh budget` run with a CPU slowdown of 2.7 (`LH_CPU_SLOWDOWN`), where Lighthouse's own default is 4.

### Method

Lighthouse's simulation multiplies the main-thread times that it observed on the host by the slowdown. Its guidance
(`docs/throttling.md` in Lighthouse 13.5.0) says to pick the slowdown from the host's CPU benchmark, and names a
calculator for it. The calculator's formula, read from its source:

| CPU benchmark | Slowdown | Range that the calculator states |
| --- | --- | --- |
| 1,300 and above | `3 + (benchmark - 1300) / 233` | At least 0.75 either way |
| 800 to 1,300 | `2 + (benchmark - 800) / 500` | 0.75 either way |
| 150 to 800 | `1 + (benchmark - 150) / 650` | 0.25 either way |

By this formula, the default of 4 fits a benchmark of 1,533. The guidance's table says the same more roughly: a
"low-end desktop" (1,000 to 1,500) needs 2x for a mid-tier phone, within a range of 1x to 5x.

No phone and no host of Lighthouse's reference class was measured. The calibration is the measured CPU benchmark
of the generator put through Lighthouse's own formula, and runs that show what the result does to each surface.

### The generator's CPU benchmark

| Runs | Reports | Median | Spread |
| --- | --- | --- | --- |
| Seven runs of October 6 and 7, 2026 (other tickets) | 158 | 1,176 (run medians 1,113 to 1,205) | 809 to 1,329 |
| The calibration runs of October 7, 2026, 17:51 to 19:31 UTC | 162 | 1,188 (mean 1,175) | 861 to 1,326, with 80% between 1,083 and 1,251 |

A Windmill worker shares the host, which is where the low readings come from. The formula gives 2.75 for 1,176
and 2.78 for 1,188. The setting is 2.7: the limits below were measured with it, and the difference to 2.8 is 4% of
CPU time, far inside the calculator's own range and below the spread between runs.

### How the six surfaces shift

Production at `b038a381` over the public path, on the generator, all on October 7, 2026 between 18:08 and 19:31
UTC. Each cell holds the medians of two runs of five reports, one of them before and one after the 2.7 runs.

| Surface | Score at 4 | Score at 2.7 | TBT at 4 | TBT at 2.7 | LCP at 4 | LCP at 2.7 |
| --- | --- | --- | --- | --- | --- | --- |
| Home | 86, 85 | 88, 88 | 125, 150 ms | 55, 53 ms | 3,464, 3,389 ms | 3,387, 3,396 ms |
| Movie | 81, 80 | 85, 85 | 282, 319 ms | 165, 162 ms | 3,466, 3,478 ms | 3,479, 3,474 ms |
| Show | 78, 79 | 83, 83 | 272, 302 ms | 157, 169 ms | 3,832, 3,783 ms | 3,838, 3,839 ms |
| Person | 87, 87 | 90, 90 | 158, 161 ms | 72, 106 ms | 3,389, 3,394 ms | 3,325, 3,324 ms |
| Discover | 77, 76 | 77, 77 | 147, 188 ms | 67, 96 ms | 4,567, 4,775 ms | 4,905, 4,903 ms |
| Share list | 88, 88 | 88, 89 | 74, 65 ms | 19, 17 ms | 3,534, 3,552 ms | 3,540, 3,541 ms |

- **TBT falls by 40% to 75%,** more than the slowdown's 33%, because TBT counts only the part of a task above
  50 ms. Every surface is now under the 200 ms target.
- **The score rises by 4 to 5 points on title pages, 2 to 3 on home and person pages, and 0 to 1 on Discover and
  the share list,** whose scores are held by LCP.
- **LCP doesn't move** (under 1% on five surfaces, 2% earlier on the person page). It is set by the simulated
  connection, not by the CPU. Discover's LCP reads either about 4.6 or about 4.9 s at both settings.
- Bytes, requests, and CLS are the same at both settings.

The ends of the calculator's range, one run of three reports each:

| Surface | Score at 2.0 | Score at 3.5 | TBT at 2.0 | TBT at 3.5 |
| --- | --- | --- | --- | --- |
| Home | 88 | 87 | 27 ms | 119 ms |
| Movie | 87 | 83 | 116 ms | 219 ms |
| Show | 84 | 79 | 121 ms | 294 ms |
| Person | 90 | 88 | 33 ms | 145 ms |
| Discover | 78 | 75 | 52 ms | 119 ms |
| Share list | 88 | 88 | 4 ms | 55 ms |

So the calculator's uncertainty is worth 4 to 5 score points on title pages, and decides whether their TBT reads
as under or over the 200 ms target. A measurement on a real mid-tier phone would settle it.

### What it does to the recorded lines

- **Not comparable across October 7, 2026:** LCP, TBT, the score, and every other simulated time (FCP, Speed
  Index, main-thread time) of a run before that date, against a run after it. That includes every table above
  this section, the tables in the benchmark README's samples, and the scores quoted in the map's decisions. For a
  before and after comparison across the date, run once more with `LH_CPU_SLOWDOWN=4`.
- **Still comparable:** bytes, requests, counts, the LCP element, CLS, and the observed FCP.
- **A guard in the check:** the budget file names its slowdown (`cpu_slowdown`). `./bench.sh budget` fails the LCP,
  TBT, and score lines of a run that used another one, and says so, instead of comparing two scales.
- **The targets** (LCP 2.5 s, TBT 200 ms, CLS 0.1, score 90) are unchanged. The gaps of "Targets and gaps" above
  are from the old setting: at 2.7, TBT meets its target on every surface, and LCP is the remaining gap.
- **The tap test keeps a slowdown of 4.** It slows the real CPU and has its own baseline of October 6, 2026.

The budget's limits, reset from the two 2.7 runs above:

| Line | Home | Movie | Show | Person | Discover | Share list |
| --- | --- | --- | --- | --- | --- | --- |
| TBT, before (ms) | 300 | 900 | 1,000 | 400 | 300 | 250 |
| TBT, now (ms) | 150 | 350 | 350 | 250 | 200 | 100 |
| Score, before | 79 | 66 | 63 | 78 | 68 | 84 |
| Score, now | 81 | 78 | 76 | 83 | 70 | 84 |
| LCP, unchanged (ms) | 3,850 | 3,950 | 4,200 | 3,950 | 5,800 | 3,900 |

- **TBT:** twice the higher of the two medians, rounded up to 50 ms, and at least 100 ms. The old limits had also
  become loose: the title pages' TBT at 4x was about 300 ms on this build against limits of 900 and 1,000 ms.
- **Score:** 7 points under the median. The share list keeps its 84.
- **LCP:** unchanged, because it didn't move.

Run `20261007T193155Z-lighthouse-calibrated` with the default settings (three reports per surface, 19:31 to 19:40 UTC) passes
90 of 90 lines of the new limits: scores 88, 84, 82, 90, 77, and 88, and TBT 50, 162, 173, 79, 62, and 14 ms.

## The poster on the title page's banner

The title overview of October 9, 2026 ([what it is](../implementation/title-overview.md)) shows the poster on a
phone, where the old hero showed it from 768 px up only. That is one more image in a phone's first view of a movie
or a show: 72 CSS pixels wide, for which a phone asks the `w154` file. It measures 13,584 bytes for the budget's
movie and 13,464 bytes for its show.

The limits of both surfaces are raised by that in the same commit, by arithmetic and not from a run:

| Line | Movie, before | Movie, now | Show, before | Show, now |
| --- | --- | --- | --- | --- |
| `image_count` | 12 | 13 | 10 | 11 |
| `image_bytes` | 88,064 | 102,400 | 155,648 | 169,984 |
| `total_bytes` | 468,992 | 483,328 | 531,456 | 545,792 |

Nothing else was raised. Measured on the build: the first view's scripts of a movie page grow by 2,976 bytes (640
bytes Brotli), which is 0.3% and inside the margin of `script_bytes`; the stylesheet by 16 bytes Brotli; the score
picker and the full-screen poster load on first use and are in no first view. The backdrop stays the largest
image, and its `src` still names the `w780` file that `lcp_element` looks for.

`./bench.sh budget` measures the deployed site, so it could not be run on this change before it was deployed. Run
it after the deploy, and set the three lines from the measured values and the usual margins.

## Limits with the static hostname

Since October 9, 2026, pages name the static hostname for their files (see
[The static hostname and the fallback to the origin](../static-assets.md)). The budget's LCP, score, and script
byte lines failed after the switch, and the owner decided to keep the static hostname and to set those limits again.

What changed in the measurement, not in what a visitor on a fast connection sees:

- **Observed first paint is unchanged:** 430 to 650 ms on every surface, before and after the switch.
- **Simulated LCP is 0.5 to 2 s higher, and it has two levels.** The simulation adds each host's measured latency.
  The generator stands next to the site (1 ms) and measures 0 to 9 ms or 19 to 36 ms to the static hostname. Runs
  with the low reading are 1.1 to 1.5 s faster than runs with the high one.
- **Most of the difference stays with that latency taken out.** Three runs of the movie page with every host's
  extra latency fixed at 0 (`--precomputed-lantern-data-path`) read a first paint of 3.96 s, against 2.59 s before
  the switch. The scripts are fetched at High priority from a host whose connection starts cold in the simulation.
  That the simulation ignores the `preconnect` hint and counts those scripts for first paint is a reading of the
  reports, not verified in Lighthouse's code.
- **Script bytes grow by about 380 bytes of response headers per file** (744 against 364 bytes, uncompressed).

The limits, set from runs `20261009T183910Z-lighthouse-static-limits-a` and `20261009T184812Z-lighthouse-static-limits-b`
(three reports per surface each, 18:39 to 18:57 UTC). The folders of those two runs weren't kept. A later run with
the same build that is kept, `20261009T190904Z-lighthouse-static-limits-check`, reads the same levels:

| Line | Home | Movie | Show | Person | Discover | Share list |
| --- | --- | --- | --- | --- | --- | --- |
| LCP, before (ms) | 3,850 | 3,950 | 4,200 | 3,950 | 5,800 | 3,900 |
| LCP medians of the two runs (ms) | 5,377 and 5,292 | 5,272 and 5,177 | 5,542 and 5,449 | 4,154 and 4,119 | 6,397 and 5,684 | 4,322 and 4,019 |
| LCP, now (ms) | 6,050 | 5,900 | 6,250 | 4,700 | 7,200 | 4,900 |
| Score, before | 81 | 78 | 76 | 83 | 70 | 84 |
| Score medians of the two runs | 70 and 71 | 68 and 68 | 65 and 67 | 79 and 79 | 63 and 67 | 78 and 82 |
| Score, now | 63 | 61 | 58 | 72 | 56 | 71 |
| Script bytes, before (KB) | 241 | 242 | 242 | 181 | 317 | 191 |
| Script bytes, measured (KB) | 243.8 | 247.5 | 247.7 | 183.8 | 323.3 | 194.5 |
| Script bytes, now (KB) | 256 | 260 | 261 | 193 | 340 | 205 |

- **LCP:** 12% above the higher median, which is the level with the high latency reading. A regression that is
  smaller than the gap between the two levels can pass when a run reads the low level.
- **Score:** 7 points under the lower median.
- **Script bytes:** 5% above the higher measured value.
- **Home, total bytes:** raised from 707 to 750 KB. The first run read 725 KB with 364 KB of images, which is
  inside the image limit of 370 KB. The old total didn't leave room for the image limit.

Both runs pass every line of the new limits.

Not measured: what the second host costs a visitor on a slow connection. An estimate is up to three round trips
for the stylesheet's connection, less what the `preconnect` hint saves. A comparison with applied throttling needs
production in `origin` mode for a few minutes.

## The titles below the start page's room

Since October 10, 2026 the start page has a section below the living room: 16 titles with their posters and
the 12 hubs, as links in the server HTML ([issue 352](https://github.com/alp82/goodwatch-monorepo/issues/352)). The
page doesn't scroll until the visitor has gone below once, so the budget's visitor never sees the section. It still
costs that visitor two things:

- **HTML.** The section and its loader data add 1,620 bytes Brotli (1,772 gzip, 8,757 uncompressed). That is the
  difference between the same dev server response with and without the change. The hidden block of seven hub links
  that the section replaces is gone from the page and already counted in it.
- **Posters.** Each poster is an `<img loading="lazy">` 46 CSS pixels wide, in the HTML. The browser decides when a
  lazy image loads: Chromium starts it when it is within 1,250 px of the window on a fast connection. On
  Lighthouse's phone (412 x 823) that is 12 of the 16 posters, as the `w92` file, 53,960 bytes together. Measured
  with headless Chromium at that window size; the same count on today's production page is 18 images and 293,289
  bytes.

There is no way to hold the posters back that leaves them visible to a renderer that doesn't press the lip: hiding
them, or the section, until the visitor is below would hide them from a crawler too. So they are counted.

The home limits are raised in the same commit, by arithmetic and not from a run:

| Line | Before | Now | How |
| --- | --- | --- | --- |
| `html_bytes` | 18,944 | 20,480 | 16,677 on production today plus 1,620, plus the 10% margin, rounded up to 512 |
| `image_count` | 20 | 32 | 18 today plus 12 posters, plus the same margin of 2 |

Nothing else was raised. The start page loads the same 16 script files as before (compared by name against the
production page). `image_bytes` goes to about 347 KB of its 378,880 and `total_bytes` grows by about 56 KB: both
still pass by this arithmetic, with less margin than their rule gives them. Run `./bench.sh budget` after the
deploy and set the two byte lines from the measured values if they need it.

### The image count after the deploy

The first budget run with the section counted 32 images, the limit itself. One Lighthouse run against production
on October 11, 2026, with the flags of `lighthouse/run.sh`, shows which:

| Images | Count |
| --- | --- |
| The room: logo, photo, hand, two service marks | 5 |
| The TV screen: one backdrop, six posters | 7 |
| The section's posters | 16 |
| The footer's avatars | 4 |

- **All 16 posters load, not 12.** Lighthouse's browser starts a lazy image 3,000 px ahead of the window (see
  [Posters on Discover](#posters-on-discover)), and the whole list is within that. The 1,250 px above is the
  distance on a real 4G connection.
- **The footer's avatars are within the same distance.** They were four SVG files. They are now one file with the
  four side by side, and each avatar shows its part of it: one request. The count is 29, three under the limit.
  The dev server's count went from 34 to 31 (it sends two small images that the build inlines).
- **The limit stays 32.** No layout keeps a poster further than 3,000 px from a phone's window while the list is
  right under the room.
- **Not done:** the six titles on the TV screen are also the list's first six, as `w185` on the TV and `w92` in the
  list. One file for both would save six requests and tie the list's `srcset` to what the TV shows at each window
  size.

## The start page's new TV

The new TV replaced the old one on the start page (slice 13 of `docs/implementation/tv-screen-revamp`). One line
of the home changed, and no limit:

- **`lcp_element` takes either of our own photos**, the room (`/assets/room-phone-`) or the phone's hand
  (`/assets/hand-`). On Lighthouse's phone with the Remote in the hand, the hand photo is the room's largest picture
  (3 of 3 runs against a local production build). The owner's decision: the line's point is that a TMDB picture is
  never the LCP, and either photo is ours. `contains` in `budget.json` takes a list for this; any of its texts will
  do (`scripts/budget.mjs`, `lcpMatches`).
- The pool request is no longer on the first view: the TV asks for it at the first interaction. A captured page view
  of home has none, and page views of home from before the new TV are not comparable with later ones.

The local numbers, both sides on the same machine, are in
[the slice's notes](../implementation/tv-screen-revamp/switch/README.md). Production is measured after the merge.

## Limits lowered after the new TV, the flags and the old search journey

Decided by the owner on October 14, 2026: the lines that improved for good are lowered, as the rule above asks.
Three changes did it, all on production by 13:03 UTC: the new TV on the start page (slice 13), the removal of the
`REC_*` flags (slice 15: the old header, the old Discover page and their code left the first views), and the
removal of the old search journey (about 4 KB of script on every page).

Measured on production on October 14, 2026 with `./bench.sh budget` (three reports per surface, median), in three
runs: `affbd99d` at 12:43 UTC and two on `1c3129f0` at 13:03 and 13:12 UTC. The generator's CPU benchmark was
1,177 to 1,280. The margins are those of [Margins](#margins), applied to the worst median of the three runs, and no
limit is below any run:

- **Bytes:** 5% on scripts, 25% on images. **Counts:** two on host requests and images, none on scripts.
- **LCP:** 13%, rounded up to 50 ms. **TBT:** twice the worst median, rounded up to 50 ms, at least 100 ms.
- **Score:** 7 points under the worst median.
- **A line is lowered only when the new limit is at least 5% under the old one.** No limit is raised here.

| Surface | Line | Before | Now | Worst median of the three runs |
| --- | --- | --- | --- | --- |
| Home | Site and static host requests | 37 | 24 | 22 |
| Home | Scripts | 16 | 11 | 11 |
| Home | Script bytes | 262,144 | 202,752 | 192,965 |
| Home | Images before scrolling | 32 | 28 | 26 |
| Home | Font requests | 2 | 1 | 1 |
| Home | LCP (ms) | 6,050 | 5,200 | 4,559 |
| Home | Performance score, minimum | 63 | 70 | 77 |
| Movie | Scripts | 22 | 20 | 20 |
| Movie | Image bytes before scrolling | 102,400 | 94,208 | 75,137 |
| Movie | TBT (ms) | 200 | 150 | 57 |
| Movie | Performance score, minimum | 61 | 63 | 70 |
| Show | Scripts | 22 | 20 | 20 |
| Show | Image bytes before scrolling | 169,984 | 153,088 | 122,141 |
| Show | TBT (ms) | 200 | 150 | 65 |
| Show | Performance score, minimum | 58 | 62 | 69 |
| Person | Scripts | 14 | 13 | 13 |
| Person | TBT (ms) | 250 | 200 | 98 |
| Person | Performance score, minimum | 72 | 73 | 80 |
| Discover | Site and static host requests | 41 | 30 | 28 |
| Discover | Scripts | 31 | 20 | 20 |
| Discover | Script bytes | 348,160 | 265,216 | 252,573 |
| Discover | LCP (ms) | 7,200 | 5,650 | 4,995 |
| Discover | Performance score, minimum | 56 | 65 | 72 |
| Share list | Site and static host requests | 27 | 24 | 22 |
| Share list | Images before scrolling | 33 | 30 | 28 |
| Share list | Performance score, minimum | 71 | 72 | 79 |

**What stays, and why:**

- **HTML:** the server's HTML moves with the start titles (the start page read 18.4 to 19.6 KB in four runs), so the
  few percent of headroom stay.
- **Home and Discover image and total bytes:** single reports read 372 KB and 776 KB of images against medians of
  241 KB and 367 KB, because the posters change with the catalog. The median absorbs one such report, not two.
- **Discover's CLS of 0.04:** 4 of 12 reports across four runs shifted by 0.028 (and in the run that checked these limits two of three did, so the median was 0.028) and the other 8 by 0. With the limit at 0.01 that run would have failed.
- **Script bytes, total bytes and LCP of the title pages, and the share list's LCP:** the new limit would be less
  than 5% under the old one.

Run `20261014T132428Z-lighthouse-after-tightened-limits` on `1c3129f0` (13:24 UTC, three reports per surface) passes every line against these limits, 90 of 90.
The lowered lines in it:

| Surface | Line | Limit now | Measured median | Result |
| --- | --- | --- | --- | --- |
| Home | host_requests | 24 | 22 | pass |
| Home | script_count | 11 | 11 | pass |
| Home | script_bytes | 202,752 | 189,155 | pass |
| Home | image_count | 28 | 26 | pass |
| Home | font_requests | 1 | 1 | pass |
| Home | lcp_ms | 5,200 | 4,415.746 | pass |
| Home | score | 70 | 78 | pass |
| Movie | script_count | 20 | 20 | pass |
| Movie | image_bytes | 94,208 | 75,127 | pass |
| Movie | tbt_ms | 150 | 43.5 | pass |
| Movie | score | 63 | 72 | pass |
| Show | script_count | 20 | 20 | pass |
| Show | image_bytes | 153,088 | 122,126 | pass |
| Show | tbt_ms | 150 | 47.5 | pass |
| Show | score | 62 | 71 | pass |
| Person | script_count | 13 | 13 | pass |
| Person | tbt_ms | 200 | 66 | pass |
| Person | score | 73 | 81 | pass |
| Discover | host_requests | 30 | 28 | pass |
| Discover | script_count | 20 | 20 | pass |
| Discover | script_bytes | 265,216 | 248,907 | pass |
| Discover | lcp_ms | 5,650 | 4,872.658 | pass |
| Discover | score | 65 | 71 | pass |
| Share list | host_requests | 24 | 22 | pass |
| Share list | image_count | 30 | 28 | pass |
| Share list | score | 72 | 80 | pass |

## Not verified

- The limits of the section above, and LCP, TBT, CLS and the score of the title pages with the new overview.
- A real phone or a host of Lighthouse's reference class for the CPU slowdown: 2.7 comes from Lighthouse's formula
  and the generator's benchmark, whose stated range is 2.0 to 3.5.
- The CPU slowdown on any host other than worker3.
- A real phone. Every number here is Lighthouse's simulation on a server.
- Whether Chromium on a real phone can show the same one-second hold. The measurements here only show it for the
  blank start page under emulation.
- Safari and Firefox.

### The stylesheet's host makes no difference

The same day, the stylesheet and the brand font went back to the site's own host for a few hours, to find out whether the second
connection is what delays the first paint. It isn't. Lighthouse with applied throttling
(`--throttling-method=devtools`, CPU slowdown 2.7), where the browser really waits and a `preconnect` counts, five
reports per page, medians:

| Page | First paint, stylesheet on the static hostname | First paint, stylesheet on the site's host | LCP before | LCP after |
| --- | --- | --- | --- | --- |
| Home | 3,637 ms | 3,592 ms | 3,851 ms | 3,859 ms |
| Movie | 3,351 ms | 3,251 ms | 3,351 ms | 3,286 ms |
| Person | 3,364 ms | 3,347 ms | 3,364 ms | 3,347 ms |

The ranges of the single reports overlap on every page (movie: 3,252 to 3,438 ms before, 3,073 to 3,293 ms after).
The budget's simulated values didn't leave their level either, in runs `20261009T210902Z-lighthouse-css-on-site-a`
and `20261009T211751Z-lighthouse-css-on-site-b`:

| Line | Home | Movie | Show | Person | Discover | Share list |
| --- | --- | --- | --- | --- | --- | --- |
| LCP medians of the two runs (ms) | 5,207 and 5,093 | 4,834 and 4,934 | 5,558 and 5,240 | 4,005 and 4,000 | 6,066 and 5,983 | 4,334 and 4,243 |
| Score medians of the two runs | 71 and 72 | 70 and 68 | 65 and 65 | 80 and 80 | 63 and 63 | 78 and 79 |

The limits stay as they are. The owner had the change reverted on October 10, 2026: it bought nothing that a
measurement shows, and it cost the site's own host two more requests and 66.5 KB per first page view (stylesheet
32.2 KB, font 34.3 KB). The stylesheet and the font are on the static hostname again.

What the reports with applied throttling show instead: on the movie page the document is complete after 0.84 s and
the stylesheet (32 KB) after 2.77 s, on a connection that is already open. In that time the page's preloaded scripts
(about 247 KB) load at High priority over the same throttled line of 1.6 Mbit/s. The first paint waits for the line,
not for a connection. That reading comes from one report's request list and isn't tested by taking the scripts out.

Not measured: the same pages with applied throttling and every file on the site's own host. Whether the static
hostname costs a visitor on a slow connection anything at all is therefore open. The simulated values from before
the switch (LCP 3.4 to 5.1 s) aren't comparable with the applied ones.

## Compact fingerprint section

The compact fingerprint section and the fingerprint questions in the FAQ (#684, deployed October 17, 2026) made the
title pages heavier on purpose. Run `20261017T121419Z-lighthouse-budget` on the deployed commit `48ba2525`, three runs
per page, medians:

| Line | Movie | Show |
| --- | --- | --- |
| HTML, compressed | 54.5 KB | 59.4 KB |
| Script bytes | 277.8 KB | 285.2 KB |
| Total bytes | 479.4 KB | 538.1 KB |

A local build of the commit before (`7e32ac43`) and after shows where the scripts grew: the movie page's static
scripts went from 278.5 to 286.6 KB gzipped, almost all of it in the details chunk (70.7 to 77.4 KB). The change
also added one script, a shared heroicon; the FAQ now draws that icon itself, so the count is back where it was.

The limits for these three lines were reset to the measured value plus the usual margins (5% on scripts, 10% on HTML
and total bytes). The other lines stay as they are. Two of them already failed before this change and still do:
scripts (movie 24, show 26, limit 20) and host requests (movie 38, show 41, limits 37 and 36). The local build counts
21 static scripts on the movie page before this change, so those failures come from earlier commits.


## Production remeasurement, October 26, 2026 (#236)

Measurement only, before choosing further work. Anonymous `https://goodwatch.app/`, no scrolling or
interaction. Seven sequential runs at 00:16–00:20 UTC on the same worker3 generator, using the unmodified
`goodwatch-benchmark/lighthouse/run.sh`: Lighthouse 13.5.0, existing image
`gw-bench-lighthouse:13.5.0-6dd25f05`, Chromium 154.0.8037.92, mobile 412 × 823, default simulated slow 4G,
CPU slowdown 2.7, fresh browser/profile per run, `--hide-scrollbars`, public production path. No app server,
production environment file, or production administration was used. Source checkout: `bb1265d4a`; the
production deployment SHA was not independently established.

The existing [validity rule](../../goodwatch-benchmark/README.md) excludes CPU benchmark below 1,050 or
observed FCP above 1,000 ms. Five runs qualify: 1, 2, 3, 4 and 7. Run 5 had benchmark 1,047; run 6 had
observed FCP 3,941 ms. Both remain in the evidence. Valid runs' benchmark range is 1,098–1,304 (median
1,266.5), versus October 14's 1,177–1,280. No CPU recalibration or limit change was made. Percentiles are
nearest rank; with five valid samples p90 is the maximum. These are lab measurements, not field percentiles
or a controlled before/after of a single change.

| Measure | October 14: worst median of three budget runs | October 26 median | October 26 p90 |
| --- | --- | --- | --- |
| Mobile LCP | 4,559 ms | 2,349 ms | 2,535 ms |
| Script requests | 11 | 33 | 33 |
| Script transfer bytes | 192,965 | 393,659 | 393,685 |

The later October 14 confirmation above measured 4,416 ms and 189,155 script bytes. The new LCP median is
48.5% below the requested 4,559 ms comparison, but still 349 ms above #236's 2,000 ms goal. Script bytes
increased 104%, and the count tripled. Bytes and counts use the existing `extractMetrics` in
`goodwatch-benchmark/scripts/budget.mjs`: all HTTP(S) `Script` entries in Lighthouse's `network-requests`,
summing `transferSize`, including dynamically requested chunks through the end of the capture. This is
neither decoded JavaScript size nor a count restricted to requests before LCP.

| Run | Simulated LCP (ms) | Scripts | Script bytes | Observed FCP (ms) | CPU benchmark | Included |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 2,535 | 33 | 393,651 | 257 | 1,304 | Yes |
| 2 | 1,944 | 33 | 393,685 | 542 | 1,281 | Yes |
| 3 | 2,041 | 33 | 393,667 | 612 | 1,266.5 | Yes |
| 4 | 2,465 | 33 | 393,659 | 341 | 1,244 | Yes |
| 5 | 1,913 | 33 | 393,644 | 421 | 1,047 | No: CPU |
| 6 | 2,028 | 33 | 393,656 | 3,941 | 1,273.5 | No: FCP |
| 7 | 2,349 | 33 | 393,651 | 224 | 1,098 | Yes |

Pooling all seven without exclusions gives LCP median 2,041 ms, p90 2,535 ms. No run was excluded because
of its LCP. The LCP element is the **hand image** in all seven reports:
`img[elementtiming="hero"]`, `https://static.goodwatch.app/assets/hand--zEoEhaM.avif`, with
`fetchpriority="high"` on the element. It matches the existing home `lcp_element` rule.

### The three largest LCP phases now

Evidence: [selected Lighthouse audits for all seven runs](remeasure-2026-10-26/home-lighthouse.json),
especially `lcp-breakdown-insight`. Ranked by median phase duration across the five valid reports:

1. **Element render delay: 402 ms.** The hand has finished loading but has not been painted as LCP.
   The five reports also identify five render-blocking stylesheets (`living-room`, `tailwind`,
   `how-goodwatch-works`, `boot`, `start-row`). `render-blocking-insight` estimates 550–900 ms FCP
   savings but **zero LCP savings**; this is evidence to investigate rendering, not proof that deleting
   CSS would recover that much LCP. Main-thread work and JavaScript execution audits are retained too;
   their whole-capture totals cannot be attributed entirely to work before LCP.
2. **LCP image transfer: 82 ms.** The hand transfers about 28.3 KB. `network-requests` marks its preload
   priority `Low`, and `lcp-discovery-insight` says the preload lacks the high-priority hint even though
   the image element has it. Testing a matching high-priority preload is a concrete possible follow-up;
   this measurement does not establish its gain.
3. **Document TTFB: 57 ms.** This includes the network path; it is not just server computation.
   `document-latency-insight` reports no redirect and no document-latency LCP saving. It is a smaller
   opportunity than rendering in this observed breakdown.

The remaining phase, resource discovery/load delay, has median 31 ms. **These are observed, unthrottled
trace phases**, not components to add to the simulated 2,349 ms. Their sum varies per run, and medians
of phases need not sum to the median total. Simulated LCP is reported separately above. A trace-backed
breakdown ranks phases; it does not isolate causal savings without an experiment.

Other costs warrant attention even with better LCP: valid-run median TBT **986 ms** (p90 **1,201 ms**),
80 image requests and 782,639 image transfer bytes, 1,255,994 total transfer bytes. Current home limits in
`urls/budget.json` are already more permissive than October 14 (26 scripts, 301,056 script bytes), yet
these measurements exceed both, plus the 150 ms TBT, 28 images, 378,880 image bytes, 44 site/static
requests, two blocking requests and 817,152 total bytes limits. No budget thresholds were changed.

### Decision options

- **Recommended:** commission a small #236 investigation of rendering and the hand preload, with TBT
  and script/image growth as guardrails. The lab median is near 2 s, but it misses the issue's goal and
  the page now has substantially more blocking work. Do not assume the old JavaScript-only diagnosis
  explains today's LCP.
- **Prioritize #753 instead:** first obtain the member baseline described in
  [navigation-speed.md](navigation-speed.md#production-remeasurement-october-26-2026-753), then choose
  the measured slow member path. An authentication cache remains an owner tradeoff, not a justified
  default from anonymous results.
- **Do nothing for now:** reasonable if the owner accepts these lab results and the payload/TBT budget
  overruns; it leaves #236's 2 s goal unmet. Real phones, field LCP, Safari and Firefox remain unmeasured.

## Production after the #236 fixes, October 26, 2026

Same method as the remeasurement in the preceding section: `./bench.sh lighthouse --where generator` on worker3,
Lighthouse 13.5.0 in `gw-bench-lighthouse:13.5.0-6dd25f05`, mobile, simulated slow 4G, CPU slowdown 2.7, seven
fresh browsers, anonymous `https://goodwatch.app/`. Production served `a5c278b26` from 03:58:57 UTC (the manifest
link on the site's host and the new style sheet hash confirmed it); the runs started at 03:59:20 UTC. Run directory
`goodwatch-benchmark/results/20261026T035915Z-lighthouse-prod-home-236-after` on the measuring machine; selected
audits in [remeasure-2026-10-26-after/home-lighthouse.json](remeasure-2026-10-26-after/home-lighthouse.json).

By the validity rule six runs count: run 2 had CPU benchmark 993.5. Valid runs' benchmark range is 1,197.5–1,328.5.

| Measure | October 26, before | October 26, after | Change |
| --- | --- | --- | --- |
| Mobile LCP, median | 2,349 ms | 1,696 ms | −653 ms |
| Mobile LCP, p90 | 2,535 ms | 1,736 ms | −799 ms |
| Script requests | 33 | 30 | −3 |
| Script transfer bytes | 393,659 | 351,047 | −42,612 |
| TBT, median | 986 ms | 989 ms | about the same |

| Run | Simulated LCP (ms) | Scripts | Script bytes | Observed FCP (ms) | CPU benchmark | Included |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1,736 | 30 | 350,992 | 757 | 1,197.5 | Yes |
| 2 | 1,716 | 30 | 351,099 | 248 | 993.5 | No: CPU |
| 3 | 1,716 | 30 | 351,046 | 717 | 1,276 | Yes |
| 4 | 1,697 | 30 | 351,018 | 240 | 1,263.5 | Yes |
| 5 | 1,695 | 30 | 351,058 | 518 | 1,264 | Yes |
| 6 | 1,693 | 30 | 351,048 | 661 | 1,328.5 | Yes |
| 7 | 1,193 | 30 | 351,081 | 537 | 1,251.5 | Yes |

The LCP element is still the hand (`hand--zEoEhaM.avif`) in all seven runs. Median LCP phases of the valid runs:
TTFB 50 ms, resource load delay 47 ms, load 92 ms, render delay 435 ms. The render delay is about what it was
(402 ms): the fixes removed what the simulation charged before the paint (an unhinted style sheet and logos on
connections of their own, high-priority pictures under the boot screen, the manifest on the static hostname), not
the paint's own work. **The home page meets #236's 2 s mobile LCP goal** in these lab runs; real phones, field LCP,
Safari and Firefox remain unmeasured. The other home budget lines that failed before (requests, images, bytes,
TBT) were not part of the fix.

What changed (commits on main): `eea7b9f5a` start-row sheet with the home sheets, high-priority room hints, hinted
marks, low-priority TV pictures, a lighter Feedback drawer; `c4a87106d` one request mode per mark file;
`18534d7e3` the web manifest on the site's own host; `a5c278b26` four dead safelist lines.
