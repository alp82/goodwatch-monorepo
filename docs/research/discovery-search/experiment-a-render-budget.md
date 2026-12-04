# Experiment A: render-budget comparison

Command: `cd goodwatch-benchmark && ./bench.sh budget --runs 1 --path public`. One mobile Lighthouse run per surface per phase; these are noisy observations, not a performance equivalence test. Existing budget limits were not changed.

Before run: **20261204T030601Z-lighthouse-budget**, before treatment. Final follow-up: **20261204T032744Z-lighthouse-budget**, after both hosts served the editorial treatment. The shared official-video-source deployment overlapped this follow-up and is logged in the [protocol](experiment-a-5-page-test.md). An intermediate **20261204T032319Z** run overlapped the initial treatment rollout and is not the final comparison.

All six surfaces fail the overall budget in both phases. No claim is made that the budget passes. Script-byte caps remain satisfied on the title surfaces; existing HTML, rendering and per-visit latency failures remain. Raw runs and screenshots are retained outside the worktree at `/home/alp/.local/share/ghostex/experiment-a-2026-12-04/` and `/home/alp/.local/share/ghostex/i/`.

The budget title routes are The Matrix and Breaking Bad, outside the ten cohort URLs. They measure shared title-script cost, not the extra visible editorial HTML on the five test titles (separately verified by live GET and browser checks).

| Surface | Script bytes before → after (delta) | HTML bytes before → after | LCP ms before → after | TBT ms before → after | Score before → after |
| --- | --- | --- | --- | --- | --- |
| home | 265,689 → 270,305 (+4,616) | 34,363 → 34,585 | 3401 → 3321 | 785 → 862 | 69 → 68 |
| movie | 335,513 → 343,889 (+8,376) | 63,620 → 63,509 | 2933 → 2854 | 209 → 308 | 89 → 86 |
| show | 339,491 → 343,891 (+4,400) | 65,165 → 65,042 | 2835 → 3262 | 373 → 323 | 84 → 83 |
| person | 216,888 → 216,874 (-14) | 39,730 → 39,723 | 2680 → 2501 | 212 → 193 | 90 → 92 |
| discover | 319,666 → 319,705 (+39) | 36,790 → 36,916 | 3050 → 2954 | 264 → 342 | 86 → 84 |
| share_list | 214,982 → 214,988 (+6) | 28,939 → 28,920 | 2810 → 2923 | 179 → 105 | 90 → 92 |

## Failing lines by phase

- Before, home: tbt_ms, score, visit_ttfb_ms, visit_document_ms, visit_lcp_ms.
- Before, movie: html_bytes, tbt_ms, visit_lcp_ms.
- Before, show: tbt_ms, visit_lcp_ms.
- Before, person: html_bytes, script_bytes, tbt_ms, visit_lcp_ms.
- Before, discover: tbt_ms, visit_ttfb_ms, visit_document_ms, visit_lcp_ms.
- Before, share_list: html_bytes, host_requests, script_count, script_bytes, font_requests, tbt_ms, lcp_element, visit_ttfb_ms, visit_document_ms, visit_lcp_ms.
- After, home: tbt_ms, score, visit_ttfb_ms, visit_document_ms, visit_lcp_ms.
- After, movie: html_bytes, tbt_ms, visit_lcp_ms.
- After, show: tbt_ms, visit_lcp_ms.
- After, person: html_bytes, script_bytes, visit_lcp_ms.
- After, discover: tbt_ms, visit_ttfb_ms, visit_document_ms, visit_lcp_ms.
- After, share_list: html_bytes, host_requests, script_count, script_bytes, font_requests, tbt_ms, lcp_element, visit_ttfb_ms, visit_document_ms, visit_lcp_ms.
