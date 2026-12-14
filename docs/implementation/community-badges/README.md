# Community badges, recap and leaderboards

Status: draft for the owner's approval. Owner answers Q32–Q38, Q48–Q50 and Q54–Q60 folded in; the owner's badge set from the
badge ideas lab replaced the 13-badge draft on 2026-12-12. No GitHub issues yet.

Source of truth for decisions: the community exploration brief (Achievements picks, Q9, Q14, Q24–Q26, Q29, Q30,
R3.x), the owner's answers to this spec (Q32–Q38, Q48–Q50, Q54–Q60) and the owner's badge picks. Prototypes:
`/prototype/community-achievements` (round 3, 84b037a09) and, for the earned banner, `/prototype/badge-earned` (local
only, not on goodwatch.app).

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
| Q9 | Opting out stops a member's scores, Wishlist and seen titles from showing to others. Their ratings still count in anonymous totals that meet `/stats` group sizes. Since Q97 scores always show; the opt-out covers Wishlist, Seen and Shows. |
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
| Owner, badge lab | The badge set is the owner's picks (188 of 219 ideas plus one added), names and conditions as written. |
| Owner, badge lab | Rarity belongs to each step, not to the badge. |
| Owner, badge lab | Reaching a step should look exciting; work with pixelfx. |
| Owner, badge lab | Every first review should have a chip, like TikTok's first-comment chip. |
| Owner, badge lab | New tracking needs careful planning: what to add, how and when to check. Many metrics could also be PostHog properties. |
| Q54 | Compared tastes stays dropped (as Q37): 188 badges. |
| Q55 | "Risky click" and "Happy surprise" count a match below 60%, that is 50 to 59%. |
| Q56 | Conditions that can't be met are fitted to what exists. |
| Q57 | The first review chip marks both: a title's first review and a member's own first review. |
| Q58 | Five names move to the first person. |
| Q59 | The step display is prototyped before it's built. |
| Q60 | Growth badges use a first-party anonymous visitor id only. |
| Q61–Q64 | Step effects: Common a small burst, Uncommon a mana burst (centred), Rare sunburst rays, Epic beam, magic circle and holy pillar together. Every effect loops. |
| Q65, Q66 | Legendary: burst and sunburst with confetti on top. |
| Q81 | PostHog isn't anonymized: badge and other events carry the member's identity and details. |
| Q85 | A show marked Seen in one press counts as tracked for Thousands and thousands, Through every season, Quick and intense and Priorities, priorities. Saw it through still needs the last aired episode watched, not a Seen press. |
| Q88 | Show badges now: others see them right away, with the Badges part's default of everyone. The profile notice stays as information and no longer gates visibility. Hidden Badges and opt-out rules are unchanged. |
| Q88a | A member with no saved Badges setting whose every saved profile part is "me" is treated as Badges "me". A saved Badges setting always wins. Protects members who made their profile private before Badges existed. |

## Glossary

Proposed entries for `CONTEXT.md`:

- **Badge**: an achievement on a member's profile, with one or more **steps** (10, 50, 100… scores). A badge step is
  *reached* once and *seen* when the member opens it. "Badge" never means a count on a button: the New episodes
  signal keeps avoiding the word.
- **Recap**: a member's year on GoodWatch, as story cards. Avoid: Wrapped, Year in review.
- **Rarity**: how rare a badge step is: Common, Uncommon, Rare, Epic or Legendary. Belongs to a step, not a badge.
- **Leaderboard**: a ranking of members for one category over one range (week, month, season). Avoid: Ranking, Top members.

## Badges

The owner's set from the badge ideas lab (2026-12-12): 188 of 219 ideas picked, plus one the owner added, less
Compared tastes (Q54), so 188 badges in 11 families. Names and conditions are the owner's, with the fixes of Q55, Q56
and Q58. The full set is in
[catalogue.md](catalogue.md), grouped by family, with each step's rarity, the data it needs, when it's checked, what can
be backfilled, and a note where a condition can't be met today. [catalogue.json](catalogue.json) holds the same data
and is the source for `domain/badges.ts` (ids are never renamed once shipped).

| Family | Badges | What it rewards |
|---|---|---|
| Feature adoption | 39 | Finding titles through GoodWatch's own features: Discover tabs and filters, For you, Watch next, Newly available, trope and awards pages |
| Scoring | 7 | Careful scoring that teaches your taste |
| Taste and exploring | 21 | Going outside your usual: decades, countries, moods, themes, tropes, languages, hidden gems |
| Shows | 11 | Episode tracking and seeing shows through |
| Words and reviews | 6 | Reviews on scores, titles and episodes |
| Share lists and cards | 6 | Share lists, Remixes and cards |
| Community | 24 | Follows, good calls, conversations, reactions, catalog corrections |
| Growth | 16 | Bringing people to GoodWatch through taste links, lists, badge and recap cards |
| Apps | 26 | YepWatch, the Discord bot, connected AI apps, imports |
| Time | 12 | Habits over weeks, months, seasons and years |
| Milestones | 20 | Long-haul and secret badges (8 are secret until earned) |

**The owner's added badge.** "Coming for you", in Community: "First reviewer for a title, includes a score", one
step. It needs the review's publication time, which `user_score` doesn't have (see the first review chip).

**Colour pairs.** Each badge keeps its own duotone pair (Q24). With 188 badges the pairs come from a fixed palette of
about 14 hues, assigned in catalogue order so that neighbours in a family never share one.

**Names (Q58).** The owner moved names to the first person ("I", "my"). Five that still spoke to the member as "you"
changed: My style, Know my taste, In my words, Found through me and Mine to keep. "All you can fly", "I'm your host
tonight", "Do you remember when" and "Coming for you" stay as they are.

**Conditions fitted to what exists (Q55, Q56).**

- "Risky click" and "Happy surprise" count a match below 60%, that is 50 to 59%: the match scale starts at 50 ("the
  whole pool is 50", `domain/taste-match.ts:22`), the same band as the Discover filter Outside your usual.
- "Every feeling", "Big ideas" and "Different approaches" top out at the 16 moods, 14 themes and 10 styles that exist
  (`domain/moods.ts:9`, `domain/themes-styles.ts:29`). "In color" tops out at the 7 card themes and "Lots to talk
  about" counts the 8 suggested topics (`ui/share-card/model.ts:53,78`).
- "Sound of Silence" counts movies released before 1928. "Quick and intense" counts an ended show with one season and
  at most 10 episodes. "Finale week" and "On the pulse of time" use the last episode of a show that has ended (show
  status and episode air dates exist). No new catalog flags are needed.
- "See the pattern" opens the Episode grid (there's no Consistency view). "Anime memories" names MyAnimeList and
  Kitsu, the anime import sources (`domain/imports.ts:4`). The Discord badges use `/rate`, `/seen`, `/discover` and
  `/similar`, and "Card on Discord" counts a title shared through the bot that another linked member opens; there's
  no `/card` command (`server/discord/commands.ts:31`).
- "Mine to keep" still needs an export: it counts once Settings, Export ships (a placeholder today,
  `routes/settings.export.tsx`).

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
- Feature adoption badges count a title only when the member chose the surface or filter themselves. A default, or a
  title that was merely shown, doesn't count.

### Taste match at scoring time

A member's match for a title changes as their taste changes, so badges about the match ("Risky click", "Happy
surprise", "Just my thing") count the match when the title was scored: below 60% for the first two, 90% or more for
the third. `updateScores` (`server/scores.server.ts:46`)
reads it before `markTasteChanged` (`:113`) and records it with the score in the member activity log. The match is one
Redis read plus an in-memory cosine (`Taste.match`, `server/taste/taste.server.ts:83`). It's null below 5 liked titles
or for a title without a fingerprint; those scores never count. Existing scores backfill from today's match (Q33).

## Rarity

Rarity belongs to each step, not to the badge (owner, 2026-12-12): Episode notes at 1 review is Uncommon, at 500 it's
Legendary.

**Tiers.** Common, Uncommon, Rare, Epic, Legendary. The ideas lab used four; Epic sits between Rare and Legendary so a
long ladder can climb without jumping.

**The launch rule (applied in the catalogue).**

- The first step has the badge's base tier, the rarity the ideas lab gave it.
- The last step reaches the base plus one tier per further step, capped at Legendary.
- Legendary needs a ladder of five or more steps, or a badge that starts at Rare or above. Otherwise the top step
  stops at Epic.
- The steps between climb evenly. A single-step badge keeps its base tier. "Thanks for being here" repeats every year:
  Common in year 1, one tier up every two years, Legendary from year 8.

Examples: Scores is Common at 10 and 50, Uncommon at 100 and 250, Rare at 500 to 2,000, Epic at 5,000 and 10,000, and
Legendary at 20,000 and 50,000. Episode notes is Uncommon, Rare, Epic, Epic, Legendary for 1, 5, 25, 100 and 500.

Across the 687 steps this gives 36 Common, 119 Uncommon, 221 Rare, 196 Epic and 114 Legendary.

**Measured later.** The nightly job counts, per step, the share of members active in the last 90 days who have reached
it, rounded and shown only above the `/stats` minimums. After three months, steps whose measured share disagrees with
their tier by two or more tiers are re-tiered by hand in the catalogue. Thresholds: Common at least 25%, Uncommon 10 to
25%, Rare 3 to 10%, Epic 0.5 to 3%, Legendary under 0.5%. A step's tier never changes for members who already have
it in a way that takes away its effect; the new tier applies to the display from then on.

Rarity shows as a word under the step ("Epic") and drives the step display below.

## Data model

The badge tables, in `crate_schemas.py`, clustered by `user_id` like `user_watch_log`. The tracking records they read
are in the tracking plan below; `user_score_match` from the first draft became the score kind of member activity.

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

No recap table: the stored recap is the member's `user_setting` row `recap:<year>` (the existing primary key
(user_id, key)), a JSON value of a few KB holding title keys and counts, well under CrateDB's 32 KB text limit. See
Recap.

## Tracking plan

Most badges need data GoodWatch doesn't record today: 30 of the 188 work from existing data, 71 need some, and 86 need
new tracking. This plan keeps the new tracking to three shared records plus small extensions of existing ones. Codex
(`gpt-6.3-astra`, high) checked a first draft against the code; its findings are folded in here and in the catalogue.
The catalogue's **Needs** column uses the codes below for each badge.

### What exists today

| Code | Data | Where |
|---|---|---|
| S | Scores and reviews: one current row per member and title, no history, no review publication time | `doc.user_score` (`crate_schemas.py:951`) |
| ES | Season, episode and part scores, no review text | `user_episode_score` (`crate_schemas.py:971`) |
| WL | Watches: episode, date with precision, origin (single, up to, season, seen, score, import), pass | `user_watch_log` (`crate_schemas.py:1011`) |
| WS | Current show state and when it changed; no history; Caught up is derived | `user_watch_state` (`crate_schemas.py:1042`), `domain/tracking/machine.ts:1608` |
| L | Share lists: items, prompt, remixed from, design, theme, visibility | `doc.user_list` (`crate_schemas.py:1231`) |
| IMP | Imports with source, outcome and the values applied | `user_import`, `user_import_item` (`crate_schemas.py:1449`), `domain/imports.ts:4` |
| TF | Title facts: year, genres, countries, original language, runtimes, per-source vote counts, show status, aired episodes, episode air dates and types, awards | `doc.movie`, `doc.show`, `doc.season`, `doc.episode`, `award_title_result` (`crate_schemas.py:24,203,319,451`) |
| TA | Moods, themes, styles (from fingerprints and genres) and tropes | `server/title-snapshot/snapshot.server.ts:147`, `doc.trope` |
| AV | Availability history per service and country | `availability_history` (`crate_schemas.py:815`) |
| SET | Current country and services; no history, no time zone | `user_setting` (`server/media-preferences-store.server.ts:123`) |
| AU | Account creation and email verified | `doc.auth_user` (`server/auth/crate-adapter.server.ts:69`) |
| FB | Feedback reports, and catalog corrections with reviewer, status, approval and reversal | `feedback_report`, `catalog_correction`, `catalog_correction_event` (`crate_schemas.py:1320`) |
| YW | YepWatch rooms: host, participants, votes and decisions; account history without title ID, host, votes or dice | `server/yepwatch/proposal-storage-schema.ts:164`, `proposal-service.server.ts:2061` |
| DC | Discord links, guild settings, `/together` outcomes (no individual ballots) | `user_discord_link`, `discord_guild`, `discord_together` (`crate_schemas.py:1268`) |
| MCP | OAuth clients and consents, write receipts shared with Discord | `server/auth/oauth-access.server.ts:52`, `user_mcp_action` (`server/mcp/actions.server.ts:93`) |
| — | Wishlist (Want to See, Want to rewatch) and Not interested, deleted outright on removal; Not now isn't stored | `user_wishlist`, `user_not_interested` (`crate_schemas.py:889,900`), `ui/watch-next/useWatchNext.ts:161` |
| — | Discover and Watch next exposures: the titles returned, positions, matches, filters, tiers | `user_list_exposure` (`crate_schemas.py:913`), `server/list-exposure.server.ts` |
| FOL | Follows and blocks | follow spec: `doc.user_follow`, `doc.user_block` |
| TALK | Comments, reviews as comments, reactions, replies | talk spec, not written yet |

### Three new records

**OPEN: title opens ("found through").** One row when a member deliberately opens or selects a title from a surface:
member, title, source (Discover tab, Find field, plain-words or concept search, the filters they chose, For you recipe
or island or trope, Watch next pick, Newly available, Recently landed, a /new page, Hot, awards and Best-of pages, a
person page, More like this, a trope's Browse page, their own tropes, a share list, the member pulse, the Following
feed, Pick up, YepWatch history, a Discord bot answer, an AI app's answer), the source entity (list, person, trope,
recipe, member), the surface (web, YepWatch, Discord, MCP, TV) and the time. It extends the exposure log instead of
duplicating it: a Discover or Watch next open carries the exposure's `list_id` and position, as the exposure log spec
already proposes (`docs/implementation/exposure-log/README.md:53`). Written from the title-link hook
(`telemetry/product-analytics.ts:89`), For you (`ui/for-you/ForYouPage.tsx:317`), trope recommendations, My shows
(`ui/my-shows/MyShowsPage.tsx:156`), MCP read tools (`server/mcp/tools.server.ts:394`), the Discord router
(`server/discord/router.server.ts:733`) and YepWatch history. Raw rows are kept 90 days; what a badge needs is copied
into the activity record when the member scores or watches.

**ACT: member activity.** One typed, append-only, idempotent log for actions and the snapshots badges need. Codex
suggested merging the "action context" and "member event" records of the first draft; this is that merge. Kinds:

- **score**: the score and the previous one, the surface (rating flow, quick list, My library, title page, MCP,
  Discord, TV, import, bulk), the latest open of that title in the last 30 days, and snapshots at that moment: the
  member's match, the GoodWatch score, the largest per-source vote count and how many sources had one, whether the
  title was already Seen. From `updateScores` (`server/scores.server.ts:63`), batch writes
  (`routes/api.update-scores-batch.ts:54`), episode scores (`server/episode-scores.server.ts:304`), and the paths that
  write directly: imports (`server/imports/apply.server.ts:268`, `server/imdb-import/apply.server.ts:204`), the guest
  transfer (`routes/api.import-guest-interactions.ts:240`) and MCP undo (`server/mcp/title-mark-store.server.ts:64`).
  MCP and Discord are attributed before their shared writer (`server/mcp/write-tools.server.ts:414`).
- **watch**: the episode or movie, pass, the watch date against the time it was logged, the surface and the latest
  open (`server/tracking.server.ts:309,783`).
- **mark**: Want to See, Want to rewatch, Not interested and Not now, added or removed (`server/wishList.server.ts:55`,
  `server/not-interested.server.ts:43`, `ui/watch-next/useWatchNext.ts:162`). Keeps history after a removal.
- **show state**: from, to, cause (episode, press, import, new pass), and a snapshot of the aired schedule and Waiting
  for episodes (`server/tracking.server.ts:444,564`).
- **feature**: fingerprint explored (`ui/details/fingerprint-section/FingerprintPage.tsx:204`), taste portrait
  explored (`ui/profile/taste/Whorl.tsx:253`), Compare tastes opened (`ui/profile/header/Compare.tsx:20`), card
  shared with its design and theme (`ui/share-list-editor/ShareFlow.tsx:72`), streaming link opened
  (`ui/details/WatchSection.tsx:257`), guest progress transferred, data exported, services or country changed
  (`server/media-preferences-store.server.ts:123`), time zone set.

**VIS: visit attribution.** For growth badges. Share controls (taste link, share list, badge page, recap, public
profile, YepWatch guest invite) issue a scoped referral token. A landing from it records the owner, the object, a
first-party anonymous visitor id (no IP, no third-party cookie, Q60), the time and the first title opened; signup
binds the new account to the first landing (`server/auth/auth.server.ts:693`), and a YepWatch guest who links an
account binds the same way (`server/yepwatch/proposal-service.server.ts:1774`). Bots, link-preview fetches and the
owner's own visits don't count. Rows without a signup are deleted after 90 days.

### Extensions of existing records

- **YepWatch decision history**: canonical title id, host, the eligible people, explicit versus implied Yeps, a dice
  flag and the client surface (`server/yepwatch/proposal-service.server.ts:2119`). Expired rooms are purged today
  (`proposal-room-retention.ts:73`), so history starts when this lands.
- **Discord**: an immutable setup owner per server (`discord_guild.updated_by` is only the last writer), participant
  credit on `/together`, card interactions if a `/card` command comes, and bot answers recorded as opens.
- **MCP**: a canonical app identity per connected client (OAuth registration ids alone don't tell apps apart), and
  delivered title ids from `get_tonight` and `discover_titles` recorded as opens.
- **Catalog**: a `max_source_votes` value and a source count, filled in the ratings copy step
  (`goodwatch-flows/windmill/f/sync/copy/all_ratings.py:262`).
- **Settings**: the member's time zone, saved from the browser.
- **Feedback**: a shipped-fix receipt linking a report to the fix, for "Fixed it together". Catalog corrections
  already record approval and reversal and need nothing new.
- **Good calls**: a small ledger written when a follower's score qualifies, so the six good-call badges and the Good
  calls leaderboard read one place instead of rejoining scores and follows each night.

### When earning is checked

| Check | Badges | How |
|---|---|---|
| On write | 105 | `evaluateBadges` after the member's own write commits, for the badges that write can move. Fast enough for the moment. |
| On event | 61 | When someone else's action or an async job completes: a follower scores (good calls), a reaction or reply lands, an import finishes, an invitee signs up or reaches 10 scores, a YepWatch decision or a catalog correction is approved. Processed from a small queue; the step shows as New on the next visit, and in the Inbox. |
| Nightly | 22 | Windows and durations: weeks, months, seasons and years of activity, follows held 30 days or a year, invitees active for weeks, availability joins for "Day one", plus the reconciliation of every member and the rarity counts. |

Local calendar badges ("Week by week", "Scary October") use the member's saved time zone, and UTC until there is one.
Leaderboard ranges stay in UTC (Q36).

### Backfill

At launch the reconciliation credits what the data can prove, silently, with `seen_at` set (and one Inbox line, Q38).

- **Full (51 badges)**: scores, title facts, title analysis, imports, watch dates and episodes. For example Time
  traveler, Story explorer, Thousands and thousands, Movie memories, Week by week.
- **Partial (30)**: today's match, GoodWatch score and vote counts stand in for the values at scoring time (Q33); a
  rule 2 finish can be read from the last aired episode in the watch log; current Wishlist and states without their
  history; existing YepWatch history without votes; approved catalog corrections.
- **None (107)**: everything that needs a record that didn't exist: every "found through" badge, removed Wishlist
  entries, show state history, Not now, card shares, growth attribution, Discord and AI app answers, follows, comments
  and reactions. These start counting when their record lands.

The existing analytics backfill has the same rule: it rebuilds surviving records and current state only
(`scripts/product-analytics/backfill.py:22`).

### PostHog

PostHog runs in the browser and on the server (`telemetry/TelemetryBoot.tsx`, `telemetry/product-analytics.server.ts`).
Members are identified by account id, with person properties for name, email, account creation and email verified
(`telemetry/person-properties.ts:17`), and a fixed event list (`telemetry/product-events.ts:2`) that already includes
`rating saved`, `review saved`, `title opened`, `discovery filters changed`, `streaming service clicked`, `watch state
changed` and `list saved`. There's no analytics consent gate in the app; production only, and `POSTHOG_DISABLED` turns
it off.

**No anonymizing (owner, Q81, 2026-12-13).** PostHog already knows members by account, and GoodWatch should be able to
tell who does what. Badge events carry the member's identity, the request context and their details like any other
event: the real badge id (secret badges included), scores, titles and sources where an event has them. Profile
visibility, blocks and the privacy opt-out decide what other members see; they don't filter analytics. Later slices
don't strip data from events either. The property allow-list (`telemetry/product-events.ts`) still keeps free text
(reviews, comments, searches) and credentials out, as it does for every event.

**Send:**

- Events `badge step reached` (badge id, step, rarity, family, reached by import or not) and `badge seen` (badge id,
  step), with the member's identity and person properties as on any other event.
- Person properties: badges earned, steps reached, highest rarity reached, families with a badge, and counts such as
  titles scored, shows finished, reviews written and share lists.
- On the existing `title opened` event, the opens source (Discover tab, filter, For you, Watch next and so on), so
  feature adoption can be measured without new events.
- `rating saved` keeps `score` and `previous_score`, live and in the analytics backfill.

### Tracking slices in build order

1. **Member activity (ACT)**: the table, the score and watch kinds on every write path including the direct ones, the
   taste match, GoodWatch score and vote snapshots. Unlocks the scoring, taste, time and most show badges.
2. **Show states and marks**: the show state and mark kinds, with history from now on. Unlocks "Back on track",
   "Welcome back", "Wish granted" and the rest of Shows.
3. **Title opens (OPEN)**: extend the exposure log; record opens on web, then MCP, Discord and YepWatch. Unlocks the 39
   feature adoption badges and the app "picked" badges.
4. **Feature events and settings**: the feature kinds, the time zone setting, services history. Unlocks the remaining
   feature badges and local calendar badges.
5. **Catalog values**: `max_source_votes` and the source count.
6. **Good calls ledger**, after follows ship.
7. **App extensions**: YepWatch decision history, Discord setup owner and participants, MCP app identity.
8. **Visit attribution (VIS)**: referral tokens, landings and signup binding, after badge pages and the recap exist.
9. **Talk-dependent badges**, after comments and reactions ship. Built (#827): `server/badges/talk.ts` counts Helpful
   words, Worth discovering, Trendsetter, Widely appreciated, Good to hear, Thanks for the fish, New perspective,
   First thoughts, Conversation starter, Back and forth, Warm welcome and Made a friend from replies and reactions
   since the `talk` row in `badge_generation` (stamped by the first deployed badge worker run), never across a block
   and only on live posts and reviews. A reply or reaction queues a count for the people it concerns
   (`creditTalk`); the nightly recount catches the rest. Safe to read, Episode notes, New voice and Do you remember
   when are not counted yet: reviews have no spoiler-free introduction or episode scope, and the others need the
   visit attribution and YepWatch rooms joined to Talk.

Each slice also sends its PostHog properties, and the badges it unlocks start counting from the day it ships.

## Where earning is computed

Three paths, matching the catalogue's **Check** column, so the moment is instant and nothing is missed:

1. **On write (105 badges).** After the member's own write commits, `evaluateBadges(userId, change)` in a new
   `server/badges/evaluate.server.ts` updates only the badges that write can move and returns the steps it just
   reached. Called from `updateScores` (`server/scores.server.ts:46`, which every web score, batch write, MCP
   `rate_title` and Discord `/rate` goes through), episode scores, `applyTrackingEvent`
   (`server/tracking.server.ts:770`), share list writes (`server/share-lists/store.server.ts:275,454`), Wishlist and
   Not interested writes, and the feature events. It reads title facts from the in-memory title snapshot
   (`server/title-snapshot/snapshot.server.ts`), so decades, countries and genres need no extra query.
2. **On event (61 badges).** Someone else's action or an async job: a follower's qualifying score (good calls), a
   reaction or reply, an import or guest transfer finishing, an invitee's signup or tenth score, an approved catalog
   correction, a YepWatch decision. A small queue runs `evaluateBadges` for the member it concerns; the step shows
   as New on their next visit and in the Inbox, never as a banner on someone else's page.
3. **Nightly (22 badges, and everyone's reconciliation).** Windows and durations (weeks, months, seasons, years,
   follows held 30 days or a year, invitees active for weeks, "Day one" availability joins), a full recount of every
   active member to catch the writes that skip path 1 (imports, the guest transfer and MCP undo write directly on
   purpose, `server/imdb-import/apply.server.ts:17`), and the rarity counts. It runs in-process like the `/stats`
   refresh (`startStatsRefresh`, `entry.server.tsx:105`; Redis lock and daily age check, `server/stats/store.ts`),
   because it needs the title snapshot. An import's last step also runs it for that one member.

**Launch.** The reconciliation runs once for every member. Every step it finds gets `seen_at` set, so nobody opens
their profile to a wall of New badges (backfill rules in the tracking plan). Each member with at least one step gets
one Inbox line, "Your badges are here", linking to the Badges tab (Q38). It doesn't add to the unread number; the
Inbox spec owns how it shows.

## Badges page

A Badges tab on the profile (`/u/:handle/badges`): add `badges` to the profile tabs (`ui/profile/paths.ts`) and to the
tab names in `ui/profile/meta.ts`. The layout is the prototype's calm marks:

- An intro line with the count ("42 of 188 earned"; secret badges count once earned) and, for the owner only,
  the new steps since their last visit.
- One section per family, each badge as a mark with its name, its step in words ("6 decades") and the step's rarity.
  Secret badges show as a locked mark without a name until earned.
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

## Step display

The owner wants reaching a step to look exciting, with [pixelfx](https://github.com/patch-gg/pixelfx) (MIT, no
dependencies). Its effects draw pixel art frame by frame; to keep 60 fps and transform and opacity only, they're baked
to sprite sheets at build time (`node tools/render.mjs <id> --sheet`), recoloured per badge colour pair with the
effect's `palette` option. In the page a sheet is a grid of frames inside a clipped box: each frame only moves the image
with `transform`, and the box is scaled with `transform` too, so the browser composites the 1x image (no canvas drawing,
no layout). Sheets load lazily, only where a step shows. Under reduced motion nothing plays: the mark appears at once.

**Picks (Q61–Q66, from the prototype).** Every effect loops for as long as the step is on screen: in the earned banner
until it's closed, on the Badges page while a New badge is open (owner, round 2).

| Rarity | Effect | Pixel size on the Badges page |
|---|---|---|
| Common | `pickups/collect-burst`, small: a flash, a ring and twinkles (Q61) | 1x |
| Uncommon | `arcane/mana-burst`: energy rushes into the mark and blows out in rings and runes (Q62), centred on its flash point, (104, 94) of its 208 × 150 frame, not the frame's middle | 1x |
| Rare | `holy/sunburst`: rays turning behind the mark (Q63) | 2x |
| Epic | `holy/holy-pillar`, `arcane/magic-circle-cast` and a rarity beam together (Q64): a fan of light from above, a circle drawing itself under the mark, a pillar rising through it; clearly more than Rare | 1x, the beam 2x |
| Legendary | `pickups/collect-burst` and `holy/sunburst` (Q65) with `ui/confetti` on top (Q66): two poppers bang confetti and streamers that flutter down over the mark | sunburst 3x, burst and confetti 2x |

The rarity beam is `pickups/loot-beam` without its dropped sword: a local copy, `pickups/rarity-beam`, passes pixelfx's
own check. In the earned banner every effect plays at 1x. Tall effects (the Epic beam) rise past the
banner into the page header, which reads as part of the moment.

**Sheet weight.** The prototype's sheets are about 11 MB for its effects in 5 colours. For 188 badges in about 14 colour
pairs, the build trims the empty frames and edges, caps frame sizes, and loads a sheet only when its step shows.

Prototype: `/prototype/badge-fx` in the community lab (local only, 404 in production).

## The earned moment

Prototyped at `/prototype/badge-earned` (round 2, local only). Owner picks: Q48 (top), Q49 (bars), Q50 (preview image).

- **No progress banners.** Nothing ever says "3 more for Took a chance". Progress shows only on the Badges tab, as the
  ring round each mark. The rating flow's own milestones (`ui/rating-flow/flow.ts`, `TasteStrip` in
  `ui/quick-list/parts.tsx:59`) stay as they are and carry no badge state.
- **A banner at the top (Q48)**, with the step's effect from the step display by rarity. The write's response carries
  the steps reached (from `evaluateBadges`); `api.update-scores` (`routes/api.update-scores.tsx`) already answers the
  scoring hook (`hooks/useUserDataMutations.ts:206`), so this is one more field. A banner then floats under the
  header, outside the page's flow, in the badge's own duotone colours: the mark at full colour, the badge's name and
  its step in a few words ("Took a chance: 25 titles").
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

## First review chip

The owner's idea from "Warm welcome": a chip on a first review, like TikTok's first-comment chip. It belongs to the
comments and reviews build (the talk spec, not written yet); it's recorded here so it isn't lost, and moves there.

- It marks both (Q57): the first review on a title gets "First review", and a member's own first review gets "New
  here", which invites a Warm welcome. A review can carry both.
- Either needs the review's publication time. `user_score` has `created_at` and `updated_at`, but a review added
  later only bumps `updated_at`, so the order of reviews can't be told today. The talk build records a review's
  publication time when it's written, and settles "first on a title" at that moment, so two reviews in the same
  second can't both be first.
- The chip stays on the first review that still exists. If it's deleted, the next one doesn't inherit it.
- "Coming for you" is earned by the review that gets the "First review" chip, when it includes a score.

**Built (#826).** `doc.talk_first_review` holds one claim per title (scope `title`, subject `movie:603`) and one per
member (scope `member`, subject the member id), inserted by primary key with `ON CONFLICT DO NOTHING` at the moment a
review first goes live (`firstLiveReview` in `server/talk/store.server.ts`: saving a review, publishing an imported
one, the held-review retry and a staff Release). A review claims only when no other review on the title (or none of
the member's own) went live before it, so reviews from before this tracking, including the launch-time reviews, never
get a guessed chip. Deleting a review sets `ended_at` on its claims; nobody inherits them, and the same member writing
again doesn't get them back. `firstReviewChips` (`domain/talk.ts`) puts the chips on the card that holds the claim for
that very publication. Coming for you counts the member's scored title claims. PostHog gets `first_on_title` and
`new_here` booleans on `review saved`, nothing else.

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
| Happy surprise | the title with the lowest match at scoring time that got 8 or more (member activity, score kind) |
| Top 5 | the five highest scores of the year, ties broken by the later score |
| Shows | shows that reached Seen by rule 2 in the year |
| People | with follows: the person you follow with the closest taste (`server/taste/member-match.server.ts`) and the title most of you scored. Without follows: an invitation card |
| Badges | steps reached in the year, in their duotone colours |
| Share | the top 5 as a share-list card (podium design) and Share your year |

### When it's generated

- The recap opens on January 1 and covers the whole year before it (Q34); the first is 2026's, on 2027-01-01. It's
  computed on the member's own first open, stored in their `user_setting` row `recap:<year>` (first write wins) and
  never recomputed, so it stays the same at `/u/:handle/recap/2026`. A visitor's view or a link preview before then
  counts it without storing it. Only a deployed server stores it, never a local run against production data.
- A member with fewer than 20 titles scored in the year gets a short recap (titles, top 5, share), not empty cards.
- The share link previews as the top-5 card through the OG pipeline (`server/og-image/render.server.ts:79`).

## Leaderboards

### Categories (one set, Q25)

| Category | Counts | Data | Depends on |
|---|---|---|---|
| Reviews | reviews of about 60 characters or more published in the range, each title once, written here (not an import's words) | `talk_review.published_at` (live), `user_score.review` length by key | — |
| Helpful | helpful reactions (the Talk mapping, `HELPFUL_REACTIONS`) other members left on your live reviews written here, in the range | `talk_reaction` on `review:` targets, `talk_review` state and source by key, `user_block` | Talk (#848) |
| Good calls | titles you scored 8 or more that someone who follows you then scored 6 or more, in the range | the good calls ledger (tracking plan), `doc.user_follow` | community-follow |
| Lists | share lists made in the range and not deleted | `doc.user_list` | — |
| Shows finished | shows that reached Seen by rule 2 in the range | `user_watch_state`, `user_watch_log` | — |
| Seasons | seasons whose every aired episode was watched, the last of them in the range | `user_watch_log` against `doc.season` (`crate_schemas.py:451`) | — |
| Hidden gems | titles scored 8 or more in the range that fewer than 10,000 people have rated on any one source | per-source vote counts (movie 249–265, show 363–379) | — |

"Hidden gems" needs the largest per-source count, not `goodwatch_overall_score_voting_count`, which is a sum across
sources (`goodwatch-flows/windmill/f/sync/copy/all_ratings.py:262`). The `max_source_votes` value and source count
from the tracking plan's catalog slice keep the check cheap, and the score kind of member activity keeps the value at
scoring time.

Imports and bulk writes never count. For Helpful (#827) that means reactions on an import's words don't count, nor
any reaction from a minute in which that member left 20 or more (`BULK_REACTIONS_PER_MINUTE`); a reaction across a
block, either way, never counts.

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
`sharesWithMembers(visibility, part)` (`app/domain/community.ts`): Shows for Shows finished and Seasons, Lists for
Lists. Reviews, Hidden gems and Good calls rest on scores, which are always visible since [Q97](../community-talk/README.md#11-scores-are-always-visible-q97), so
their Scores check falls away. An opted-out member (Wishlist, Seen and Shows, follow spec,
section 3) still never appears by name on any board. Their own rank is shown only to them.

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
  check it with `sharesWithMembers`. The titles that earned a badge show only where the viewer may see the member's
  scores or seen titles; scores always show since Q97.
- Opting out (Q9, the one-press preset in the follow spec, section 3) hides Wishlist, Seen and Shows (Scores left it
  with Q97, so an opted-out member's scores count for good calls). The member still earns badges and sees their own
  recap. Others see none of their badge titles, their recap isn't
  shareable, and they leave every leaderboard by name.
- Counts of members use the `/stats` group sizes. A member's data enters an anonymous count only as `/stats` already
  allows.
- Badges are visible to others right away, with the Badges part's default of everyone (owner, Q88). Members still get
  a notice on their own profile that badges are here and who can see them (the Plex lesson in the brief), closable as
  before, but closing it isn't required before others see them.
- A member with no saved Badges setting whose every saved profile part is "me" keeps Badges to themselves too; a saved
  Badges setting always wins (coordinator, Q88a).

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

The tracking slices in the tracking plan come first or alongside: a badge can only count from the day its record
ships. Product slices:

1. **Counting**: `domain/badges.ts` from `catalogue.json` (definitions, steps, rarity, colour pairs), the badge
   tables, `evaluateBadges` on the write paths, the event queue, the nightly reconciliation, and the launch backfill.
   Needs tracking slice 1. No UI. Tests on the counting rules (imports, bulk, once per title, rule 2, chosen filters).
2. **Badges tab**: the shared mark component, the calm marks page with rarity, secret badges, the detail, New and
   seen, the profile part.
3. **Step display**: the baked pixelfx sheets by rarity, after the prototype.
4. **The earned moment**: the write responses, the banner at the top with its actions, the `rate_title` mention.
   Share needs slice 5's page, so 4 and 5 ship together.
5. **Sharing a badge**: the public badge page and its Open Graph image.
6. **Everyone leaderboards**: Reviews, Lists, Shows finished, Seasons and Hidden gems, with week, month and season and
   the group-size rule.
7. **People you follow boards and Good calls**, once the follow spec's follow and block slices ship.
8. **Helpful**, and the talk-dependent badges, once comments and reactions ship.
9. **Recap**, ready by January 1: the data, the stored recap, the story cards, the share card and link.
10. **MCP and Discord**: `get_badges`, `get_recap`, `/badges`, the monthly board post.

Slices 1 to 6 don't need follows. The activity line in slice 4 waits for the activity spec.

## Out of scope for the first release

Levels and XP, challenges (sketched in the prototype), the TV's own badge display, taking back steps, and
notifications beyond the Inbox's own plans. The YepWatch app shows no badges itself; its decisions count toward the
Apps badges on the web.

## Open questions for the owner

None open.
