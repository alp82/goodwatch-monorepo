# Experiment A: five title pages

Owner authorized Experiment A from [the November 16 proposal](sitewide-indexing.md) (190faa0a). Assignment frozen December 4, 2026, before treatment. This implementation changes no hub, person, category, sitemap, robots, canonical, bot gate, Cloudflare or rate-limit configuration. This is a task boundary, not a six-week ban on separately authorized sitewide work. No indexing requests or Indexing API use; this manifest is for **read-only measurement**, never a submission list. No outreach, directory submission, paid links or link exchanges.

## Timing and exposure

Checked Google's [November incident](https://status.search.google.com/incidents/WLxcJyC6jMWMfryxsKMc) December 4: rollout ended **November 24, 2026, 06:03 PST = 14:03 UTC**. The seven-day wait ended **December 1, 14:03 UTC**. December 4 deployment is permitted. The [December incident](https://status.search.google.com/incidents/AXrqxXXdtSjj3672ux7X) currently only preannounces a December release; it does not report a rollout start. Record its actual start/end at every reading and avoid crediting overlapping recovery to this treatment.

Deployment: **editorial-v1**, code commit **03fc7559df2af233b976363db1c22cbda85c1891**. Both serving hosts reported this commit. First partial exposure was observed at 03:22 UTC; the complete public ten-page sweep passed **December 4, 03:25:20–03:25:39 UTC**. Use **2026-12-04T03:25:39Z** as the conservative full-cohort exposure start. Six-week checkpoint: **January 15, 2027, 03:25:39 UTC**; eight-week hard stop: **January 29, 03:25:39 UTC**.

## Frozen cohort and baseline

All ten are the original pre-registered pairs, matched by movie/show and baseline crawl state. They are approximate popular-catalog comparisons, not randomized or exact popularity matches. The Office and Reacher are established live-action shows; Simpsons and Grey's Anatomy are long-running shows with substantial catalogs. Films have millions of catalogued Letterboxd ratings, a rough awareness proxy, not Google demand: Interstellar 6.61M / Inception 4.57M; Dark Knight 4.98M / Parasite 5.99M; Godfather 3.02M / Toy Story 2 1.85M (public GoodWatch HTML December 4). Genre, age and reach differ, especially Godfather/Toy Story 2; retaining the original assignment avoids outcome-driven substitutions. Interpret each pair and each movie/show stratum separately.

Read-only baseline **December 4, 03:04:01–03:05:08 UTC**, after the allowed launch date but before deployment. Raw fields and exact observation times: [inspection record](sitewide-experiment-record.csv). Assignment and intended eligibility/version: [manifest](sitewide-experiment-sample.csv). Blank baseline change dates mean no treatment was live yet; editorial-v1 in that row is the assigned version, not exposure evidence.

| Pair | Test URL | Control URL | Baseline in both arms | Last successful crawl (test / control, UTC) |
| --- | --- | --- | --- | --- |
| 1 | https://goodwatch.app/show/108978-reacher | https://goodwatch.app/show/2316-the-office | Crawled - currently not indexed | Oct 20 04:25:44 / Oct 20 04:17:24 |
| 2 | https://goodwatch.app/show/456-the-simpsons | https://goodwatch.app/show/1416-greys-anatomy | Crawled - currently not indexed | Oct 20 04:23:25 / Oct 20 04:25:44 |
| 3 | https://goodwatch.app/movie/157336-interstellar | https://goodwatch.app/movie/27205-inception | URL is unknown to Google | Neither reported |
| 4 | https://goodwatch.app/movie/155-the-dark-knight | https://goodwatch.app/movie/496243-parasite | URL is unknown to Google | Neither reported |
| 5 | https://goodwatch.app/movie/238-the-godfather | https://goodwatch.app/movie/863-toy-story-2 | URL is unknown to Google | Neither reported |

Baseline indexed: **0/5 test, 0/5 control**. All four shows report successful fetch, indexing allowed, robots allowed and the intended Google/user canonicals. All six movie responses have unspecified fetch/indexing/robots fields and no crawl/canonical. Do not equate API “unknown” with the Pages report's “discovered.”

Search Analytics window **November 25–December 1** returned no query rows for any of the ten exact URLs. This is absent reported query data, not proof of zero impressions: low-volume queries can be withheld. [Raw traffic readings](sitewide-experiment-traffic.jsonl).

The [November 14–27 Googlebot 403](googlebot-403-2026-11.md) and [December 3 scraper flood](scraper-flood-2026-12.md) affect interpretation. Homepage indexing after its December 1 crawl is supplied incident context, not a title outcome. First readings measure access recovery as well as treatment. A prep GET of Reacher returned 503 once, then 200 on a spaced retry; other nine checks returned 200. Record recurring failures and pause causal interpretation; protection work stays in its separate thread.

## Five changes

Original research-based guidance is rendered in Summary on exactly five media-type/ID keys. It has a title-specific recommendation, attention/tone caveat, two alternatives with a concrete similarity and difference, dated source-check method, and an official source link. [Evidence and offer snapshots](experiment-a-editorial-evidence.md) record the underlying research. This is AI-assisted source review; no first-hand viewing or human editorial endorsement is claimed. Model-inferred fingerprint/fit cards are distinguished from this researched judgment and catalog facts. Current offers stay dynamic in the existing country selector/Where to watch; dated service names are not frozen into public recommendations.

| Test | Added value | Scoped consistency work |
| --- | --- | --- |
| Reacher | Season-one entry point, conspiracy versus weekly-case expectation, adult-action caveat; Jack Reacher for one evening, Justified for a locally embedded lawman | Replaces the collapsed Content row's generic “Teens and up” with “Adults (US: TV-MA)”; recommendation explicitly prioritizes certification over inferred suitability |
| Simpsons | Theme/character entry point rather than catalog completion; decades of references and season availability caveats; Futurama's science fiction and Bob's Burgers' restaurant focus | No catalog/model fact changes |
| Interstellar | Parent-child separation versus expedition appeal, long attentive sitting; Arrival's Earthbound communication and Contact's signal interpretation | Prior 80/81 discrepancy no longer present in baseline; no score change |
| Dark Knight | Gordon/Dent and institutional pressure as the viewing reason, threat/runtime caveat; Batman Begins' origin and Heat's human crime conflict | Uses the same floor display as the hero for this ID's GoodWatch comparison value (89 instead of rounded 90) |
| Godfather | Succession, obligations and attentive viewing, coercion/R caveat; Part II as continuation and Goodfellas' insider viewpoint | No catalog/model fact changes |

The five controls render no editorial markup. Existing ratings, offers, member actions, tracking, personalization and indexable scope are retained. Shared components receive ID-gated additions only; formatting changes have no intended behavior effect. No shared methodology page intervention. The editorial JSON is bundled with the shared Summary component, so all title pages can receive a small shared script-payload increase even when no editorial markup renders. Treat that transfer change as common exposure, not a control content rewrite; compare render-budget bytes before/after.

## One-command weekly reading

From the repository root, with the same private `GSC_KEY_FILE` configuration as `gsc.py`:

```sh
uv run goodwatch-webapp/scripts/gsc_experiment_a.py
```

This reads exactly ten manifest URLs, appends inspection rows to the sidecar CSV and exact-page-filtered query rows to the JSONL, and refuses duplicate dates. No service key is printed. One run uses **10 inspections**, plus ten Search Analytics queries (pagination if necessary). One transient inspection retry per URL caps this at 20 inspections; with the unchanged 50-URL job, at most 120 if both need every retry, below the 150 pilot budget and 2,000/day inspection limit. Do not replace or edit the existing sample/history. The stored query window is seven days ending three days before the UTC run date. API failure before completion writes no partial reading; inspect both output files after any local disk-write failure before rerunning.

Every Saturday: run the command, inspect each row's successful fetch, last crawl **after actual exposure**, indexing permission and both intended canonicals. Count indexed only when verdict PASS, successful fetch and Google canonical equals the cohort URL. Compare indexed counts, fresh-crawl counts and retention with the preceding Saturday; do not infer retention from an unchanged old crawl alone. Review reported queries manually: “nonbranded” excludes GoodWatch/Good Watch and domain/spelling variants; separately label discovery intent (“like”, “similar”, mood and German equivalents). Title-only queries are weaker audience evidence. Record query impressions and clicks, not inferred visits; absent query rows cannot establish zero demand. At six weeks consult the existing #348/PostHog procedure for engaged search landings without changing analytics here.

Check the ranking dashboard and existing verified-bot/incident summaries; append outages, core updates, deployments, major data changes and any independently earned links to the exposure/changes log below as confounds. Do not request indexing or add links to stimulate either arm. Commit both sidecars and append an actual reading entry below with the date, indexed/fresh-crawl counts per arm, query evidence and decision. The command supports a repeatable manual procedure; no new scheduled automation is installed.

## Freeze and exposure/changes log

Owner clarification December 4: **freeze per-page changes to the ten cohort URLs**, after the initial editorial-v1 treatment and its documented consistency corrections. Do not selectively rewrite, promote, add links to, alter eligibility/canonical, or replace individual test/control pages during observation. Essential per-page repairs require an explicit logged protocol deviation; retain the original assignment and identify the affected pair/exposure rather than silently resetting the baseline.

**Sitewide changes that treat both arms equally are allowed.** In particular, the separately owner-approved permanent scraper protection (bounded filter work, pressure mode, robots/noindex for filter URLs only) and weekly sitemap regeneration repair may proceed. This experiment does not authorize or implement that infrastructure work. A shared deployment can change the background recovery rate; controls help compare the arms under the common exposure, but do not eliminate every confound. Confirm equal treatment of all ten canonical cohort URLs and record any unequal outcomes.

For every such deployment, append the actual UTC deployment date/time, commit/version, scope, expected effect on both arms and observed access/indexability differences to this log. Include subsequent normal sitemap refreshes/data updates when material to exposure. Do not record a proposal or approved job as deployed.

| Actual UTC deploy/event time | Version/event | Scope and treatment of arms | Interpretation |
| --- | --- | --- | --- |
| 2026-11-14–2026-11-27 | Verified Googlebot 403 incident | Shared edge access failure before treatment | Baseline/early readings include recovery |
| 2026-12-04 03:22:47–03:22:55 | Partial rollout of 03fc7559d | Public sweep saw editorial on Interstellar/Godfather while other test pages still served old markup; all ten returned 200, self canonical and indexable | Not yet the full-cohort exposure start; wait for both serving hosts |
| 2026-12-03 | Scraper flood and mitigation (see incident report for exact times) | Shared availability disturbance before treatment | Early recovery confound |
| 2026-12-04 03:25:39 | editorial-v1 / 03fc7559d | All five test recommendations present, all five controls absent; both serving hosts on treatment commit | Full-cohort exposure start; a Toy Story 2 control GET first returned 503, then 200 after 10 seconds |
| 2026-12-04: container starts 03:28:29 (first host), 03:29:44 (second); verified at 03:31 UTC | edef904f7, disclaimer and official-video selection; followed by dd28f021c integration | Shared title-loader/video-source change; no editorial changes to either arm | Common exposure during the render-budget follow-up; four cache/video tests and experiment SSR rechecked after integration |
| 2026-12-04 confirmed present by 04:18:17 UTC; initial deploy time not retained | `ba3598dd6` (with monitoring evaluator `e338f1033`) | Shared browse/person query normalization, bounded cold work and local pressure; ten canonical title cohort URLs are outside these route controls | Possible shared availability confound; no per-arm content or sitemap change; confirmed as an ancestor of the live crawl-policy rollout |
| 2026-12-04 starts 04:14:57 and 04:16:23 UTC; live verified 04:18:17 | `84a453e4b` via `6e8bde944`, owner-authorized crawl policy | Both serving instances on rollout version; browse-query robots exclusions and filter-only noindex; ten canonical cohort URLs excluded equally | Shared crawl/availability confound; public robots 200 with new rules; origin filtered Top 200/noindex-follow, canonical title and sitemap 200 without noindex; no per-page or sitemap-content changes |
| 2026-12-04 proxy/edge 03:57–03:58 UTC; app starts 04:21:08 and 04:22:35 | Verified-search admission v1 / `98370e8cd` | Separate proof-authenticated canonical Google/Bing proxy pool, 16 host-wide slots; edge strips unverified proofs and app drops the proxy credential. All canonical cohort URLs treated equally; no editorial or sitemap changes | Shared crawler-access confound; genuine DNS-verified Bingbot homepage 200 at 04:19:29; controlled checks passed; fresh Googlebot use pending |
| 2026-12-04 deploy finished 04:46:15 UTC; live verified 04:46:22 | `74eb1341d`, owner Q117 video fallback | Sitewide: per category, official YouTube uploads first, unofficial YouTube fallback when none; same two exclusions; details caches movie v10 / show v11. Test and control treated the same; no cohort URL touched specifically | Shared title-video confound (videos return on titles without official uploads); Breaking Bad, Naruto, Coraline, Inception checked live |
| 2026-12-04 app starts 05:00:31 and 05:01:51 UTC | `8a7d8a7ab`, canonical admission reserve | Query-free/tracking-only first visits receive bounded lag-hold capacity without cookies; unchanged 200 ms/64-request/three-second limits. Both title cohorts receive identical policy; no content or sitemap changes | Shared availability confound; before-fix sequential anonymous sweep had seven shed 503s in forty requests; same forty requests passed40/40 after deploy at05:03:47–05:04:45 UTC |
| 2026-12-04 collectors installed by 05:07:50 UTC; Discord delivery confirmed by 05:14 UTC | `e2defc6da`, website monitoring | Aggregate telemetry from both page hosts, independent no-cookie probes and existing Discord incident delivery. Daily crawler result remains unknown without complete edge evidence. Cohort policy/content unchanged | Observability only; later timestamp compatibility correction and schedule enablement recorded with the operations change |
| Not deployed at registration | Permanent scraper protection, owner-approved separate thread | Bounded filter work, pressure mode, filter-URL robots/noindex; canonical cohort URLs must receive equal treatment | Append actual deploy time/version here when shipped |
| Not deployed at registration | Weekly sitemap regeneration repair, owner-approved separate thread | Restore regular shared sitemap refresh; no selective cohort promotion | Append actual deploy time/version and first successful refresh here |
| 2026-12-04 enabled by 05:14 UTC | `61f101428`, compatible proxy timestamps and monitoring schedules | Live minute availability and daily crawler checks; same policy for both cohorts, no page/content changes | Observability only; initial setup notices are documented separately from availability failures |
| 2026-12-04 Windmill scripts 05:52:02–05:52:08 UTC; app starts 05:54:05 and 05:55:35 | `fc475440a`, stable alerts and address diagnostics | Two bad checks / three healthy checks; expected edge-only crawler unknown stays diagnostic with Google/Bing origin success; bounded internal-probe counts. Cohorts unchanged | Observability only; the earlier 05:22 alert was intentional named-crawler 429s counted before classification separation |
| 2026-12-04 app starts 06:01:32 and 06:02:47 UTC | `6c07c76eb`, automatic pressure recovery during warm navigation | Shared filter-pressure sampling and truthful kill-switch metrics; canonical cohort URLs treated equally, no content or sitemap changes | Shared availability confound; full isolated app replay observed automatic recovery on both instances |
| 2026-12-04 05:08 UTC | Sitemap check repair 1dfc0cafa (busy 503/429 answers retried in spaced rounds); first successful refresh 87d038fa6 since 2026-10-25 | Sitewide: title, people and new-on-services sitemaps regenerated by the unchanged selection rules; all ten cohort URLs listed before and after, none with a lastmod | Shared sitemap freshness change for both arms |

## Decision rule

Six weeks from live deployment; one extension to eight weeks only for delayed crawls. At week six require **4/5 in each arm** to have successful post-treatment crawls with the intended canonical before interpreting the content comparison.

Continue narrowly only if **the same at least 3/5 improved pages remain indexed for two consecutive weekly readings**, the test arm beats controls by **at least two indexed pages on both readings**, and improved pages receive reported nonbranded impressions. Expand only to five more editorial pages after that decision. Ten URLs give directional evidence, not causal proof.

Similar gains in both arms or movement overlapping a core update suggest common recovery/reassessment; retain useful guidance without crediting or scaling treatment. Successful fresh crawls without retained indexing fail this small-rewrite business test. At eight weeks stop active SEO expansion: classify inadequate fresh-crawl exposure as **crawl-demand test inconclusive**, or adequate fetching without retention as **fetched but not retained**. Positive subthreshold results mean hold, not automatic expansion. Take #359's channel hold/drop decision; no automatic Experiment B. No reported discovery queries/engaged landings by the hard stop also means hold useful pages without further SEO expansion, even if indexing improves.

## Reading log

| Actual reading date (UTC) | Phase | Indexed test / control | Fresh post-treatment crawls test / control | Query evidence / decision |
| --- | --- | --- | --- | --- |
| 2026-12-04 | Baseline | 0 / 0 | Not applicable | No reported rows Nov 25–Dec 1; proceed with five-page treatment |

Planned first Saturday checks: December 5 (partial-day exposure only), 12, 19, 26; January 2, 9, 16, 23, 30. These are **planned**, not completed readings. Six-week checkpoint January 15, 2027, reviewed with January 16's Saturday reading; eight-week hard stop January 29, reviewed January 30. These checkpoints are anchored to the verified December 4 exposure timestamp.

## Implementation verification

- Root and webapp dependencies installed in this worktree (`npm ci`; webapp needed documented `SHARP_IGNORE_GLOBAL_LIBVIPS=1`). No local app server or production environment file used.
- `npm run format` passed; `npm run check` reports **zero new type errors**, 170 existing type diagnostics, 1,519 baseline lint diagnostics and the two already-existing `EpisodeList.tsx` hook-dependency diagnostics. That file is identical to both the task base and fetched main; no rule or baseline was changed. Thus the overall check exits nonzero for existing debt.
- `cd goodwatch-webapp && node_modules/.bin/vite-node --config app/ui/imports/source-import-test-vite.config.ts scripts/check-experiment-a.tsx` passed: actual SSR for all five selected IDs, no markup on all five controls or a wrong-media-type ID, and the scoped score/advisory corrections.
- `node --test app/ui/details/titleQuestions.test.ts app/ui/details/title-words.test.ts` passed 31 tests. `python3 -m unittest discover -s scripts -p 'test_gsc*.py'` passed 17 offline sampler tests, including exact URL query filtering. Live baseline exercised all ten inspections and query reads.
- Pre-treatment public HTML for all ten is 200 on the final check, self canonical and `index, follow`. One earlier Reacher 503 is logged above. Before screenshots captured at 1650×1100; browser checks block non-GET and image-warm writes.
- Public post-deployment sweep passed all ten URLs: five editorial sections present, five absent, 200/self-canonical/indexable on the successful responses. Toy Story 2 first returned 503 and passed on a 10-second retry. Reacher preparation and Interstellar deployment polling also saw transient 503s; these shared availability failures are a continuing confound, not evidence against the content treatment. No protection changes were made here.
- Following integration of current main, four additional title cache/video-source tests and the experiment SSR check passed; the full format/lint/type regression check again found zero new type errors and the same two unchanged EpisodeList lint errors.
- `./bench.sh budget --runs 1 --path public` was run before and after deployment. All six surfaces fail the overall budget in both phases; limits were not changed. The title script-byte caps still pass. See [the measured comparison](experiment-a-render-budget.md), including exact failing lines, shared payload cost and the rollout confounds. The intermediate mixed-rollout audit is retained but excluded from the final comparison.
- Saved 15 browser screenshots (1650×1100): each test opener before, then the live opener and recommendation after. Screenshot index: `/home/alp/.local/share/ghostex/i/experiment-a-screenshots.md`. Raw live verification and complete benchmark artifacts are retained at `/home/alp/.local/share/ghostex/experiment-a-2026-12-04/`.
