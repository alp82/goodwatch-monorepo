# Sitemap

How the sitemap files in `goodwatch-webapp/public/sitemaps/` are made, checked, and published. Built for [Regenerate the sitemap with honest dates, on a schedule](https://github.com/alp82/goodwatch-monorepo/issues/351).

## The weekly schedule

```sh
cd goodwatch-webapp/scripts
make sitemaps-checked
```

Windmill runs `f/seo/regenerate_sitemaps` automatically every Saturday at **03:00 UTC** with `dry_run: false`. The schedule lives in Windmill only, like the other schedules, and is not deployed from git; change it in the Windmill UI. The command above remains the manual fallback.

Deploy the updated `f/seo/regenerate_sitemaps` wrapper with these generator changes: it must download the previous XML artifacts, the selection/person/blog helpers, and the blog post list. The weekly schedule itself is unchanged.

The job downloads the existing generator, its helpers, category definitions, blog post list (`goodwatch-webapp/app/content/blog/posts.json`), and URL checker from one pinned `main` revision. Each file keeps its repository path, so the generator finds them where it finds them locally. The job fails when one of them is missing on `main`. It uses the existing `u/Alp/CRATE_HOSTS`, `u/Alp/CRATE_USER`, and `u/Alp/CRATE_PASS` workspace variables; it does not keep a second copy of the generation or checking rules.

The job reads the GitHub token from the secret Windmill workspace variable **`u/Alp/GITHUB_SITEMAP_TOKEN`**, which the schedule's execution identity must be able to read. Use a fine-grained GitHub personal access token restricted to **alp82/goodwatch-monorepo**, with **Contents: read and write** (and GitHub's required Metadata read access). No workflow or administration permissions are needed. The token's identity must be allowed to commit to `main`; repository rules can reject that operation. Keep the value out of git and renew it before expiry.

The scheduled invocation sets `dry_run: false`. Preview/manual invocations default to `dry_run: true`: they generate and run the full live check, report the URL count and changed paths, and never retrieve the GitHub token or write to GitHub. Allow about 55 minutes, up to 80 when the site is busy; the job timeout is four hours.

The command takes about 55 minutes and does three things:

1. It writes the sitemap files to a temporary directory.
2. It reads the live `robots.txt`, then requests every listed URL on https://goodwatch.app once, 2 seconds apart. A URL passes when it answers 200 without a redirect, the page's `<link rel="canonical">` equals the listed URL, neither a robots meta tag nor an `X-Robots-Tag` header says `noindex`, and `robots.txt` lets Googlebot fetch it. A URL that `robots.txt` disallows fails without being requested. A page whose HTML is larger than 2 MB gets a warning but passes: Google reads only the first 2 MB, so links and text after that point are lost. The check names itself in its user agent and runs no script, so while a crawler flood overloads the site it gets the same busy answers as any anonymous client (the overload shedder's 503, the proxy's 429); there is deliberately no allowlist, since a scraper could send the same user agent. A busy answer (429, 502, 503, 504, or none) says nothing about the page: the next request waits 10 seconds, and the URL is asked again after the first pass, in rounds 1, 5 and 15 minutes later. It fails only when every one of its four answers was busy. When more than half of at least 100 requests got a busy answer, the site is down rather than shedding a moment's load: the check stops at once and fails with its summary instead of running into the job's timeout. Any other failing answer (404, 500, a redirect, noindex, a wrong canonical) fails at once. One exception: a title page that the live title sitemaps don't list yet answers `noindex` until the deploy that serves the new files, so for such a title `noindex` is expected and every other rule still applies (`read_live_titles` in `check_sitemap_urls.py`; when the live files can't be read, nothing is excepted). Busy `robots.txt` answers are retried the same way, after 10 seconds, 1 and 5 minutes. From November 2026 to the fix in December, the scheduled runs failed on 80 to 130 such busy answers out of about 1,350 URLs and committed nothing.
3. When every URL passes, it dates each URL from what its page shows (see [Dates](#dates)), updates `scripts/sitemap_lastmod_state.json`, and replaces the files in `public/sitemaps/`. When one fails, it changes nothing, prints each failing URL with its reason, and names the directory that holds the rejected files.

## What it needs

- `uv` and `make`.
- `goodwatch-webapp/scripts/.env` (or `goodwatch-webapp/.env`) with `CRATE_HOSTS`, `CRATE_PORT`, `CRATE_USER`, and `CRATE_PASS` for the production database. The generator only reads.
- Network access to the database and to https://goodwatch.app.

The static landing URLs include `/hot`, `/map` and `/awards`. Only the awards hub is listed: which ceremonies get a page depends on a density check over the TVDB rows (`app/domain/award-pages.ts`), and the hub links the body pages, which link their ceremonies and categories. Change the generator and committed static XML together; the live check rejects redirect sources. `/watch/*` stays out of the sitemap and carries `noindex, follow`.

## Publishing

The files are tracked in git, and every update to `main` deploys the webapp through the existing Coolify integration.

On a passing scheduled run, Windmill uses the GitHub Git API to create a single commit containing only changed `public/sitemaps/sitemap*.xml` files (including removal of obsolete generated files) and the lastmod state `scripts/sitemap_lastmod_state.json`. The message is `chore(seo): regenerate the sitemap on <UTC date> (#351)`. Unchanged output produces no commit. A failed check fails the job visibly and publishes nothing. A concurrent change to `main` that touches the generator, the sitemap files or the state makes publication fail safely; rerun with fresh sources. Other concurrent commits are built on. Review failures in the Windmill job log.

For the manual fallback:

1. Review the change with `git diff goodwatch-webapp/public/sitemaps`.
2. Commit the files and push to `main`.
3. If the set of files that `sitemap.xml` lists has changed, the owner resubmits `https://goodwatch.app/sitemaps/sitemap.xml` in Search Console. Changed URLs or dates inside the listed files need no resubmission.

## One list for the sitemap and the robots tag

Only the pages the sitemap lists are indexable, to keep the indexable set small: the homepage and landing pages, the blog posts, the Browse pages of `sitemap_browse.xml`, and the 1,000 title pages. Every other public page answers 200 with `noindex, follow`, keeps its canonical link, and stays crawlable (no `robots.txt` rule), so a crawler still sees the tag and follows the links. That covers every other title page, person pages, trope pages (all of them, including the ones with our own intros), Discover with a kind, a filter or a query, later pages of a list, awards bodies and ceremonies, "New on your services", member profiles, `/terms`, and a title's sub-pages.

A page reads its answer from the same files, so the sitemap never lists a page that says `noindex`, and no indexable page is missing from it:

- Landing pages: `LANDING_PATHS` in `goodwatch-webapp/app/domain/listed-pages.ts`, which a test keeps equal to `sitemap_static.xml` (without the blog) and so to `STATIC_ROUTES`. `buildMeta` indexes a page whose canonical address is one of them, with no query. Add a landing page to both lists together.
- Titles: the site reads `sitemap_movie_detail_0.xml` and `sitemap_show_detail_0.xml` from the build it serves (`app/server/listed-pages.server.ts`). A title page is indexed while the deployed files list its canonical path, so the commit of new files and its deploy move the robots tags with them.
- Browse: a Browse page is indexed while the Browse sitemap the site answers lists it (`isListedBrowsePath` in `app/server/browse/sitemap.server.ts`). Every process answers, and follows, the last complete sitemap any instance stored in Valkey, read again every 10 minutes; only a process that finds none answers its own build.
- Blog: `/blog` and a post are indexed while the deployed `sitemap_static.xml` lists them (`isListedStatic`); a draft is always `noindex, nofollow`.

The ten titles of the owner's five-page test are pinned: `PINNED` in `scripts/sitemap_query.py` and `PINNED_TITLE_PATHS` in `listed-pages.ts`. The generator keeps them in the cohort whatever the selection says (eligible or not), and the site indexes them in any case.

## What the files list

| File                                                              | Content                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| `sitemap.xml`                                                     | The index that Search Console has. It lists the URL sets below.    |
| `sitemap_static.xml`                                              | The landing pages, then `/blog` and every blog post.               |
| `sitemap_categories.xml`                                          | The category pages of movies and shows.                            |
| `sitemap_movie_detail_0.xml`                                      | 700 movie pages.                                                   |
| `sitemap_show_detail_0.xml`                                       | 300 show pages.                                                    |
| `sitemap_index_movie_detail.xml`, `sitemap_index_show_detail.xml` | Legacy indexes, kept for their earlier Search Console submissions. |

### Title selection and stability

**Frozen while the indexable set is small (2026-12-18).** A title page is indexed exactly while it is listed, so every swap would flip one page to `noindex` and another to `index`. The monthly attention review is off (`ATTENTION_SWAPS = 0` in `sitemap_selection.py`): the cohort keeps its 1,000 titles, and only a title that leaves the eligible pool is replaced. A title added that way answers `noindex` until the deploy that serves the new files; the live check expects that (see below). The rest of this section describes the selection as it was built.

The owner-approved policy (2026-10-18) retains the vote (>5,000), poster, release-year and 30-day details freshness checks. It requires a nonempty synopsis, release/first-air date no later than selection time, adult not true, normalized overall score at least 60, and movie status Released. Shows exclude Talk, News, Soap and Reality, plus Kids with 300 or more episodes. Unknown adult flags remain eligible; unknown release dates do not.

The initial cohort fills 630 movie and 270 show core slots by aggregate GoodWatch vote count descending (TMDB ID ascending for ties), then 70 and 30 attention slots by TMDB popularity descending from the rest. Those measures are cross-source aggregate votes and popularity, respectively.

A `goodwatch-selection` JSON comment in each committed title sitemap records policy version, core IDs, attention IDs and attention review month. Both commands read the previous committed XML; no independent state store or database writes are needed. A sitemap without the comment bootstraps the approved policy once. Corrupt or inconsistent state fails generation rather than silently resetting the cohort.

Eligible core members are retained indefinitely, even when their ranking drops. There are **zero discretionary core replacements**. Missing or newly ineligible members are replaced immediately by eligible vote-ranked titles, preserving attention occupants where possible. Attention members are retained within the UTC calendar month. The first successful run of a new month reviews popularity and replaces at most 35 movies and 15 shows (5% of each total); mandatory ineligibility replacements are exempt from that discretionary cap. Vacancies are filled immediately. A failed live check publishes neither files nor selection state, so a failed monthly review can be retried.

The 30-day freshness filter stays in effect as requested. Investigate/refresh an established title before accepting a freshness-only removal. Broken, redirected or otherwise failing live pages block publication; fix/refresh their catalog data and rerun. The generator does not hide live failures by silently dropping URLs.

### Person pages

Not listed since 2026-12-18: person pages say `noindex, follow`. `create_person_sitemap` writes nothing, and stays because the Windmill job calls it. Before that, thirty people are selected from top-five billed cast and directors of the selected title cohort. A person needs distinct credits on at least three cohort titles, a nonempty name, a portrait, positive popularity and adult not true. That provides substantive filmography pages and links from the selected titles. The initial list ranks by person popularity descending, then TMDB ID ascending; duplicate people and duplicate credits do not consume slots. Existing eligible members from `sitemap_people.xml` remain indefinitely; only vacancies are filled. Person URL entries are dated by their fingerprints (see [Dates](#dates)). Every URL passes the same live status/canonical gate before publication; a failed person URL blocks the entire run.

### Member profiles

Not listed since 2026-12-18 (`PROFILES_IN_SITEMAP = False`): profile pages say `noindex`. Before that, the weekly job included eligible public profiles. The generator checks the account,
handle, public score count and earlier profile notice. Members who claimed a handle before 2026-10-23 02:30 UTC
must have confirmed Who sees what. Hiding scores from guests excludes the profile. The Similar taste banner
doesn't affect indexing.

Windmill checks each public URL for a 200 response, a matching canonical link and permission to index it.
It drops profiles that return 404, 410 or noindex, removes the file and index entry if none remain, and stops
publication on unexpected failures. The sitemap contains no personal match lists or share lists.

### Blog posts

`goodwatch-webapp/app/content/blog/posts.json` is the single list of blog posts. Each entry has a `slug`, a `published` date, and an `updated` date, as `YYYY-MM-DD`, and optionally `"draft": true`. `sitemap_blog.py` reads it, and `create_sitemaps.py` adds the URLs of the posts that aren't drafts to `sitemap_static.xml` after the landing pages:

1. `https://goodwatch.app/blog`, dated with the newest `updated` date of those posts.
2. `https://goodwatch.app/blog/<slug>` for each of them, sorted by slug, dated with its own `updated` date.

A draft renders at its address with robots `noindex, nofollow`, for a preview, and is left out of the sitemap, of `/blog` and of the feed. `/blog` without a listed post is `noindex` too, so it stays out of the sitemap until the first post is published. Publishing a post means removing its `draft` flag and setting its dates.

A post's author sets `updated` only when the post visibly changes, so the date is evidence of a visible change, as the dating rule requires. The blog index lists the posts, so it changes visibly whenever a post is added or updated, and the newest `updated` date dates that change. Without the file, with an empty list, or with drafts only, the set has no blog URLs.

Generation fails, and writes no static set, when an entry has a slug that does not match `^[a-z0-9]+(?:-[a-z0-9]+)*$`, a date that is not a real `YYYY-MM-DD` day, an `updated` date before `published`, a `draft` value that isn't `true` or `false`, or a slug that another entry already has. A published post's `updated` date also may not be after today (UTC). Fix `posts.json` and rerun.

The blog URLs are part of the existing static set, so the files that `sitemap.xml` lists stay the same and Search Console needs no resubmission. Blog URLs pass the same live check as every other URL: each page must answer 200 with a canonical link equal to its listed URL.

### Count policy

The title cap stays at **1,000 until at least 70% of listed titles are indexed**. After that threshold, add **250 titles at a time**, reviewing indexing before each further increase. This is an operating rule, not automatic growth logic.

Which titles are listed, and why, is explained in `goodwatch-webapp/scripts/sitemap_query.py`. A title page answers 404 once TMDB deletes its id, and only a new run drops it. That is the reason for the weekly run.

## Dates

Every URL entry carries a `<lastmod>`: the day what its page shows last changed. It comes from a fingerprint of the page's significant public content, never from a refresh clock. `tmdb_details_updated_at` and `dna_updated_at` advance on refreshes and vector repairs that change nothing visible (see the 2026-10-18 investigation below), so neither is used.

| Pages                                                              | Fingerprint                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Where                                                              |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Titles (`sitemap_movie_detail_0.xml`, `sitemap_show_detail_0.xml`) | The page's own loader data (`window.__remixContext` in the HTML the live check reads anyway): title, tagline, synopsis, genres, dates, runtime, certifications, advisories, languages, countries, tropes, poster and hero backdrop, outside links, scores rounded as shown (percentages whole, ten-point scales to one decimal), the title analysis, cast with characters, crew, the offers of the page's country (service, type, quality), the countries that have any offer, videos, awards, the collection, and seasons with episode counts | `scripts/sitemap_fingerprint.py`, `title_fields`                   |
| People (`sitemap_people.xml`)                                      | Name, portrait and department, the filmography groups with their sizes, and their titles (as sets) where a group shows all of them, characters, awards and the role/genre facets                                                                                                                                                                                                                                                                                                                                                               | `scripts/sitemap_fingerprint.py`, `person_fields`                  |
| Landing pages (`sitemap_static.xml`)                               | The git blob hash of the route module (`STATIC_ROUTE_FILES`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `scripts/sitemap_fingerprint.py`                                   |
| Blog                                                               | The post's `updated` date in `posts.json`, as before                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `scripts/sitemap_blog.py`                                          |
| Browse (`sitemap_browse.xml`, built by the site)                   | A place's well-known titles as a set (which of them lead the page follows popularity); for an index, its places; for a trope list or an uncatalogued trope page, its size                                                                                                                                                                                                                                                                                                                                                                      | `app/server/browse/sitemap.server.ts`, `sitemap-lastmod.server.ts` |

**Browse eligibility.** Trope pages and the trope indexes are no longer listed (2026-12-18), and say `noindex, follow`. A place joins the list with 24 well-known titles and leaves it below 20 (`KEEP_LISTED_TITLES`), and a listed streaming index stays while its country's availability loads, so a count moving around the line doesn't flip a page between builds. Four-segment paths (streaming service pages, blends) stay off the list and so say `noindex, follow`. Before 2026-12-18 single-trope pages showing a TV Tropes opening or full prose carry `noindex, follow` and stay off the list. Our own intros replace both layouts: `server-data/trope-descriptions.json.gz` maps a TV Tropes page ID to text in the four-mark format of `app/domain/tropes/markup.ts` (links as `[anchor](Main/PageId)`, `*italics*`, `**bold**`, `||spoiler||`; blank lines separate paragraphs). A page with our own intro drops `noindex` under the existing title-count and kind rules, but stayed off the list until the SEO gate on December 18, 2026, which took every trope page off the list.

**Title images.** The December 9 change to Remix document images wrapped poster and backdrop paths in fetchable URLs. The fingerprint compares the underlying TMDB files using the December 12 representation so equivalent paths, wrappers and size variants retain the existing dates.

Left out on purpose: popularity and anything it picks (a person's known-for row, the dozen titles a large filmography group shows, which titles lead a Browse page), vote and rating counts, prices and other countries' offer counts (some change most weeks), refresh clocks, other titles' data (the related map, Similar, the genre row), the viewer's own marks, offer links (they carry tracking parameters), the extra backdrops (a sample that changes between requests), and orders that follow popularity or that the database doesn't fix (videos and awards are compared as sets). Change the field lists only in `sitemap_fingerprint.py`; raise `FIELDS_VERSION` with a deliberate change, and the next run keeps every stored date while it stores the new hashes.

**State.** `scripts/sitemap_lastmod_state.json` holds each listed URL's hash and date, and the weekly job commits it with the sitemap files. A URL keeps its date while its hash stays and gets the run's UTC day when the hash changes. A URL that leaves the sitemap leaves the state. A page without readable loader data in one run keeps its stored entry, or gets the run's day; when more than 5% of the title and person pages have none, the page data changed shape and the run fails instead of freezing every date. The Browse dates live in Valkey (`sitemap:browse-lastmod:v1`, one `"<hash> <day>"` per path, no expiry, so neither eviction nor a restart drops it). The site updates them whenever it builds the Browse sitemap for a new title snapshot. A build while a country's availability is still loading reads the dates but stores nothing, and is built again after 10 minutes. Every process answers the last complete sitemap any instance stored in Valkey (`sitemap:browse-xml:v2`, a week), read again every 10 minutes, and its Browse pages follow that list; only a process that finds none answers its own last build. Right after a restart the countries' availability loads one at a time for about 15 minutes, and a cold build lists only about 100 of the roughly 1,700 streaming pages.

**First dates (owner decision, 2026-12-05).** No content history exists. Title, person and Browse URLs start with the day of the first fingerprint run (December 5, 2026). That week changed every title page's template (the video selection on December 4, among others), so the date is defensible for all of them. A landing page without state starts with the day git last changed its route module. After that, a date moves only when the fingerprint changes; a weekly run never stamps every URL with its own day.

**Index dates.** An index entry dates the referenced XML file, independently of its pages. The generator snapshots the previous files and their index dates before writing. A byte change (including a changed URL, membership or date) gets today's UTC date; identical bytes retain the previous index date. An unchanged file without a known previous date stays undated until its first observed change. Both master and legacy indexes use this rule. `sitemap_browse.xml` is built by the site, so its index entry carries the newest lastmod of its URLs when the job runs (or its previous index date when the site can't be read).

The manual command compares against `public/sitemaps/`, including when `--output-dir` writes to a temporary directory. Use `--previous-dir` to override the baseline. Windmill downloads the previous XML files and the state from the same pinned `main` revision as the generator. No filesystem modification times or maximum title dates are used.

### Timestamp investigation (2026-10-18)

Read-only CrateDB queries using the unchanged selection found DNA timestamps for all 700 movies and 300 shows (681 movies and 291 shows dated September 25 or later). Catalog-wide, 164,614 of 1,262,680 movies and 87,126 of 234,765 shows had DNA timestamps. The copy reads MongoDB's `updated_at`; `f/dna/generate/vectors.py` and `release_fresh_dna` in `f/dna/generate/fetch.py` advance it when storing repaired vectors, even without changing the analysis. Analysis generation also saves without a significant-content equality comparison. A current database snapshot cannot establish which historical updates changed visible content, so title entries had no date until the fingerprints above (December 2026).

## Other commands

- `make sitemaps` writes the files straight into `public/sitemaps/`, without the check.
- `uv run check_sitemap_urls.py` checks the files that are in `public/sitemaps/` now.
- `make sitemaps-test` runs the unit tests. They need no database and no network.
- `uv run check_sitemap_urls.py <dir> --fingerprints <file>` writes each passing URL's fingerprint; `uv run create_sitemaps.py --output-dir <dir> --apply-lastmods <file>` then dates the files in `<dir>` and updates the state. `make sitemaps-checked` runs both.
