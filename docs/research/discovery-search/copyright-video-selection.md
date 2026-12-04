# Copyright fixes: disclaimer and title videos

Checked 2026-12-04. This implements the two approved fixes from
[copyright-notices.md](copyright-notices.md), without changing existing TMDB mentions
or preparing counter notices.

## Selection and coverage

Keep only TMDB entries marked `official = true` on `YouTube`, with a valid YouTube
ID. Apply the same rule to trailers, clips and featurettes. Do not fall back to
unofficial entries. The normal YouTube privacy-enhanced player and page design
remain unchanged. Version the details caches so earlier selections are not served.

A read-only catalog query, joined to existing movie/show records, found:

| Titles | With videos before | Keep with selected rule | Lose all videos | Keep with unrestricted YouTube fallback |
| --- | ---: | ---: | ---: | ---: |
| Movies | 204,721 | 50,428 | 154,293 | 188,029 |
| Shows | 25,010 | 12,926 | 12,084 | 24,653 |
| Total | 229,731 | 63,354 | 166,377 | 212,682 |

An unrestricted YouTube fallback would lose only 17,049 titles, recovering 149,328
more than this rule. That is a substantial coverage cost, accepted because the
catalog has no uploader/channel identity or embedding-permission field. Video
names and YouTube embed availability cannot distinguish authorized distribution
from fan uploads. The sample illustrates the problem: Breaking Bad's only upload
is from `itemax`; Inception's unofficial upload is from `FT Depot`. Neither is
selected. Adding a reliable, verified uploader feed would allow a safer fallback
later. These counts describe the current imported catalog, not indexed Google
URLs, and can change as imports run.

Two audited exceptions are excluded even though TMDB marks them official:

- Naruto `j2hiC9BmJlQ`: The AnimeLab upload flagged in the brief. Its authorization
  is unverified; Naruto still has two VIZ uploads. This is not a finding that
  AnimeLab's upload infringes copyright.
- Inception `aRDEd1BAdc8`: YouTube's oEmbed endpoint returns HTTP 401, so do not offer
  this upload for embedding.

TMDB's official flag is a provenance signal, not proof of rights. YouTube oEmbed
returned player markup for 129 of the 130 sampled uploads, and 401 for the one
excluded above. Every selected sample has player markup. This is a point-in-time
embedding check; regional, age, account and later removal restrictions remain
subject to YouTube's ordinary player. The whole catalog's embedding permissions
were not checked, and no new per-page network dependency was added.

## Before and after sample

The before counts come from the original three-category selection. After counts
come from executing the changed full details SQL, with the read-only database
identity, for each title.

| Title | Before | After | Source check |
| --- | ---: | ---: | --- |
| Naruto | 3 | 2 | VIZ uploads retained; flagged AnimeLab upload excluded |
| Coraline | 17 | 17 | Sample trailer: Universal Pictures At Home |
| The Boxtrolls | 13 | 13 | Sample trailer: Universal Pictures UK |
| Kubo and the Two Strings | 6 | 6 | Sample trailer: LAIKA Studios |
| ParaNorman | 33 | 33 | Sample trailer: eOnefilms |
| Inception | 13 | 11 | Warner Bros. trailer retained; unofficial and unavailable uploads excluded |
| Interstellar | 27 | 27 | Sample trailer: Warner Bros. UK & Ireland |
| The Dark Knight | 14 | 14 | Sample trailer: Warner On Demand |
| Breaking Bad | 1 | 0 | Unofficial `itemax` upload excluded |
| Game of Thrones | 3 | 3 | Sample trailer: GameofThrones / HBO |

[Machine-readable evidence](copyright-video-audit-2026-12-04.json) records the
coverage SQL and result, all sample entries before and after, and YouTube oEmbed
checks with uploader names/URLs. Queries were SELECT-only using
`goodwatch_readonly`; no local webapp was started, and no production dotenv was
loaded locally. The first exploratory counts were slightly lower because catalog
imports continued during the audit; the table uses the final joined snapshot.

## Disclaimer and validation

The disclaimer now names `goodwatch.app`, describes title information, streaming
links and YouTube embeds, and says GoodWatch does not host or stream movies or
episodes. A repository search found no other user-facing `goodwatch.com` copy;
research references to other businesses with that domain were left intact.

The video selection test exercises the actual SQL predicate for every category,
including unofficial-only titles, other sites, null official flags, malformed IDs
and both excluded uploads. Selection, cache, shaping and concurrent-error tests
pass (15 tests). Formatting passes and the baseline-aware typecheck reports no
new diagnostics (170 existing).

The full check also reports two pre-existing hook-dependency lint failures in
untouched `app/ui/tracking/EpisodeList.tsx` (lines 438 and 945; 1,519 other baseline
lint diagnostics). The broader missing-title suite has two stale statement-count
assertions: it expects four statements but awards fetching now adds four more.
Both failures were reproduced against the unchanged task base
`b826a63063ad7dcdbb36909a252cfba1df79f7e1` in an extracted copy. These failures
are separate from this change and its passing focused tests.
