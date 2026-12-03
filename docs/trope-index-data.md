# The trope index's data

`/movies/tropes`, `/shows/tropes`, and `/all/tropes` get their counts, example titles, bent rates, openings
with their links, and fingerprint summaries from a version 1 artifact. The app starts with the shipped
`goodwatch-webapp/server-data/trope-index.jsonl.gz` (built 2026-11-30, links added 2026-12-03) and checks Redis in
the background.
If neither provides a usable index, the page shows the hand-written index and group and letter addresses
redirect to it. The parser is in `app/server/browse/tropes-hub/index-format.ts`. The job's computation is
in `trope_index_format.py`.

What stays in code, so a rule can change without a new file: names, one-liners and groups
(`app/domain/tropes/catalog.ts` and `server-data/trope-profiles.json.gz`), which tropes give an ending away, what is
covered (`covered.ts`), which tropes never lead (`sensitive.ts`, `crude.ts`), whether an opening explains the trope
(`explains.ts`), and the words for scores.

## Format, version 1

UTF-8, gzip, one JSON value per line, in this order: the header, `titles` title lines, `tropes` trope lines. A change
to a field's meaning raises `VERSION`; the app refuses any other version. New optional fields don't raise it.

### Header

| Field | Meaning |
| --- | --- |
| `format` | `goodwatch-trope-index` |
| `version` | `1` |
| `built` | The day it was computed, `YYYY-MM-DD` |
| `scores` | The fingerprint score names that `usual` and `feels` refer to by position |
| `usual` | Three lists, for movies, shows, and both: the average of each score over the kind's well-known titles, 0 to 10 |
| `titles`, `tropes` | How many lines of each follow |

### Title line

`[key, title, year, poster, pickable]`

| Field | Meaning |
| --- | --- |
| `key` | 1e12 + TMDB id for a movie, 2e12 + TMDB id for a show |
| `title` | The English title |
| `year` | Release year, or null |
| `poster` | TMDB poster path, or null |
| `pickable` | 1 for a title to start from, 0 for one that only stands under a trope |

The pickable titles come first: the movies, then the shows, each the most rated first. A title is pickable when it is
released, has a poster, carries at least 20 tropes, and is among the 6,000 most rated such movies or the 3,000 most
rated such shows. The other titles follow in any order, only those some trope names. The rebuild breaks rating
count ties by title key and writes other titles in key order. It writes trope lines in page ID order.

### Trope line

| Field | Meaning |
| --- | --- |
| `id` | The TV Tropes page name: `ChekhovsGun` for `.../pmwiki.php/Main/ChekhovsGun` |
| `known` | `[movies, shows]`: how many well-known titles carry it |
| `bent` | The share of its write-ups that bend it, in percent, rounded |
| `titles` | Positions among the title lines: its 12 best-known movies, then its 12 best-known shows, each the most rated first |
| `opening` | Optional. How the first paragraph of its TV Tropes description starts |
| `links` | Optional, only with `opening`. Its links to other Main pages: `[start, end, page]` per link, `[start, end)` in UTF-16 units of `opening`, in order, none overlapping; `page` as the link spells it |
| `feels` | Optional. Three lists (movies, shows, both) of `[score, average]`, strongest first |

Only tropes with at least one well-known title have a line. A trope without a page in the app is ignored.

## Computing it

- **Members:** the rows of Crate's `trope` with `url = https://tvtropes.org/pmwiki/pmwiki.php/Main/<id>`.
  For membership and the 20-trope minimum, count each distinct page and title pair once. Separate write-ups for
  the same title and page still contribute individually to `bent`.
- **Title facts:** `movie` and `show` supply TMDB IDs, English `title`, `release_year`, `poster_path`, ratings and
  `fingerprint_scores`. Released means `release_date` for movies or `first_air_date` for shows on or before the
  build day in UTC. A title needs an English title to appear as a title line.
- **Well-known:** the title has 1,000 or more ratings, as in the title snapshot that Browse ranks.
- **Most rated:** by the title's rating count (`goodwatch_overall_score_voting_count`).
- **`titles`:** the members that are pickable, most rated first. A trope none of whose titles of a kind is pickable
  takes its released well-known ones with a poster.
- **`bent`:** a write-up bends the trope when its first words say so, using the Browse conversion of
  `substr(content, 1, 96)` through `trope-text.ts` and `play.ts` (including subverted, inverted, averted,
  lampshaded, exaggerated, downplayed and played with). Empty heads contribute no write-up. With no
  write-ups, the result is 0. Percentages round to the nearest integer, with ties rounded up.
- **`links`:** from `trope_catalog_page.description_doc`, whose blocks carry TV Tropes' links. The opening is laid
  over the document's paragraphs and list items (spaces, quotes and the cut may differ) and keeps the links whose
  words it holds whole: a link the cut goes through is left out. Every link to a Main page counts, spelled as the
  link spells it (TV Tropes reads names in any case); a link to the trope itself, to a work, a creator or another
  namespace is left out. The app decides where a link goes: a trope with a page and a well-known title of the page's
  kind, so a page the directory gains later needs no new file. The description hash covers the plain text only: a
  link whose target changes while the words stay is refreshed when the text next changes. The document's blocks come first in its sorted keys, so its first 8,192 characters hold the opening's
  paragraph (all 22,710 openings of 2026-12-03).
- **`opening`:** from `trope_catalog_page.description`. Paragraphs are split at blank lines and white space is
  collapsed. Take the first paragraph longer than 60 characters that doesn't start with "This page", "This trope", "The
  following page" or "The following trope". Cut it to 400 characters at a word, without an ellipsis: the app cuts at
  sentence ends. The text is TV Tropes' (CC BY-NC-SA 3.0); the page credits it.
- **`usual` and `feels`:** use the 74 `CoreScores` in model order. Average each score over the well-known titles
  with that value. A score with no observations has a serialized baseline of 0 and is skipped for `feels`.
  For a kind with at least eight well-known members, keep up to four scores whose averages are at least 0.35
  above the unrounded baseline. Use score order for ties and omit lists with fewer than two qualifying scores.
  Round displayed averages to one decimal, with ties rounded up.

## Windmill rebuild

`f/sync/copy/trope_index` uses Redis for its lock, checkpoints, and publication. The page list is the
generated module `f/sync/copy/trope_index_pages.py` (too large for a Windmill variable). Regenerate it with the following
command when the app's page directory, HTML entities, or shipped file changes; a test fails until you do. It includes the catalog and written page IDs
after the app's slug collision rules, the app's HTML entity table, and the fallback counts for the first publication.

```sh
cd goodwatch-webapp && node app/server/browse/tropes-hub/page-manifest.ts
```

The proposed schedule is **23:17 Europe/Berlin daily**, disabled in source. The checked-in schedules and
[archived Windmill inventory](implementation/auth/cratedb-production/20261026-operation-contexts/q46-window-research.md)
place vector copy at 21:30, the bulk TMDB daily copy at 22:00, and embedding at 23:45. In the archived timings,
the 22:00 copy finished by about 22:27. The proposed Crate read window ends around 23:27, before the next
hourly Buzz slot in either Berlin offset. Frequent small jobs still run. The inventory is historical and should
be checked against the live schedule before enabling.

### Reconciliation and checkpoints

- **Membership.** Assign Main page IDs to 1,024 stable SHA-256 buckets, with at most 48 URLs per query.
  Read membership keys in TMDB ID order, requesting at most 1,001 rows and deferring all rows at a
  full page's last TMDB ID to the next query. This detects deletions. Buckets keep each page's sweep
  and entity table version, timestamp, description hash and opening, plus parallel arrays of title
  IDs, 64-bit signatures of the source names, write-up counts and bent counts. The signatures detect
  additions or deletions of aliases for the same title and URL. Adding a page starts work for that URL
  in its own bucket. A removed page drops out of the build.
- **Write-ups.** The `trope` schema has no content hash. Its `content_length` cannot distinguish edits
  of the same length. The copy job stamps `updated_at` on every upsert and re-upserts every trope of a
  re-crawled title, even when the head is unchanged. The job checks the stamp against each batch's
  last read start, with ten minutes of overlap for visibility and clock skew. It reads the 96-character
  heads for new, changed or undated title-and-URL pairs, including any aliases of those pairs. A change
  in the entity table refreshes cached pages with the paged head projection alone and reuses their
  openings. That projection also returns membership keys. Each run reserves up to 1,001 rows before a
  head query against a separate **200,000-head daily cap**. Hitting a budget preserves the in-flight
  TMDB ID cursor and compact counts for the next run.
- **Descriptions and title facts.** Compare `trope_catalog_page.description_hash` by URL before reading
  changed descriptions, up to eight prefixes of 32,769 UTF-16 units per statement, each with the first 8,192
  characters of its description document for the links. A prefix with no determinable opening leaves that field
  absent for the trope. Pages checkpointed before links were read (two-field openings) get theirs from the
  documents alone, one statement per bucket of up to 48 URLs, before the artifact is built. Title facts select the 74 typed
  `fingerprint_scores['…']` subcolumns in model order, as in `title_snapshot.py`, with 400 rows per
  query. Read all well-known titles for the baseline, and look up lower-vote members if a pickable
  quota is unfilled. Title page boundaries survive a lost page and let the job repair just its range.
- **Redis.** Checkpoints expire after 90 days, more than two planned sweeps even at full head load.
  The current publication and an expiring copy anchor the sweep ID. Each surviving bucket can
  advance independently if a neighboring key is evicted. An offline sample scaled to 3.8 million pairs came to 24–30 MiB of gzip
  bucket data with 5–20% distinct name signatures and repetitive sample openings, or 52 MiB with all
  distinct signatures. Allow roughly 30–60 MiB for buckets with production opening text, plus the active
  bucket, compressed title pages and any completed artifact awaiting publication. Title page keys are
  removed after publishing. These figures exclude Redis allocation overhead and current/previous
  publications.

### Crate load

The job uses one PostgreSQL-wire session on the first configured Crate host's private port 5432, sets
server-side `statement_timeout` to four seconds, and runs without query retries. The shared
`f/db/cratedb.py` connector uses independent HTTP SQL requests and its read timeout bounds the client's
wait. It cannot carry the session's statement timeout across requests. The wire code uses the same
host list and credentials as the shared connector.

The job sleeps 250 ms between ordinary statements. A read at or above **1.5 seconds wall time** triggers
a two-second pause, then four seconds if the next read is also slow. Three consecutive slow reads,
five in a run, a statement timeout, a source read error, or non-green or unknown `sys.health` stop
the run. Check health before data reads, about once per minute and before saving a completed artifact.
The measured membership pages took 90–245 ms server time and 350–530 ms wall time for 1,001 rows,
so the threshold is about 2.8× the highest observed wall time. A measured 300-head read took 27 ms
server time. All 5,773 sampled membership rows had an `updated_at` stamp.

The per-run caps are **620,000 membership metadata rows**, **200,000 head rows**, **1.25 million
total result rows**, **128 MiB estimated JSON result bytes**, **1,600 read statements** or **10 minutes
before starting another read**, whichever comes first. The last response can cross the total row or
byte threshold and the last query can finish after the time cap. The two projection-specific row caps
reserve a full response in advance. Peak Crate concurrency is **one**.

For planning, let `R` be re-crawled titles per day, `K` the mean number of their in-directory write-ups
re-upserted, and `D` the days between visits to a bucket. Across a sweep, expect up to roughly
`min(3.8 million, R × K × D)` distinct touched rows if crawl writes are spread across buckets.
Amortized across days, sparse churn adds about `R × K` head rows per daily run, before adjustments
for repeat crawls, overlap, aliases, undated rows and new rows. Head rows follow writes, regardless
of whether text changed. Sparse changes can still touch most membership pages and incur one head
query per affected page. Heavy or concentrated churn can lengthen the sweep. The head cap applies
regardless of the number of touched or undated rows.

| Slice | Statements | Result rows | Estimated JSON | Wall time |
| --- | ---: | ---: | ---: | ---: |
| Steady, negligible churn | 800–900 | 570k–620k | 60–86 MiB | 8–10 min |
| Steady, 100 re-crawled titles/day × 50 write-ups, dispersed | 900–1,150 | 350k–460k, about 5k heads | 37–65 MiB | 9–10 min |
| Steady, 1,000/day × 50, dispersed | 900–1,150 | 390k–500k, about 50k heads | 43–74 MiB | 9–10 min |
| Bootstrap, including heads and descriptions | 600–750 | 370k–405k | 50–100 MiB | 6–10 min |
| Entity refresh, cached page openings | 220–280 | Up to 200k heads | 29–46 MiB | 2–5 min |
| Title facts, 10k–40k rows | 27–104 | 10k–40k | 4–25 MiB | 20–130 s |

These estimates use 3.8 million in-directory rows, the observed membership wall time, assumed 200–350 ms
wall time for ordinary head and catalog queries, pauses, and JSON payloads as a proxy for wire bytes.
Title wall time assumes 400–1,000 ms per 400-row query before the pause. The title phase shares the
same daily caps. Expect about 7–12 runs for an ordinary sweep and around 20–25 for bootstrap or a
complete entity refresh with full head budgets, with additional runs if time, bytes or source health
bind first. The exact head lookup plans, title timings, Redis footprint and live crawl rate still need
production measurements.

### Publication and app refresh

The job stores the completed artifact, then writes chunks of up to 1 MiB to
`trope-index:artifact:<version>:<n>`, re-reads them, checks SHA-256, and parses the version and counts.
Redis changes `{trope-index}:current` atomically while checking lock ownership. The pointer includes
the build day and the SHA-256 of sorted unique page IDs joined by newline, along with format,
generation, length, chunk count, checksum, record counts and previous generation. Keep the current
and previous chunks. The shrink guard compares title and trope counts to the previous publication
or the shipped baseline on bootstrap. If either count drops by more than 5%, the run fails and
retains the completed artifact. An operator can rerun with `force: true` to publish that result
without re-reading Crate. Version, checksum and format validation still apply.

Requests use the shipped file or the current in-memory hub while the app checks Redis in the background.
It checks at most once per minute per active process. A Redis candidate must be at least as recent as
the shipped file. It must also match the deployed page directory hash or contain a record for all but
0.5% of the deployed pages. With a matching directory, a page without well-known titles can be absent, as the
format specifies. The app verifies that the file's build day and counts match the pointer, and prepares
the replacement hub in slices. An incompatible or failed candidate leaves the existing hub in
place, and the same failed generation is tried again after 15 minutes. Published chunks have no expiry: the cache evicts keys that do.

The dependency locks follow the neighboring Python 3.12 lock format. To regenerate the
workspace-resolved locks, run these from `goodwatch-flows/windmill` with the GoodWatch workspace
configured.

```sh
wmill script generate-metadata --lock-only f/sync/copy/trope_index.py
wmill script generate-metadata --lock-only f/sync/copy/trope_index_format.py
```

### Adding the links to the shipped file

The shipped file got its links on 2026-12-03 without rebuilding the rest: `description_doc` for its 22,710
openings, read 200 URLs per statement one at a time with a pause between statements (250 ms, two seconds after a
read over 1.5 s; a read over three seconds stopped it), then `trope_index_format.opening_links`, the
same code as the job: 16,209 openings carry 41,783 links (+0.57 MB gzipped). `links` is a new optional field, so the version stays 1:
an app without it reads the new file and an artifact with it, and this app reads files and artifacts without it.

## Checking a new file

```sh
cd goodwatch-webapp
node --test app/server/browse/tropes-hub/{index-format,artifact}.test.ts
```

The test reads the shipped file whole. Then open `/movies/tropes`: without the data the page says "The tricks stories
play" instead of "Tropes", and the log says `Trope index unavailable` with the reason.

To compute a small fixture and compare its title records, member counts, example title keys, bent rate,
opening, and optional feels against the shipped file, run the following command from the repository root.

```sh
PYTHONPATH=goodwatch-flows/windmill python -m f.sync.copy.trope_index \
  --dry-run goodwatch-flows/tests/fixtures/trope_index_dry_run.json \
  --shipped goodwatch-webapp/server-data/trope-index.jsonl.gz
```

The fixture uses synthetic ratings and write-ups. It checks the artifact contract and selected shipped values.
`goodwatch-flows/tests/test_trope_index.py` covers the remaining computation, checkpoints and publication
with fixture Crate rows and in-memory Redis.

**Measured first run (2026-12-01, 18:22, production):** 671 statements, 402,598 rows (200,729 memberships, 199,547
heads), 64 MB, 227 s, no slow statement, worker peak 66 MB, one statement at a time; it stopped at the 200,000-head cap
after 52 of 1,024 buckets, so bootstrap takes about 20 runs. Redis: 1.4 MB for those buckets (about 28 MB in all). The
cache nodes use `volatile-lfu` with 3.8 of 7.5 GB used; they have evicted keys before, so a checkpoint can be lost.
