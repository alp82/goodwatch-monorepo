# Community badges, recap and leaderboards

Status: draft for the owner's approval. Owner answers Q32–Q38 folded in on 2026-12-12. No GitHub issues yet.

Source of truth for decisions: the community exploration brief (Achievements picks, Q9, Q14, Q24–Q26, Q29, Q30,
R3.x) and the owner's answers to this spec (Q32–Q38). Prototypes: `/prototype/community-achievements` (round 3,
84b037a09) and, for the earned banner, `/prototype/badge-earned` (local only, not on goodwatch.app).

Follows, blocks and the opt-out come from the [community follow spec](../community-follow/README.md): the tables
`doc.user_follow` and `doc.user_block`, the server modules in `app/server/community/` (`followingIds`, `hiddenFrom`),
and `sharesWithMembers(visibility, part)` in `app/domain/community.ts`. This spec reads them and doesn't redesign them.

Paths below are relative to `goodwatch-webapp/app` unless they start with `goodwatch-flows/` or `docs/`.
`crate_schemas.py` means `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`.

## Goal

Give members identity and fun for the things that teach GoodWatch their taste: honest scores, titles outside their
usual, shows seen through, reviews and lists. Badges live on the profile, a short moment marks each new step, a yearly
recap tells the year as story cards, and monthly leaderboards keep it moving. Nothing rewards raw volume: a member who
scores 300 titles in an evening earns no more than one who scores 20 carefully.

## Decisions

| Ref | Decision |
|---|---|
| Q14 | Badges that reward taste-useful actions, a yearly recap, leaderboards among people you follow, challenges later. |
| Picks | Badges only: no levels, no XP. |
| Q24 | The badge page is "calm marks": every badge as a mark, grouped by what it rewards. Each badge has its own duotone colour pair; earned badges are muted duotone, never grey. |
| Q24 | A badge step the member hasn't opened yet is at full colour with a soft pulse and a New label. It's the one loud state. A badge not earned yet is an outlined disc with its progress in the badge's colour. |
| Picks | The recap is tap-through story cards, "more like Spotify Wrapped". |
| Picks, Q29 | Earning a step shows a banner in the badge's own colour, not amber. |
| Owner, 2026-12-12 | No "x more for a badge" progress banners anywhere. The banner for a step reached floats above the page. |
| Q48 + owner note | The banner sits at the top. Every action is in it (Share, See badge, close); no timer, and it doesn't expand into a card. For now there's no badge share card: Share links to a badge page whose preview is an Open Graph image. Several steps at once never use tabs. |
| Q49 | Several steps at once show as separate bars, one under another. |
| Q50 | A shared badge's link preview is "the badge, big". |
| Picks | Leaderboards both among people you follow and for everyone, over a date range, never all time. |
| Q25 | One category set: reviews, helpful reactions, good calls, share lists, shows finished, seasons finished, hidden gems. |
| Q26 | Boards open on This month. This week and This season are one tap away. |
| Q9 | Opting out stops a member's scores, Wishlist and seen titles from showing to others. Their ratings still count in anonymous totals that meet `/stats` group sizes. |
| R3.3 | A block hides both members from each other everywhere, boards included. |
| R3.5 | MCP reads only for community: no MCP writes. |
| Q30 | Write this spec next. |
| Q32 | Badges are their own profile part. |
| Q33 | "Took a chance" and "Happy surprise" backfill from today's match. |
| Q34 | The recap opens on January 1 and covers the whole year. |
| Q35 | An Everyone board shows only with at least 10 members with a value. |
| Q36 | Weeks, months and seasons start in UTC. |
| Q37 | No "Compared tastes" badge. |
| Q38 | Existing members get one Inbox line when badges launch. |

## Glossary

Proposed entries for `CONTEXT.md`:

- **Badge**: an achievement on a member's profile, with one or more **steps** (10, 50, 100… scores). A badge step is
  *reached* once and *seen* when the member opens it. "Badge" never means a count on a button: the New episodes
  signal keeps avoiding the word.
- **Recap**: a member's year on GoodWatch, as story cards. Avoid: Wrapped, Year in review.
- **Leaderboard**: a ranking of members for one category over one range (week, month, season). Avoid: Ranking, Top members.

## Badges

Thirteen badges in four families, as in the prototype without "Compared tastes" (Q37). Colour pairs (light, deep) are
fixed per badge and live with the definitions in a new `domain/badges.ts`, beside `domain/taste-rules.ts`.

| Badge | Family | Steps | What earns a step | Data |
|---|---|---|---|---|
| Taste ready | Scoring | 5 | 5 liked titles (`LIKED_FROM`, `MIN_LIKED` in `domain/taste-rules.ts`) | `user_score` |
| Scores | Scoring | 10, 50, 100, 250, 500, 1000 | Titles scored, each title once | `user_score` |
| Full range | Scoring | 8 | 8 different score values used | `user_score.score` |
| Took a chance | Exploring | 5, 25, 100 | Titles scored that were outside your usual (a 50–59 % match) when you scored them | `user_score_match` (new) |
| Happy surprise | Exploring | 1, 5 | Titles scored 8 or more that were outside your usual | `user_score_match` |
| Time traveler | Exploring | 4, 6, 8 decades | Decades with a scored title | `release_year` (`crate_schemas.py` movie 222, show 332) |
| Around the world | Exploring | 5, 10, 20 countries | Production countries with a scored title | `production_country_codes` (movie 239, show 353) |
| Genre hopper | Exploring | 6, 10, 15 genres | Genres with a liked title | `genres` (movie 229, show 342) |
| Saw it through | Finishing shows | 1, 5, 25, 50 | Shows that reached Seen by watching the last aired episode | `user_watch_state`, `user_watch_log` |
| The long haul | Finishing shows | 1 | A show with 100 or more aired episodes reached Seen that way | `show.aired_episode_count` (436) |
| Back on track | Finishing shows | 1 | A show that was On hold, later reached Seen | `user_watch_state` history in `user_watch_log` |
| In your words | Words and lists | 1, 10, 50 | Reviews of about 60 characters or more, each title once | `user_score.review` |
| Top 5 | Words and lists | 1, 5 | Share lists made and not deleted | `doc.user_list` |

### Counting rules

These are the guardrails against junk volume. They apply to badges, the moment and leaderboards alike.

- Each title counts once. Changing a score, or removing and adding it again, doesn't count again.
- No badge asks for a particular score. A 3 counts as much as a 10, except where a badge is about loving a title.
- Imported scores count toward badge steps, but a step reached by an import never brings a moment and never moves a
  leaderboard. Imports are told apart the way `/stats` does it: rows in `user_import_item` with `apply_state='added'`
  (`crate_schemas.py:1488`) and the import's `confirmed_at` stamp (`server/stats/queries.server.ts:1050`).
- Bulk writes of 60 or more scores a minute count like imports (`BULK_SCORES_PER_MINUTE`, `server/stats/members.ts:34`).
- Exploring badges count seen and scored titles only, never the Wishlist.
- "Saw it through" counts the machine's rule 2, the last aired episode watched (`domain/tracking/machine.ts:563`,
  `upToDate` at `:409`), not a show marked Seen in one press.

### Outside your usual, at scoring time

A member's match for a title changes as their taste changes, so "Took a chance" and "Happy surprise" count the match
when the title was scored. `updateScores` (`server/scores.server.ts:46`) reads the member's match for the scored title
before `markTasteChanged` (`:113`) and stores it. The match is one Redis read plus an in-memory cosine
(`Taste.match`, `server/taste/taste.server.ts:83`). It is null below 5 liked titles or for a title without a fingerprint;
those scores never count as outside. "Outside your usual" is a 50 to 59 match, the same band as the Discover filter
(`server/title-filter/passes.server.ts:941`).

## Data model

New CrateDB tables in `crate_schemas.py`, clustered by `user_id` like `user_watch_log`.

`user_score_match`: the match a title had when it was scored.

| Column | Type | Notes |
|---|---|---|
| user_id | TEXT | |
| tmdb_id | INTEGER | |
| media_type | TEXT | movie or show |
| match | INTEGER | 50–99, null when there was no match |
| scored_at | TIMESTAMP | the first time this title was scored |

Primary key (user_id, tmdb_id, media_type). Written once per title, never updated.

`user_badge`: one row per member and badge.

| Column | Type | Notes |
|---|---|---|
| user_id | TEXT | |
| badge | TEXT | a key from `domain/badges.ts`; never renamed once shipped |
| have | INTEGER | progress toward the next step |
| step | INTEGER | steps reached, 0 for none |
| titles | ARRAY(TEXT) | up to 5 `movie:603` keys that earned the latest step, for the detail and the card |
| updated_at | TIMESTAMP | |

`user_badge_step`: one row per step reached.

| Column | Type | Notes |
|---|---|---|
| user_id | TEXT | |
| badge | TEXT | |
| step | INTEGER | 1-based |
| reached_at | TIMESTAMP | |
| seen_at | TIMESTAMP | null until the member opens the badge; set at once for backfill and imports |
| by_import | BOOLEAN | reached through an import or a bulk write: no moment, not on boards |

Primary key (user_id, badge, step). A step is never taken back, even if the member later deletes scores: badges record
what happened.

`user_recap`: (user_id, year, data JSON, generated_at, frozen BOOLEAN). See Recap.

## Where earning is computed

Two paths, so the moment is instant and nothing is ever missed:

1. **On write, for the moment.** After a write commits, `evaluateBadges(userId, change)` in a new
   `server/badges/evaluate.server.ts` updates only the badges that change can move, and returns the steps it just
   reached. It's called from:
   - `updateScores` (`server/scores.server.ts:46`). Every web score goes through it: the rating flow, the quick list,
     batch writes (`routes/api.update-scores-batch.ts:54`), MCP `rate_title` (`server/mcp/writes.server.ts:106`) and
     Discord, which reuses the MCP writes. The match is stored first (see above), and the review length is read here.
   - `applyTrackingEvent` (`server/tracking.server.ts:770`), when a show moves to Seen by rule 2.
   - `createList` and `deleteList` (`server/share-lists/store.server.ts:275,454`).
   The evaluation reads the title's facts from the in-memory title snapshot (`server/title-snapshot/snapshot.server.ts`,
   facts sidecar `format.server.ts:539`), so it needs no extra query for decades, countries or genres.
2. **Nightly reconciliation, for everything else.** Imports, the guest transfer (`routes/api.import-guest-interactions.ts`)
   and MCP undo write SQL directly on purpose (`server/imdb-import/apply.server.ts:17`), so they skip path 1. A nightly
   job recomputes every active member's badges from their data, writes the differences, and marks steps it finds as
   `by_import` when they came from those writes. It runs in-process like the `/stats` refresh: started from
   `entry.server.tsx` (`startStatsRefresh` at `:105`), with a Redis lock and a daily age check (`server/stats/store.ts`),
   because it needs the in-memory title snapshot. An import's final step also calls it for that one member, so badges
   are right minutes after an import, not the next day.

**Backfill.** At launch the reconciliation runs once for every member. Every step it finds gets `seen_at` set, so
nobody opens their profile to a wall of New badges. "Took a chance" and "Happy surprise" backfill from today's match,
since older matches weren't kept (Q33). Each member with at least one step gets one Inbox line, "Your badges are here",
linking to the Badges tab (Q38). It doesn't add to the unread number; the Inbox spec owns how it shows.

## Badges page

A Badges tab on the profile (`/u/:handle/badges`): add `badges` to the profile tabs (`ui/profile/paths.ts`) and to the
tab names in `ui/profile/meta.ts`. The layout is the prototype's calm marks:

- An intro line with the count ("12 of 14 earned") and, for the owner only, the new steps since their last visit.
- One section per family, each badge as a mark with its name and its step in words ("6 decades").
- Pressing a badge opens its detail below the row: the steps, the way to the next one, the titles that earned it,
  how it counts, how many members have it, and Share. Opening a new badge sets `seen_at`.
- A "How badges count" disclosure with the counting rules in plain words.

The mark (prototype `app/prototype/community-achievements/kit.tsx`, `BadgeMark`) becomes a shared component in
`ui/badges/`: earned in muted duotone, new at full colour with a pulse (transform and opacity only, off under reduced
motion), not earned as an outlined disc, with the next step drawn as a ring in the GoodWatch ring's proportions
(`ui/details/hero/ScoreRing.tsx`). No prototype names move into production code.

"N members have it" uses the `/stats` minimum (`MIN_TITLE_MEMBERS = 10`, `server/stats/members.ts:27`): below 10 it
reads "Fewer than 10 members". The detail also shows which people you follow have it: `followingIds(me)`, minus
`hiddenFrom(me)`, minus anyone whose Badges part isn't shared with members.

**Sharing a badge.** Share copies a link to a public badge page, `/u/:handle/badges/:badge`, shown only where the
member's Badges part is shared. Its link preview is an Open Graph image rendered by the existing OG pipeline:
`renderOgCard` (`server/og-image/render.server.ts:79`) with the parts in `ui/og-image/parts.tsx` (`Frame`, `Brand`, the
Anton and Gabarito fonts), cached like the other OG cards (`server/og-image/store.server.ts`). Card images need plain
elements (no React components such as Heroicons) and colours computed in code (satori has no `color-mix()`). The image
is "the badge, big" (Q50): the badge's mark at full colour on a glow of its deep tone, with "New badge", the badge's
name, the step in the member's words ("25 titles outside my usual"), "@handle on GoodWatch" and the wordmark. The
prototype's `MarkCard` (`app/prototype/badge-earned/og-cards.tsx`, local only) is the reference. The share-list style
badge card is set aside for now (owner, 2026-12-12).

## The earned moment

Prototyped at `/prototype/badge-earned` (round 2, local only). Owner picks: Q48 (top), Q49 (bars), Q50 (preview image).

- **No progress banners.** Nothing ever says "3 more for Took a chance". Progress shows only on the Badges tab, as the
  ring round each mark. The rating flow's own milestones (`ui/rating-flow/flow.ts`, `TasteStrip` in
  `ui/quick-list/parts.tsx:59`) stay as they are and carry no badge state.
- **A banner at the top (Q48).** The write's response carries the steps reached (from `evaluateBadges`);
  `api.update-scores` (`routes/api.update-scores.tsx`) already answers the scoring hook
  (`hooks/useUserDataMutations.ts:206`), so this is one more field. A banner then floats under the header, outside
  the page's flow, in the badge's own duotone colours: the mark at full colour, the badge's name and its step in a
  few words ("Took a chance: 25 titles").
- **Every action is in the banner**: Share (in the badge's light tone, not amber), See badge, and close. There's no
  timer: it stays until closed or the member leaves the page. It doesn't expand into a card. The badge stays New on
  the Badges tab until opened.
- **Share** copies the badge page's link (see Sharing a badge) and says "Link copied".
- Motion is transform and opacity only, and nothing moves under reduced motion.
- **Several steps at once** (one score can reach two badges) show as separate bars, one under another (Q49), never
  tabs. Each bar has its own actions and close, and they arrive one after the other (a short stagger).
- A step reached by an import or a bulk write never shows a banner.
- People who follow the member see one line of activity ("reached Took a chance, 25 titles"), never a notification.
  That's the activity spec's part; this spec only emits the event.
- MCP `rate_title` mentions a step reached in its result text, so an assistant can tell the member.
- Out of scope for the first release: the TV living room's rating flow.

## Recap

The yearly recap as story cards, built from the round 2/3 prototype (`variants/Recap.tsx`): ten cards that play on
their own, tap right for next, left for back, hold to pause, full screen on a phone and a tall stage on a computer.
Colours come from the share cards' themes (`ui/share-card/model.ts`, `THEMES`).

### What it reads (for the calendar year, imports and bulk writes left out)

| Card | Data |
|---|---|
| Titles and hours | `user_score` rows first scored in the year; hours from `user_watch_log` through `watchTime` (`server/profile/library.server.ts:233`) |
| Month by month | the same scores by month |
| Your genre | genre counts this year against last year, as `tasteStats` computes them (`server/profile/taste-stats-model.ts:142`) |
| Furthest back | the oldest scored title's year, plus first decades and countries this year (`:165`, `:189`) |
| Happy surprise | the title with the lowest match at scoring time that got 8 or more (`user_score_match`) |
| Top 5 | the five highest scores of the year, ties broken by the later score |
| Shows | shows that reached Seen by rule 2 in the year |
| People | with follows: the person you follow with the closest taste (`server/taste/member-match.server.ts`) and the title most of you scored. Without follows: an invitation card |
| Badges | steps reached in the year, in their duotone colours |
| Share | the top 5 as a share-list card (podium design) and Share your year |

### When it's generated

- The recap opens on January 1 and covers the whole year before it (Q34). It's computed on a member's first open,
  stored in `user_recap` and never recomputed, so it stays the same at `/u/:handle/recap/2026`.
- A member with fewer than 20 titles scored in the year gets a short recap (titles, top 5, share), not empty cards.
- The share link previews as the top-5 card through the OG pipeline (`server/og-image/render.server.ts:79`).

## Leaderboards

### Categories (one set, Q25)

| Category | Counts | Data | Depends on |
|---|---|---|---|
| Reviews | reviews of about 60 characters or more written in the range, each title once | `user_score.review`, `updated_at` | — |
| Helpful | reactions other members left on your reviews in the range | reactions table | the comments and reactions spec |
| Good calls | titles you scored 8 or more that someone who follows you then scored 6 or more, in the range | `user_score`, `doc.user_follow` (`followerIds`) | community-follow |
| Lists | share lists made in the range and not deleted | `doc.user_list` | — |
| Shows finished | shows that reached Seen by rule 2 in the range | `user_watch_state`, `user_watch_log` | — |
| Seasons | seasons whose every aired episode was watched, the last of them in the range | `user_watch_log` against `doc.season` (`crate_schemas.py:451`) | — |
| Hidden gems | titles scored 8 or more in the range that fewer than 10,000 people have rated on any one source | per-source vote counts (movie 249–265, show 363–379) | — |

"Hidden gems" needs the largest per-source count, not `goodwatch_overall_score_voting_count`, which is a sum across
sources (`goodwatch-flows/windmill/f/sync/copy/all_ratings.py:262`). A `max_source_votes` column filled in that copy
step keeps the check cheap.

Helpful and Good calls stay hidden until their dependency ships. Imports and bulk writes never count.

### Ranges

This week (Monday to Sunday), This month (the default) and This season (December to February, March to May, June to
August, September to November), all in UTC (Q36). Every board starts over at the start of
its range and says when.

### Two boards

- **People you follow**: you plus the members you follow, ranked. One person followed shows a side-by-side per
  category instead of a table of two. Nobody followed shows Everyone's top three with Follow buttons. Its members
  are `followingIds(me)` plus `me` (`app/server/community/follow.server.ts`); a block already ends any follow
  between two members, so this board never reads `doc.user_block`.
- **Everyone**: all members who qualify, minus `hiddenFrom(me)` (`app/server/community/block.server.ts`), the top 10
  plus your own row.

A member is on a board only for categories whose data they share with members, checked with
`sharesWithMembers(visibility, part)` (`app/domain/community.ts`): Scores for Reviews, Hidden gems and Good calls,
Shows for Shows finished and Seasons, Lists for Lists. The opt-out (follow spec, section 3) hides Scores and Seen, so
an opted-out member never appears by name on those boards. Their own rank is shown only to them.

### Group sizes on the Everyone board

The Everyone board names real members, so it follows the `/stats` minimums (`server/stats/members.ts:27`): a board
shows only when at least `MIN_TITLE_MEMBERS` (10) members have a value in that category and range (Q35). Below that it says
"Not enough members on this board this week yet" and offers the month. Counts shown next to the board ("41 members
were active this week") use the same minimum. At today's size (about 68 active members a month) the week boards will
often be below it, which is expected.

### Computing boards

An in-process job, like the `/stats` refresh, builds every category and range hourly into one Redis snapshot. Boards
are small at this size, so a page reads the snapshot and filters by follows and visibility for the viewer. Follows and
blocks are applied at read time, so a new follow shows on the next page load.

## Privacy and opt-out

- Badges are their own profile part, `badges` (default everyone), added to `PROFILE_PARTS` (Q32). Community surfaces
  check it with `sharesWithMembers`. The titles that earned a badge show only where the viewer may see the member's scores or seen
  titles.
- Opting out (Q9, the one-press preset in the follow spec, section 3) hides scores, Wishlist and seen titles. The member still earns badges and sees their own recap.
  Others see none of their badge titles, their recap isn't shareable, and they leave every leaderboard by name.
- Counts of members use the `/stats` group sizes. A member's data enters an anonymous count only as `/stats` already
  allows.
- Before anything here becomes visible to others, existing members are told on their profile (the Plex lesson in the
  brief).

## Surfaces

- **Web**: the Badges tab; the moment in the rating flow, the quick list and the title page's score control; the recap
  at `/u/:handle/recap/:year`; leaderboards on the Community page (the top-level nav entry from the activity picks).
- **MCP (read only, R3.5)**: a `get_badges` read tool (own badges, steps, progress, new steps) and `get_recap` (own
  recap for a year), added to `ReadToolName` and `readToolDefinitions` (`server/mcp/tools.server.ts:54`) with a branch
  in `readMemberTool` (`server/mcp/data.server.ts:320`), page links in `server/mcp/links.ts`, and switches in
  `server/mcp/policy.server.ts`. `rate_title` mentions a new step.
- **Discord**: `/badges` posts the member's public badge card, refusing parts that aren't public the way `/profile`
  does (`server/discord/profile-cards.ts:135`). A monthly board among a server's linked members can post through the
  Windmill to Discord path the bot spec plans (`docs/implementation/discord-bot/README.md`, Architecture).
- **Out of scope**: YepWatch, the TV, the weekly email, challenges, levels.

## Slices in build order

1. **Counting**: `domain/badges.ts` (definitions, steps, colour pairs), the tables, `user_score_match` written in
   `updateScores`, `evaluateBadges` on the write paths, the nightly reconciliation, and the backfill. No UI. Tests on
   the counting rules (imports, bulk, once per title, rule 2).
2. **Badges tab**: the shared mark component, the calm marks page, the detail, New and seen, the profile part.
3. **The earned moment**: the write responses, the banner at the top with its actions, the `rate_title` mention.
   Share needs slice 4's page, so 3 and 4 ship together.
4. **Sharing a badge**: the public badge page and its Open Graph image.
5. **Everyone leaderboards**: Reviews, Lists, Shows finished, Seasons and Hidden gems, with week, month and season, the
   group-size rule, and the `max_source_votes` column.
6. **People you follow boards and Good calls**, once the follow spec's follow and block slices ship.
7. **Helpful**, once reactions ship.
8. **Recap**, ready by January 1: the data, the stored recap, the story cards, the share card and link.
9. **MCP and Discord**: `get_badges`, `get_recap`, `/badges`, the monthly board post.

Slices 1 to 5 don't need follows and can start now. The activity line in slice 3 waits for the activity spec.

## Out of scope for the first release

Levels and XP, challenges (sketched in the prototype), the TV and YepWatch, badges for episodes or seasons scored,
taking back steps, and notifications beyond the inbox's own plans.

## Open questions for the owner

None open.
