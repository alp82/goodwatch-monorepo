# Homepage mobile interaction latency, 2026-12-03

The homepage keeps its scripts-after-paint policy, hero paint gate, film intro timing and existing design.
Three measured causes of slow interactions were addressed:

1. **Early discrete events forced document hydration.** A traced first search press spent 365 ms in
   `pointerdown` at 6× CPU slowdown, including 356 ms in React's discrete-event dispatcher in
   `framework-B4VbjLY-.js`. The subsequent click waited 823 ms before processing. Chrome also recorded a
   191 ms, 1,798-element style recalculation. Opening the menu during hydration reproduced React error 421.
   A small static homepage bootstrap now keeps focus, typing, selection and composition native until the
   search component attaches. It adopts the field's actual value and submits once, preserving Enter/button
   attribution. Early JavaScript controls use the existing pending outline, then replay once after the ready
   page paints. Navigation opens and replayed updates run in transitions, preserving unfinished server markup.
   Path changes, expiry, disabled controls and repeated toggle presses are guarded.
2. **Shared browse-card focus selectors invalidated unrelated page subtrees.** The old Tailwind
   `group-has-[a:focus-visible]/card` rules shipped globally, although those cards aren't on the homepage.
   They put an ancestor/descendant test inside `:is(... *)`. A clear-search trace had two 1,501-element style
   recalculations, about 54 ms each at 6×. The explicit `card-focus` owner selector reduces corresponding
   updates to a few elements (2–12). Native keyboard tests confirm identical poster transforms, including
   isolation between cards and unrelated focus targets.
3. **The first mobile Watch sheet opening mounted and measured its rows during the interaction.** A traced
   diagnostic opening included a 125 ms style update and 73 ms layout even after the focus-selector fix.
   The sheet now prepares after the existing first-gesture/quiet-after-load signal, in a transition. Fit
   measurements coalesce after paint. Its opt-in fixed-height box animates with `transform`; the backdrop uses
   opacity. Other SnapSheet consumers retain their existing mounting and sizing behavior. Measured final
   geometry, keyboard focus, Escape dismissal and focus return are preserved.

## Method

- Baseline frontend: `2f32725688d292d7fd5d81a66b40345236f92ef1`; rebased onto
  `19e5722562e35fc1ed81fa13b53ca190c5163298`, whose additional worker/docs changes do not change the frontend.
- Frozen anonymous homepage GET and explicitly allowlisted API snapshots, using the existing
  [safe fixture workflow](../../../goodwatch-benchmark/cwv/fixture-README.md). No production `.env`, normal
  webapp startup or background jobs were used. The replaced server entry and empty environment prevent
  production bootstrap; the TLS/H2 server denies outbound sockets and writes. Browser guards allow only
  fixture GETs and poster images. The anonymous session endpoint returns its safe local null fixture.
- Chromium `155.0.8059.79`, pinned Docker image `gw-bench-lighthouse:13.5.0-6dd25f05`;
  host AMD Ryzen 9 9950X3D, 32 logical CPUs. These CPU multipliers are relative to that host.
- Mobile: 390 × 844, DPR 1, touch, cache disabled, isolated browser contexts. Core search/mood interactions
  use three early and three settled visits at 4× slowdown; an additional candidate stress batch uses 6×.
  The core runner waits for React handlers before its first tap, so it alone would miss the cold hydration bug.
- `startup-controls.mjs` therefore taps each of search, menu, mood, intro and browse as the **first** interaction
  immediately after DOMContentLoaded, three fresh visits per control, at 6×. Trusted pointer timestamps and
  DOM assertions confirm both dispatch and eventual content. `extra.mjs` covers menu, Watch, visible shelf
  previews, intro and browse in startup/settled visits, three timed repetitions at 4×.
- Event Timing supplies input delay, processing time and presentation estimate, with an 8 ms rounded duration
  and 16 ms reporting floor. The maximum measured interaction is a lab INP proxy, **not Google's field p75**.
  Presentation estimates inherit that rounding. Successful actions below the floor can have no reported entry.
- Lighthouse: three fresh mobile runs per build, standard simulated mobile network/CPU, same TLS/H2 fixture.
  No tap interrupts its LCP window. The historical cache directories mentioned in the task are absent on this
  machine, so these matched baselines replace comparison with the earlier machine's absolute scores.
- All builds, compilers and other browser jobs finish before timed batches. Screenshots happen after each
  startup result, or in separate functional/screenshot visits; extra runner repetition 4 is screenshot-only and
  excluded. Images are 1950 × 4220 (mobile) or at least 1650 × 962 (desktop CSS checks).
- Initial diagnostic runs, superseded candidates and an earlier baseline overlapping a compiler are excluded
  from the final comparison. Final supplemental baselines were repeated with the same anonymous-auth guard.

## Results

Every value below is the maximum event for one interaction, in milliseconds. Repetitions are retained,
not the best run. Each phase cell describes one worst event.

| Interaction / CPU | Before, each run | After, each run |
| --- | --- | --- |
| First search / 6× | 400, 448, 400 | 88, 88, 88 |
| First menu / 6× | 800, 768, 800 | 56, 64, 64 |
| First mood / 6× | 376, 416, 432 | 104, 72, 80 |
| First intro / 6× | 392, 408, 376 | 88, 88, 104 |
| First browse / 6× | 544, 512, 488 | 80, 80, 80 |
| First visible header search / 6× | 208, 192, 232 | 120, 144, 96 |
| search-type / 4×, early + settled | 88, 88, 80, 72, 72, 72 | 48, 56, 32, 32, 40, 40 |
| search-clear / 4×, early + settled | 112, 120, 120, 136, 120, 120 | 96, 80, 96, 96, 96, 80 |
| Settled watch-open / 4× | 168, 152, 168 | 96, 72, 88 |
| Settled shelf-preview / 4× | 96, 96, 112 | 80, 72, 72 |

The additional 6× candidate search/mood stress batch had a **128 ms** maximum across six visits.
Every candidate first-tap/core action succeeded with zero recorded React/runtime errors. All three baseline
cold menu visits reproduced React error 421. Header search waits until the animated header is visible and
the target passes a hit test; an earlier probe tapped its offscreen position (HTML target) and is excluded.

| Slowest event in selected interactions | Before: input / processing / presentation | After: input / processing / presentation |
| --- | --- | --- |
| First search | 79.6 / 171.8 / 196.6 (448 ms pointerdown) | 44.4 / 2.3 / 41.3 (88 ms pointerdown) |
| First menu | 357 / 217.8 / 225.2 (800 ms click) | 42.9 / 2 / 19.1 (64 ms pointerdown) |
| First mood | 392 / 12.2 / 27.8 (432 ms click) | 53.7 / 2.6 / 47.7 (104 ms pointerdown) |
| First intro | 392.1 / 2.8 / 13.1 (408 ms click) | 96 / 0 / 8 (104 ms click) |
| First browse | 493.5 / 17.6 / 32.9 (544 ms click) | 55.9 / 1.7 / 22.4 (80 ms pointerdown) |
| First visible header search | 93.8 / 102.4 / 35.8 (232 ms click) | 104.3 / 18.5 / 21.2 (144 ms click) |
| Clear search | 26.8 / 18.3 / 90.9 (136 ms click) | 31.8 / 17.5 / 46.7 (96 ms click) |
| Settled Watch | 27.4 / 10.4 / 130.2 (168 ms click) | 32.1 / 3.6 / 60.3 (96 ms click) |

Lighthouse mobile, three runs per build:

| Metric | Before runs (median) | After runs (median) |
| --- | --- | --- |
| LCP, ms | 2404.3, 2101.9, 2326.5 (2326.5) | 2551.0, 2102.1, 2329.1 (2329.1) |
| FCP, ms | 1204.3, 1201.9, 1201.5 (1201.9) | 1201.0, 1202.1, 1204.1 (1202.1) |
| TBT, ms | 0, 0.5, 0 (0) | 0.5, 5, 0 (0.5) |
| CLS | 0.0032, 0.0032, 0.0032 (0.0032) | 0.0032, 0.0032, 0.0032 (0.0032) |
| Performance score | 98.0, 99.0, 98.0 (98.0) | 97.0, 99.0, 98.0 (98.0) |

LCP/FCP medians differ by 2.5/0.15 ms; TBT differs by 0.5 ms. This is within run-to-run variation,
with no material loading regression demonstrated. The local baseline itself has LCP above 2 seconds;
these numbers do not replace the earlier production Lighthouse measurements.


`measurements.json` contains each repetition's slowest event, all three phases, success and error status.
`loading.json` records individual Lighthouse runs. Full traces, safe frozen payloads, builds and logs are retained
in `/tmp/gw-inp/`; high-resolution UI states are in `/home/alp/.local/share/ghostex/i/gw-inp/release/`.

These results distinguish feedback from completion: native search focus/typing works immediately; a cold menu,
mood dialog or intro still needs the remaining hydration/lazy-code work. The pending outline paints first,
and the requested content follows. The startup data records `contentReadyMs` separately; this is **not** an
assertion that every dialog's contents appear in under 200 ms. No network or CPU throttling was relaxed to
obtain the candidate results. Telemetry settings and performance budgets were not changed.

## Verification

- 235 relevant tests passed: native bootstrap/replay, search commit rules, browse genre panels and stage posters,
  start stage, mood controls, browse rendering/hydration/rails, room/opening behavior, navigation, filter labels
  and scripts after paint.
- Changed-file formatting passed. `npm run check -- --base 19e572256`: zero new TypeScript diagnostics;
  170 existing compiler diagnostics remain. Two lint failures outside the allowance are in unchanged
  `app/ui/tracking/EpisodeList.tsx` (lines 438 and 945, hook dependencies); 1,519 other lint diagnostics match
  the existing baseline. Navigation dependency fixes remove one old diagnostic. No allowance was increased.
- Raw `npm --prefix goodwatch-webapp run typecheck` also ran and reports the existing 170 errors.
  Existing unrelated performance-budget failures were not recalibrated.
- `native-handoff.mjs` holds all module downloads, types into the native field and optionally presses Enter,
  then releases downloads. It verifies value/URL preservation, submitted result opening and no React/runtime errors.
- `menu-handoff.mjs` verifies pending feedback, one replay, marker removal, Escape dismissal and a rapid
  double toggle that stays closed. `sheet-motion.mjs` samples animation geometry and checks dialog focus/return.
- `card-focus.mjs` verifies emitted CSS using real keyboard input. Unrelated focus leaves both cards at rest;
  a focused card moves only its own poster/fan. Baseline/candidate computed states match.
- Anonymous fixtures do not cover member state, real remote search result arrival or real provider/write paths.
  No iOS Safari keyboard or physical-device frame-rate measurement was performed; 60 fps is not claimed from
  CPU-throttled headless Chrome. The changed opening animation uses only transform and opacity.

## Reproduction

Follow the safe fixture workflow above, retaining identical homepage loader/API snapshots for both builds.
With previews on 3411 (before) and 3424 (after), run **sequentially** from the repository root:

```sh
node goodwatch-benchmark/cwv/run.mjs --base-url https://127.0.0.1:3411 --runs 3 --mobile-cpu 4 --scenarios mobile-fresh-early,mobile-fresh-settled --variant baseline --trace --out /tmp/gw-inp/repro-before
node goodwatch-benchmark/cwv/run.mjs --base-url https://127.0.0.1:3424 --runs 3 --mobile-cpu 4 --scenarios mobile-fresh-early,mobile-fresh-settled --variant candidate --trace --out /tmp/gw-inp/repro-after
```

Run the supplemental scripts inside the same image, with `ORIGIN`/`VARIANT`, scripts mounted read-only and a
writable `/out`. For startup controls, use `CPU=6 RUNS=3`; for extra, `CPU=4` and exclude repetition 4 timings.
The exact Lighthouse command is in `lighthouse.sh` (variant and port arguments). Functional scripts use the
candidate origin; sheet and card scripts also run against baseline for comparison.

Search Console uses a rolling roughly 28-day CrUX window. These lab measurements do not establish that its
reported issue is resolved. The field result must be observed as the post-deployment window refreshes.
