# The Community page

A fourth top-level nav entry, **Community**, with three tabs: **Activity** (what members rate, finish, share, review
and reach, for the people you follow or for everyone, ordered by time), **Leaderboards** (the boards already ticketed
in the badges build) and **Find members**. Activity also shows up in two other places: a short section on the start
page, and the people you follow beside the score on title pages.

Status: owner answers in (2026-12-13, Q104–Q108, section 13). Tickets CP1–CP9 approved (Q109–Q110); issue numbers in
section 12. Leaderboards are #824 (Everyone) and #825 (People you follow); this spec gives them their tab and doesn't
repeat them.

Sources:

- Owner decisions: [community exploration brief](../../research/community-exploration-brief.md) (Q2, Q7, Q9, Q10,
  Q11, R3.3, R3.5, Prototype picks › Member activity and › Finding members, Q25, Q26, Q35, Q81), and the owner's
  feedback on the community lab, recorded in commit 791ebf232 on the local `ghostex/community-lab-in-real-pages` branch
  (2026-12-12), which is later than the prototype picks and wins over them:
  - Members and Following merge into one **Activity** view, with **People you follow / Everyone** as a toggle, the same
    `Segmented` the leaderboards use.
  - Activity, Leaderboards and Find members are a regular tab row (`AreaTabs`, as under Explore) at `/community`,
    `/community/leaderboards` and `/community/find`. On phones the top bar names the tab and opens the row's sheet.
  - No explanation lines or summary sentences on the Community pages.
- Visual reference only: `goodwatch-webapp/app/routes/prototype.community-activity.tsx` with
  `goodwatch-webapp/app/ui/prototype-community-activity/` (3006d203f, 8eac5e102), and
  `goodwatch-webapp/app/routes/prototype.community-members.tsx` with `goodwatch-webapp/app/prototype/community-members/`
  (3cbd5c4cb). The lab's merged `ActivityFeed` lives only on the lab branch. No prototype code, route or name moves to
  production.
- Builds on: the [follow spec](../community-follow/README.md) (`followingIds`, `hiddenFrom`, `sharesWithMembers`,
  Similar taste, section 6's "what people I follow rated" for MCP) and the [badges spec](../community-badges/README.md)
  (member activity journal, badge steps, Leaderboards).
- Read next to it: the [Talk spec](../community-talk/README.md) (reviews and their publication time) and the
  [Inbox spec](../community-inbox/README.md). Activity never reaches the Inbox.

Paths below are relative to `goodwatch-webapp/app/` unless they start with another top-level folder.
`crate_schemas.py` means `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`.

## What this build decides

| # | Decision | From |
|---|---|---|
| C1 | **Community** is a top-level nav entry with three tabs: Activity, Leaderboards, Find members. | Activity picks, lab feedback |
| C2 | Activity is one view with a People you follow / Everyone toggle. It opens on People you follow when you follow someone, on Everyone when you don't. | Lab feedback |
| C3 | Activity is ordered by time. | Activity picks |
| C4 | What counts as activity stays as built: ratings with their score, finished shows, new share lists, reviews and badge steps. Wishlist adds and single episodes are off. Bursts are combined. | Q10, Activity picks |
| C5 | Activity works with zero follows: Everyone is the member pulse. | Q10 |
| C6 | No explanation lines or summary sentences on Community pages: headings, controls and data. | Lab feedback |
| C7 | A Community section on the start page. | Activity picks |
| C8 | On title pages, the people you follow sit beside the score. | Activity picks |
| C9 | Leaderboards: one merged category set, opening on This month, with Following and Everyone boards (#824, #825). | Q25, Q26, Q35 |
| C10 | Find members: Similar taste, search by handle, share-list makers. Not suggestions from who your follows follow. | Q11 |
| C11 | A member appears in activity only where their `activity` part and the event's own part are shared with members. Opting out hides ratings, finished shows and their scores. Blocks hide both sides. | Q9, R3.3 |
| C12 | Aggregates follow the `/stats` minimums: 10 members behind a title or count, 25 behind an average. Hidden scores count in them. | Q9, Q46 |
| C13 | MCP gets a read tool for what the people you follow rated. No MCP writes. | R3.5 |
| C14 | No feature switch. PostHog events carry the member's identity. | PRODUCT.md, Q81 |
| C15 | On phones, Community replaces Home in the dock. The GoodWatch wordmark in the header is the way home, and the G key's menu gets a **Start** row. | Q104 |
| C16 | Guests get a guest view of Community. | Q105 |
| C17 | Activity shows right away, with a strip that tells members. | Q106 |
| C18 | Reactions on activity rows, after Talk's replies and reactions. | Q107 |
| C19 | The start page section stays small. | Q108 |
| C20 | Scores are always visible (Talk spec, section 11), so ratings need only the `activity` part. | Q97 |

### Defaults this spec chose

Not in the brief; each is easy to change in review.

| Default | Value |
|---|---|
| Window | Activity reaches back 30 days; "Show more" pages through it, 20 rows at a time |
| Bursts | A member's ratings within 6 hours of each other combine into one row ("rated 6 titles"); a rating with a review stays its own row; a show's rating merges into its finish (prototype `combineBursts`) |
| Filters | Everything, Ratings, Finished shows, Share lists, Reviews, Badges |
| This week | A side panel with Members, Ratings, Shows finished, Most watched, Most loved; each number hidden below its minimum |
| People to follow | Up to 5 from Similar taste, with "{N} titles in common" |
| Start page | Members only, up to 5 rows, one per person, People you follow first and then Everyone; "See all" to `/community` |
| Beside the score | Nothing when nobody you follow scored the title |
| Guests | The Community key and a guest view: Activity (Everyone only), Leaderboards (Everyone boards) and Find members (share lists and handle search); no start page section, nothing beside the score (Q105) |
| Search engines | Community pages are `noindex`: they change by the minute and carry no lasting content |

## 1. What counts as activity

| Event | Row | Needs the actor's parts | Produced | Counts once per |
|---|---|---|---|---|
| Rated | "@ana rated Dune [8]" or, combined, "@ana rated 6 titles" with posters and scores | `activity` | A first score of a whole movie or show (not an episode, season or part), not an import, an undo or a bulk minute | member and title |
| Finished | "@ana finished Severance [9]" | `activity`, `seen` (`shows` too for shows) | The badges' rule 2: the last aired episode watched through single, up-to, season or score origins (`server/badges/rules.ts:310-313`, `domain/tracking/machine.ts:563-570`). A Seen press alone isn't a finish. | member, show and pass |
| Share list | "@ana made a share list, {title}" with its posters | `activity`, `lists`, and the list public | A share card created public, or made public later; never AI-app collections | list |
| Review | "@ana reviewed Dune [8]" with the first lines (covered where Talk covers it) | `activity` | Talk publishing a review (`talk_review.published_at`) | member and title |
| Badge step | "@ana reached Took a chance, 25 titles" in the badge's colour | `activity`, `badges` | A live step (`user_badge_step` with `by_import = false`, not a launch backfill) | step |

Rules for every row, checked at read time, after any cache:

- Parts are checked for the viewer: `sharesWithMembers(visibility, part)` (`domain/profile.ts:48-49`) for a member,
  `canSee(visibility, part, "guest")` (`:68-72`) for a guest, which passes only parts set to Everyone. It's the same
  rule the profile's activity row uses: the `activity` part and the item's part (`loadProfileOverview`,
  `server/profile/page.server.ts:198-231`).
- The actor has a live handle, isn't in `hiddenFrom(viewer)` for a signed-in viewer
  (`server/community/block.server.ts:61-67`), doesn't owe
  the 2026-10-23 profiles strip (`owesProfilesStrip`, `domain/profile.ts:88-89`), and isn't the viewer (your own
  activity is on your profile).
- The source still exists: a removed score, a deleted or private list, a deleted review drop their row. The score shown
  is the current score.
- Events that the badges build treats as quiet (imports, undo, bulk minutes, `classify` in `server/badges/activity.ts:42-53`)
  never become activity.
- The opt-out (follow spec, section 3, which loses Scores with Q97) sets Wishlist, Seen and Shows to `me`, so an
  opted-out member's finishes vanish at once. Ratings, share lists, reviews and badges follow the `activity` part and
  their own parts.

## 2. Data

### `doc.member_event`

The badges journal (`doc.user_badge_activity`, `crate_schemas.py:1420`, written by
`server/badges/journal.server.ts:53-83`) has score, watch and part kinds only, works out "quiet" at read time, and
can't tell a finish without the rule-2 check. Rather than re-deriving five kinds from five tables on every request,
one small typed table records each activity event once:

```python
"member_event": {
    "columns": {
        "user_id": "TEXT NOT NULL",
        "id": "TEXT NOT NULL",                # rated:movie:603 | finished:show:95396:1 | list:<id> | review:movie:603 | badge:<badge>:<step>
        "kind": "TEXT NOT NULL",              # rated | finished | list | review | badge
        "media_type": "TEXT",
        "tmdb_id": "INTEGER",
        "subject": "TEXT",                    # list id, or badge:<badge>:<step> ("object" is reserved in CrateDB)
        "occurred_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
    },
    "primary_key": ["user_id", "id"],
    "clustered_by": "user_id",
    "shards": 1, "timestamps": False, "replicas": "0-1",
},
```

- The id makes every write idempotent, so "counts once per" in section 1 is the primary key. Re-scoring a title
  never makes a second Rated row.
- No score, text or visibility is stored on the row: those are read fresh, so a privacy change or a deleted score
  takes effect on the next read.
- Rows older than 90 days are deleted by the daily job.
- Account deletion deletes the member's rows (`deleteMemberData`, `server/account-deletion.server.ts:34`).
- Size: about 68 members active in a month write a few thousand rows a month. A 30-day read for Everyone is one query
  of at most a few thousand rows.

### Producers

| Kind | Where | How |
|---|---|---|
| Rated, Finished | The badge drain (`drain`, `server/badges/evaluate.server.ts:228-249`) | When it processes a member's pending journal rows, after the scoring minute has closed and bulk classification is final, it writes `rated` for non-quiet first scores of whole titles and `finished` for non-quiet watches that complete rule 2 (the same check the "Saw it through" badge uses). The drain only runs on deployed production (`server/badges/record.server.ts:83-87`), as the badges do. |
| Share list | `server/share-lists/store.server.ts:275,454` | On create or update, when the list is a public share card and has no event yet. |
| Review | Talk's publish (Talk slice 4) | When `talk_review` is first written. |
| Badge step | `evaluateBadges` (`server/badges/evaluate.server.ts:109`) | For each live step pushed to `reached`. |

Producers never fail their own write over an activity error; they log and move on.

### Backfill

Once, at launch, for the last 30 days: Rated from `user_score.created_at` without imported rows (`user_import_item`
with `apply_state = 'added'`) and bulk minutes, the way `/stats` excludes them (`server/stats/members.ts:28`); Finished
from `user_watch_log` through the rule-2 check; Share lists from `user_list.created_at`; Badge steps from
`user_badge_step.reached_at` for live steps only (historical backfilled steps have `seen_at = reached_at` and are
skipped). Reviews start with Talk.

## 3. Server

New modules in `server/community/`:

| Module | Exports |
|---|---|
| `activity-store.server.ts` | `recordEvent(userId, event)`, `deleteEvents(userId)` |
| `activity.server.ts` | `readActivity(viewer, { scope, kinds, before })`: the event rows, the actors' visibility and handles in one read each, the filters of section 1, the facts for each row (score, list, review preview, badge), bursts; `weekStats()` |
| `title-follows.server.ts` | `followsOnTitle(viewer, titleKey)`: people you follow who scored this title, with their score and review preview |
| `member-search.server.ts` | `searchMembers(viewer, q)` |

New domain file `domain/activity.ts`: `ActivityKind`, `ACTIVITY_KINDS`, `PART_FOR_KIND`, `combineBursts` (6 hours),
`ACTIVITY_DAYS = 30`, `activityFilter`.

**Caching.** One Everyone snapshot of the last 30 days of event rows (ids and times, no facts) is kept with `cached()`
(`utils/cache.ts:647`, `name: "community-activity-v1"`, 2 minutes, `staleMinutes: 0`) and declared with
`declareResettableCache`; `recordEvent` resets it. Everything personal (follows, blocks, parts, current scores) is
applied per request after the cache, so a block, an unfollow or an opt-out shows on the next load. People you follow is
the snapshot filtered by `followingIds(viewer)` (`server/community/follow.server.ts:112`).

**This week** counts members, ratings and finished shows from Monday 00:00 UTC (Q36), and Most watched and Most loved
(8 or more) by distinct members, through `/stats`-style counts that include hidden parts and show only from
`MIN_TITLE_MEMBERS` (10, `server/stats/members.ts:21`). Built hourly with the `/stats` refresh
(`startStatsRefresh`, `entry.server.tsx:106`) into Valkey. At today's size (19–29 members write in a week) the counts
show and Most watched and Most loved will usually stay hidden; that is expected.

### API

For members: `Cache-Control: private, no-store`, client-fetched after paint like `/api/taste/similar`
(`routes/api.taste.similar.ts`), because the start page's guest HTML is shared and title pages may not `defer`
(`docs/navigation-cache.md:9`). For guests (Q105): the Community loaders render the guest view in the HTML from a
guest snapshot (Everyone scope, guest visibility, no blocks), the same for every guest, so the page cache can keep it
like other anonymous pages; `activity` and `members` also answer guests with that shared view and
`Cache-Control: public, max-age=60`. `title` answers members only.

| Route | Answer |
|---|---|
| `GET /api/community/activity?scope=following\|everyone&kinds=&before=` | `{ rows, more, follows }` |
| `GET /api/community/week` | `{ members?, ratings?, finished?, mostWatched?, mostLoved? }`, each present only above its minimum |
| `GET /api/community/title?key=movie:603` | `{ people: [{ handle, avatar, score, review? }], more }` |
| `GET /api/community/members?q=` | `{ members: [{ handle, avatar, match? }] }` |

## 4. Navigation

- `AreaKey` (`ui/navigation/areas.ts:70`) gains `"community"`; `areaKeys()` (`:83-107`) adds Community after Explore,
  to `/community`; `areaOf` (`:131-136`) maps the `/community` prefix. Icon: user group, as in the lab.
- **Desktop**: the `AreaKeys` track in `SiteHeader` (`ui/navigation/SiteHeader.tsx:53-87`) shows the fourth key for
  everyone (Q105). The Inbox bell (Inbox spec) sits to its right for members, before the account slot. The wordmark
  already links home (`SiteHeader.tsx:44-47`).
- **Tab row**: a `COMMUNITY_TABS` list beside `EXPLORE_TABS` (`areas.ts:299-362`), rendered by `AreaTabs`: Activity
  (`/community`), Leaderboards (`/community/leaderboards`), Find members (`/community/find`).
- **Phones** (Q104):
  - The dock becomes Community · Watch · G · Explore · Profile: Community takes Home's cell in `DockKeys`
    (`ui/navigation/MobileDock.tsx:55-84`, the fixed grid at `:67`), as a `DockAreaKey` like the others, lit on
    `/community` pages. The dock's header comment and `aria` labels change with it.
  - The way home is the GoodWatch wordmark in the top bar (`ui/navigation/PhoneBar.tsx:244-245`, shown on the home bar
    today) and a **Start** row at the top of the menu the G key opens (`DockMenuKey`, `ui/account/AccountKey.tsx:62-77`;
    menu rows in `ui/navigation/areas.ts:719-791`), for members and guests. Bars that show a page title instead of the
    wordmark keep it; Start in the G menu covers them.
  - The top bar names the Community tab and opens the row's sheet like the other areas (`phoneBarOf`, `areaTabsOf`,
    `areaSheetOf`, `ui/navigation/phone-bar.ts:103-194`).
- `domain/member-paths.ts`: `COMMUNITY_PATHS` for the three tabs.
- Also list Community in the palette pages (`ui/navigation/palette-pages.ts`) and `destinations.ts`.
- Routes: `routes/community.tsx` (layout and tab row), `community._index.tsx`, `community.leaderboards.tsx`,
  `community.find.tsx`, all `noindex`. Guests get the guest view (section 5).

## 5. Activity (`/community`)

From the lab's merged view (commit 791ebf232), with no explanation lines:

- Controls in one row: **Whose activity** `Segmented`, People you follow (with the count) and Everyone, the same control
  as the leaderboards; **Show** `Segmented` with the filters.
- The list, grouped by day (Today, Yesterday, Earlier this week, then dates). A row: face (left out on a repeat row by
  the same person), @handle, the event words, when, and the body: a poster with the member's score, a review's first
  lines under its cover rules, a share list's posters, or the badge line. Rows link to the title, list, review or
  badge; faces and handles link to profiles. From the prototype's feed row (`ui/prototype-community-activity/parts.tsx:262-313`)
  with the app's own score square, poster and `SectionHeading`.
- People you follow with nobody followed: a **People to follow** panel in place of the list (Similar taste, up to 5,
  quiet grey Follow buttons, `ui/community/FollowButton.tsx`).
- No rows: "Nothing this week." and nothing else.
- Aside on wide screens, below the list on phones: **This week** (a short `dl` of the numbers above their minimums) and
  **People to follow**.
- Filters and scope persist in the address (`?scope=everyone&show=reviews`) so a link opens the same view.
- Ten or more people followed: 12 rows, then "Show {N} more".
- Motion: rows fade in with opacity only; nothing moves under reduced motion.

### Reactions on activity rows (Q107)

After Talk's replies and reactions (Talk slice 6), each activity row takes reactions the way a Talk post does: any
emoji, one per member per row, the quick picks and the picker, counts on the row. Stored in `talk_reaction` with the
target `activity:<user_id>:<event id>`; the actor gets a gathered `reaction` line in their Inbox. Blocks apply both ways;
guests see the counts but can't react. A combined burst row reacts as one target (its newest event).

### The guest view (Q105)

- Activity shows Everyone only, without the scope toggle, from members whose `activity` part and the event's part are
  set to Everyone. Follow buttons and People to follow send guests to sign in and back.
- Leaderboards show the Everyone boards under guest visibility (#824); the People you follow boards show a sign-in line
  in their place.
- Find members shows search by handle and share lists by members; Similar taste shows a sign-in line in its place.
- This week shows the same numbers as for members (anonymous totals at the `/stats` minimums).

### Telling members first

Activity makes something newly visible: what you rate, finish, share and reach, in strangers' Everyone view. The
brief's Plex lesson says to tell existing members before activity becomes visible. The pattern the owner chose for
Similar taste (F11, Q41) and badges (Q88) is to show right away and keep an in-app strip until it's dismissed. This
spec follows it, and the owner confirmed it (Q106):

- A strip like `SimilarTasteStrip` (`ui/site-strip/`): "People can see what you rate, finish and share under
  Community." with **Edit privacy** (Who sees what, the Activity row) and **Got it**. Saved as `activity_notice_seen =
  "yes"` in `user_setting` (`UserSettingsSchema`, `routes/api.user-settings.get.tsx:11-58`) and shown through the
  account summary (`server/account/summary.server.ts`) beside `similarTasteStrip`.
- Who sees what's Activity row gets one line: "Shows what you rate, finish and share under Community."

## 6. Activity on other pages

### Start page

- Members only (Q108 keeps it small): the guest start page is shared, stored HTML with a byte budget (`server/start-page/loader.server.ts:3-7,71-79`,
  `ui/start/browse/StartBrowse.tsx:6`).
- In `MemberStart` (`ui/start/MemberStart.tsx:370-372`), inside `roll-after`, before `StartBrowse`, where the lab put
  it. Heading **Members this week** with **See all** to `/community`.
- Up to 5 rows, one per person (the prototype's `onePerPerson`), from People you follow, filled up from Everyone. It
  fetches `/api/community/activity` after paint, with a reserved height so nothing shifts.
- Nothing to show: the section isn't rendered.

### Beside the score on title pages

- In the hero ratings block (`ratings()` in `ui/details/TitlePage.tsx:473-480`, used at `:665` and `:669`), next to
  `ScoreRing`: up to three faces of people you follow who scored the title, "@ana [8] and 2 more", over "People you
  follow". It reserves its width so the hero doesn't move.
- Pressing it opens a small panel: each person's face, handle, score, and review preview if they wrote one (covered
  where Talk covers it), linking to their post in Talk.
- Data from `/api/community/title` after paint. Rules: section 1's actor rules (scores are always visible, Q97); current follows
  only.
- Nobody you follow scored it: nothing is shown.

## 7. Find members (`/community/find`)

Headings and data only (C6). Three parts, from the members prototype (`app/prototype/community-members/variants/MembersPage.tsx`):

- **Search by handle**: one field, results as you type, "starts with, then contains" (prototype `matchHandles`,
  `parts.tsx:147-153`). Searches every member with a live handle who doesn't owe the profiles strip, minus
  `hiddenFrom(viewer)` for a signed-in viewer. Results: face, @handle, the member match with its bar when there is one
  (`ui/profile/MatchBasis.tsx`, members only), Follow (guests go to sign in).
  No result: "Nobody goes by @{q}." The handle list is a 5-minute in-process snapshot like the palette catalog
  (`server/command-palette/catalog.server.ts:146-230,270-272`), filtered per viewer.
- **Similar taste**: the whole section (`ui/taste/portrait/SimilarTaste.tsx`, `/community/find#similar-taste`). It is only
  here since 2026-12-22; before, this page showed up to 6 cards and the Taste page had the rest.
- **Share lists by members**: the newest public share cards (`server/share-lists/view.server.ts:193`), each with its
  maker's face and handle (`ShareListTile`, `ui/share-lists/ShareListTile.tsx:55-116`), minus hidden members.

Not in this build: "You played together" from YepWatch and Discord (4, 0 and 0 real multi-person rooms in three weeks;
`/together` stores no ballots), "Members who loved it" on title pages, and suggestions from who your follows follow
(Q11 rules that out).

The command palette's Members group lists guest-public profiles from one global snapshot
(`server/command-palette/groups.server.ts:53`). Check that it drops members blocked either way for the signed-in viewer
as the follow spec asked (section 2); if not, fix it in the Find members slice.

## 8. Leaderboards (`/community/leaderboards`)

The tab renders the boards of #824 (Everyone: reviews, lists, shows finished, seasons, hidden gems; week, month,
season; 10 members) and #825 (People you follow, Good calls), as specified in the badges spec's
[Leaderboards](../community-badges/README.md#leaderboards). This build provides only the tab and its route, and #824's
"Blocked by: Community page" points at the navigation slice here. Under C6, the boards carry no intro, standing
sentence or category lines (lab feedback); #824 and #825 should be read with that in mind. Guests see the Everyone
boards under guest visibility and a sign-in line in place of the People you follow boards (Q105).

## 9. Other apps

| App | Feature | When |
|---|---|---|
| MCP | `get_following_activity`: recent scores of the people you follow, optionally for one title, with handle, score, date and links | This build, last slice. Read-only, the same `readActivity` rules (Rated and Finished kinds), top 30. Added to `ReadToolName` and `readToolDefinitions` (`server/mcp/tools.server.ts:38-54,87`) with a branch in `readMemberTool` (`server/mcp/data.server.ts:271`), next to `get_similar_taste` (`:348-349`). |
| Discord | `/compare @member` | Not here; the follow spec planned it for the next build (section 6). It needs its own ticket. |
| YepWatch | Follow people you shared a room with | Later (follow spec, section 6). |
| Email | Nothing: the Weekly email never says what people you follow watched (Inbox spec). | — |

## 10. Product events

Added to `PRODUCT_EVENTS` and the allow-list (`telemetry/product-events.ts`):

| Event | Properties |
|---|---|
| `community opened` | `tab`, `scope` |
| `activity scope changed` | `scope` |
| `activity filter changed` | `show` |
| `activity row opened` | `kind`, `scope`, `place` (community, start, title) |
| `title follows opened` | `people` |
| `member search used` | `results` (never the query) |
| `activity notice answered` | `answer` (got it, edit privacy) |

## 11. Glossary

Proposed `CONTEXT.md` entries:

**Community**:
The top-level area for other members: Activity, Leaderboards and Find members. Guests see a read-only view.
_Avoid_: Social, Network, Members (as the area's name)

**Activity**:
What members rate, finish, share, review and reach, shown under Community for the people you follow or for everyone,
newest first. It never reaches the Inbox. Wishlist adds and single episodes aren't activity.
_Avoid_: Feed, Timeline, Pulse, Stream

**Everyone (in Community)**: in Activity and Leaderboards, "Everyone" means all members, as the toggle beside People
you follow. Elsewhere **You vs everyone** (`CONTEXT.md:273-274`) keeps meaning the GoodWatch score. Add one line to
that entry so the two don't get mixed up.

## 12. Slices in build order

Each slice ships to everyone (no feature switch) and adds its tests beside the code. **[backend]** slices can run
through Codex. Each slice is a GitHub issue, numbered below.

1. **CP1 (#853) [backend] Activity events.** `member_event` in `crate_schemas.py` (dry run, owner applies); `domain/activity.ts`;
   `server/community/activity-store.server.ts`; producers in the badge drain, the share-list store and
   `evaluateBadges`; the 30-day backfill; account deletion; tests for once-per rules, quiet events and rule 2.
2. **CP2 (#854) Community in the navigation.** The area key for everyone, the tab row, the three routes (Leaderboards and Find
   members as empty shells until their slices), Community in Home's place in the phone dock, Start at the top of the G
   menu (Q104), the palette, `COMMUNITY_PATHS`, `CONTEXT.md`: Community. Unblocks #824.
3. **CP3 (#855) The activity notice.** The strip, the Who sees what line, the setting key. Ships with or before slice 4.
4. **CP4 (#856) Activity.** `readActivity`, the snapshots for members and guests, `/api/community/activity`,
   `/api/community/week`, the page, filters, bursts, This week, People to follow, the guest view, empty states,
   `CONTEXT.md`: Activity.
5. **CP5 (#857) Members this week on the start page.** Members only, small (Q108).
6. **CP6 (#858) People you follow beside the score.** `followsOnTitle`, `/api/community/title`, the hero piece and its panel.
   Independent of slices 1–4.
7. **CP7 (#859) Find members.** Handle search, Similar taste, share lists by members, the guest view, the palette block check.
8. **CP8 (#860) [backend] MCP `get_following_activity`.**
9. **CP9 (#861) Reactions on activity rows** (Q107), after Talk slice 6 and slice 4.

Reviews join Activity when Talk slice 4 ships.

## 13. Owner answers (2026-12-13)

| # | Question | Answer |
|---|---|---|
| Q104 (CQ1) | Where does Community go on phones? | It replaces Home in the dock. The header's GoodWatch wordmark is the way home, and the G key's menu gets a Start row (C15). |
| Q105 (CQ2) | Can guests see Community? | Yes, a guest view (C16). |
| Q106 (CQ3) | Activity right away or after each member's Got it? | Right away, with the strip (C17). |
| Q107 (CQ4) | Reactions on activity rows in this build? | Yes, after Talk's replies (C18, CP9). |
| Q108 (CQ5) | Keep the start page section small? | Yes (C19). |
