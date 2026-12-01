# The trope index's data

`goodwatch-webapp/server-data/trope-index.jsonl.gz` is what the tropes page (`/movies/tropes`, `/shows/tropes`,
`/all/tropes`) knows about each trope beyond its name and one-liner. The app reads it once per process, on the first
request that needs it, in slices (`app/server/browse/tropes-hub/data.server.ts`). When it is missing, has another
version, or isn't whole, the page shows the hand-written index instead and the group and letter addresses redirect to
it. The types and the parser are in `app/server/browse/tropes-hub/index-format.ts`.

The shipped file was computed on 2026-11-30 from one export. A Windmill job is meant to rebuild the same file from
Crate, the TV Tropes descriptions, and the title facts. The sections below say how to compute every field.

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
rated such shows. The other titles follow in any order, only those some trope names.

### Trope line

| Field | Meaning |
| --- | --- |
| `id` | The TV Tropes page name: `ChekhovsGun` for `.../pmwiki.php/Main/ChekhovsGun` |
| `known` | `[movies, shows]`: how many well-known titles carry it |
| `bent` | The share of its write-ups that bend it, in percent, rounded |
| `titles` | Positions among the title lines: its 12 best-known movies, then its 12 best-known shows, each the most rated first |
| `opening` | Optional. How the first paragraph of its TV Tropes description starts |
| `feels` | Optional. Three lists (movies, shows, both) of `[score, average]`, strongest first |

Only tropes with at least one well-known title have a line. A trope without a page in the app is ignored.

## Computing it

- **Members:** the rows of Crate's `trope` with `url = https://tvtropes.org/pmwiki/pmwiki.php/Main/<id>`, one title
  each (`media_type`, `media_tmdb_id`).
- **Well-known:** the title has 1,000 or more ratings, as in the title snapshot that Browse ranks.
- **Most rated:** by the title's rating count (`goodwatch_overall_score_voting_count`).
- **`titles`:** the members that are pickable, most rated first. A trope none of whose titles of a kind is pickable
  takes its released well-known ones with a poster.
- **`bent`:** a write-up bends the trope when its first words say so, as `app/domain/tropes/play.ts` reads the first 96
  characters of `content` as text (subverted, inverted, averted, lampshaded, exaggerated, downplayed, played with).
- **`opening`:** from `trope_catalog_page.description`. Paragraphs are split at blank lines and white space is
  collapsed. Take the first paragraph longer than 60 characters that doesn't start with "This page", "This trope", "The
  following page" or "The following trope". Cut it to 400 characters at a word, without an ellipsis: the app cuts at
  sentence ends. The text is TV Tropes' (CC BY-NC-SA 3.0); the page credits it.
- **`feels`:** for a kind in which the trope has at least 8 well-known titles, the 4 scores whose average over them is
  furthest above `usual`, only those at least 0.35 above it, and nothing when fewer than 2 remain.

## Checking a new file

```sh
cd goodwatch-webapp && node --test app/server/browse/tropes-hub/index-format.test.ts
```

The test reads the shipped file whole. Then open `/movies/tropes`: without the data the page says "The tricks stories
play" instead of "Tropes", and the log says `Trope index unavailable` with the reason.
