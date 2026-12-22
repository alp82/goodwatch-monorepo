# Follow and Similar taste

Members can follow or block each other and keep their Wishlist, Seen and Shows private; their scores are always
visible ([Q97](../community-talk/README.md#11-scores-are-always-visible-q97)). On Community › Find members,
**Similar taste** shows people who score titles the way they do. Activity, the Inbox and leaderboards among people
you follow come next and use the follow table.

Status: owner answers in (2026-12-12, Q40–Q47). Ready to split into tickets once the owner approves this version. No
issues yet.

Sources:

- Owner decisions: [community exploration brief](../../research/community-exploration-brief.md) (Q1–Q16, R3.1–R3.7,
  Prototype picks, build order Q28), and the answers to this spec's questions (section 10).
- Size: [community size and activity, 2026-12](../../research/community-size-activity-2026-12.md), plus the launch
  measurement in section 5 (2026-12-12).
- Visual reference only: the Finding members prototype, `goodwatch-webapp/app/routes/prototype.community-members.tsx`
  and `goodwatch-webapp/app/prototype/community-members/` (round 2, 250183062 and 550d559ba). It calls the section
  "taste neighbors". The section on Community › Find members is **Similar taste**. No prototype code, route or name moves to production
  ([member profile Q11](../member-profile/README.md)).
- Builds on: the [member profile](../member-profile/README.md) (`/u/:handle`, 8 visibility parts), the member match
  (`app/server/taste/member-match.server.ts`, `app/server/taste/member-match-formula.ts`,
  `app/server/profile/compare.server.ts`, tiers in `app/domain/profile-taste.ts`), Better Auth, CrateDB `doc.*`.
- Read next to it: the [badges spec](../community-badges/README.md), whose boards among people you follow read this
  build's follow table (`followingIds`, `followerIds`, `hiddenFrom`, `sharesWithMembers`).

Paths below are relative to `goodwatch-webapp/` unless they start with another top-level folder.

## What this build decides

| # | Decision | From |
|---|---|---|
| F1 | One-way follow. Two members who follow each other are **Friends**. | Q8 |
| F2 | Following needs a verified email, 10 scored titles and a handle. Anyone with a profile can be followed. | R3.4, Q45 |
| F3 | The Follow button is quiet grey everywhere, the profile included. It shows on profiles and under Similar taste. | Prototype picks |
| F4 | Every profile shows its follower and following counts to everyone. Who exactly follows whom stays private to the two members: only you open your own Following and Followers. | Q40 |
| F5 | Block from day one: the two members stop seeing each other while signed in, and the follows between them end. Block ships before Follow. | R3.3 |
| F6 | The opt-out is a one-press preset over the existing Who sees what parts (Wishlist, Seen, Shows), not a new mode. Scores left it with Q97. | Q9, Q43, Q97 |
| F7 | A member whose scores are hidden from other members never appears under Similar taste and shows no member match on their profile. Superseded by Q97: scores can't be hidden, so everyone qualifies. Their scores still count in anonymous totals at the `/stats` minimums, `/stats` included. | Q9, Q46, Q97 |
| F8 | Similar taste: a match from 5 titles in common, always with the exact count and a four-step bar (5/15/30/50). Under 15 the bar alone carries the uncertainty: no "so far", no other hedging words. | Prototype picks, Q27 |
| F9 | The profile's member match keeps its tier at any count and gains the count and the bar. The 5-title floor is for Similar taste. | Q42 |
| F10 | Score agreement counts in the member match from 5 titles in common, down from 10. | Q47 |
| F11 | Eligible members appear immediately. The in-app banner remains until they choose Got it or Edit privacy. | Plex lesson, Q41 |
| F12 | Use **Similar taste** for the section heading, navigation and glossary. Use the same name in code. | Q42 note |
| F13 | MCP gets the read-only `get_similar_taste` tool in this build. Everything else from R3.5 comes later. | R3.5 |
| F14 | Profiles join the sitemap in this build's last slice, once Similar taste is live. | R3.6, Q44 |

### Defaults this spec chose

Not in the brief; each is easy to change in review.

| Default | Value |
|---|---|
| Rate limits | 30 new follows an hour, 100 a day, 1 000 followed in all, 5 changes a day per pair, 50 blocks a day |
| Unfollow | One press, no confirmation (one press to undo) |
| Remove follower | Not in this build; Block covers it |
| Order within a tier | Percent pulled toward 50 below 30 titles in common (section 4) |
| Cards | Up to 12 per tier with details; the two lower tiers closed by default |
| Opted-out members | Can still see and follow people under Similar taste |
| Opt-out switch off | Sets the three parts back to `everyone` |
| Counts of a blocked pair | Counts are plain numbers and include everyone; a block ends the follows, so they drop out anyway |

## 1. Follow

### Model

- A follow is one row: `follower_id` follows `followee_id`. Unfollow deletes the row, so "who I follow" is always one
  indexed read and never needs a `deleted_at` filter.
- **Friends** is derived, never stored: both rows exist.
- A follow carries no notification in this build. The Inbox (next build) adds "new follower" and must not notify the
  same pair twice within 30 days, so follow, unfollow, follow again does not ping twice. That rule belongs to the
  Inbox spec; this build only keeps `created_at` on the row.

### Tables

Both tables go into the `SCHEMAS` dict of `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`, next to the
other social tables, and are applied with `init_database` in `goodwatch-flows/windmill/f/sync/init/cratedb.py` (dry
run first), the same path `doc.user_avatar` took ([member profile Q31](../member-profile/README.md)). Each gets a
schema test like `goodwatch-flows/tests/test_discord_link_schema.py`. Creating them is slice 1 and is the only
database change in this build.

```python
"user_follow": {
    "columns": {
        "follower_id": "TEXT NOT NULL",  # auth_user.id of the member who follows
        "followee_id": "TEXT NOT NULL",  # auth_user.id of the member being followed
        "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
    },
    "primary_key": ["follower_id", "followee_id"],
    "shards": 1,
    "timestamps": False,
    "replicas": "0-1",
},
"user_block": {
    "columns": {
        "blocker_id": "TEXT NOT NULL",
        "blocked_id": "TEXT NOT NULL",
        "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
    },
    "primary_key": ["blocker_id", "blocked_id"],
    "shards": 1,
    "timestamps": False,
    "replicas": "0-1",
},
```

The other social tables soft-delete with `deleted_at` and filter on it in every read. These two hard-delete on
purpose: an ended follow or block carries nothing worth keeping, and one missing filter would quietly put an ended
follow back on every board and feed that reads the table. The Inbox keeps its own record of what it already told a
member.

Why this shape:

- Every query the next builds need is a single-table read:
  - Following: `SELECT followee_id FROM doc.user_follow WHERE follower_id = ?`
  - Followers: `SELECT follower_id FROM doc.user_follow WHERE followee_id = ?`
  - Counts: the same two with `count(*)`.
  - Friends: `SELECT f.followee_id FROM doc.user_follow f JOIN doc.user_follow b ON b.follower_id = f.followee_id AND b.followee_id = f.follower_id WHERE f.follower_id = ?`
  - One pair (the button's state): two primary-key gets, which CrateDB answers in real time, so a follow is visible
    to its own next read without `REFRESH TABLE`. List and count reads can lag a write by the table's refresh interval
    (1 s by default); the button keeps its optimistic state for that second.
- **Contract for the badges spec**:
  - Boards among people you follow: `followingIds(me)` plus `me`. A block already ended any follow between the two,
    so these boards never read `user_block`.
  - Boards for everyone: drop `hiddenFrom(me)` (section 2).
  - Both: skip members whose ranked part is hidden from members (`sharesWithMembers`, section 3), for example Shows
    for "Shows finished". Scores are always visible (Q97), so boards on scores check no part.
- At today's size (162 handles) both tables stay tiny. At 100 000 follows they are still small for CrateDB; nothing
  here needs a cache.

### Server

New folder `app/server/community/`:

| Module | Exports |
|---|---|
| `follow.server.ts` | `follow(me, handle)`, `unfollow(me, handle)`, `followState(me, otherId)`, `followCounts(userId)`, `followingIds(userId)`, `followerIds(userId)`, `friendIds(userId)` |
| `block.server.ts` | `block(me, handle)`, `unblock(me, handle)`, `blockedEitherWay(a, b)`, `hiddenFrom(userId)`: every member blocked by or blocking `userId`, read once per request |
| `gate.server.ts` | `followGate(userId)`: `{ ok: true }` or `{ ok: false, missing: ("handle" \| "email" \| "scores")[], scored }` |
| `limits.server.ts` | The limits below, on the existing `rateLimiter` (`app/server/rate-limit.server.ts`) |

New domain file `app/domain/community.ts` (types and pure rules, importable from browser code):
`FollowState = "none" | "followsYou" | "following" | "friends"`, `followStateOf(youFollow, followsYou)`,
`FOLLOW_GATE_SCORES = 10`, the limits, and `sharesWithMembers` (section 3).

`follow()` checks, in order: not yourself, the other handle exists and is live, no block either way (answering as if
the handle did not exist), the gate, the limits. It is idempotent: following someone you already follow returns
`following` or `friends` and writes nothing. CrateDB has no transactions, so after its insert `follow()` reads the
block pair again and deletes its own row if a block appeared in between.

Account deletion removes every row where the member is on either side of both tables: add a step to
`deleteMemberData` in `app/server/account-deletion.server.ts`, the one place a future deletion flow calls (nothing
calls it yet).

### API

Resource routes in the style of `app/routes/api.profile.settings.ts`: signed-in member, same-origin `POST`, answering
with the new state so the button can settle. Each route ships with the slice that first presses it, so no write path
is live without the controls to see and undo it.

| Route | Slice | Body | Answer |
|---|---|---|---|
| `POST /api/block` | 5 | `{ handle, on: boolean }` | `{ blocked: boolean }`, or 429 with `retryAfter` |
| `POST /api/follow` | 6 | `{ handle, on: boolean }` | `{ state: FollowState, followers: number }`, or 403 with `{ gate: { missing, scored } }`, or 429 with `retryAfter` |

Lists are loaders on the owner's own page (below), not API routes.

Product events (`app/telemetry/product-events.ts`): `member followed`, `member unfollowed`, `member blocked`,
`member unblocked`, `follow gate shown` (with `missing`), `similar taste shown` (with the count). No handle or id of
the other member goes in event properties.

### The Follow button

One shared component, `app/ui/community/FollowButton.tsx`, with the prototype's look (quiet grey, rounded, two sizes)
built on the app's own button primitives:

| State | Label | Icon |
|---|---|---|
| Neither follows | Follow | plus |
| They follow you | Follow back | plus |
| You follow them | Following (hover or focus: Unfollow) | check |
| Both follow | Friends (hover or focus: Unfollow) | two people |

- A "Follows you" tag sits beside the handle on wider screens; phones leave it out because the button already says
  "Follow back".
- Never amber, never a primary button, on any page.
- Unfollow takes effect on press, with no confirmation.
- `aria-pressed` says whether you follow; the label names the person ("Follow @ana").
- The button is optimistic and rolls back with a short inline line on failure ("Couldn't follow. Try again."). On the
  profile it moves the follower count with it.

Where it shows in this build:

- **Profile header** (`ClusterControls` in `app/ui/profile/header/Controls.tsx`, placed by `InlineHeader` in
  `app/ui/profile/header/Layouts.tsx`): next to the match chip and Share, for a signed-in visitor on someone else's
  profile. Not on your own profile. A guest's press goes to sign in and comes back to the profile.
- **Similar taste** cards and rows on Community › Find members (section 4).

Later builds add it to the Community page, title-page members and share-list creators with the same component.

### Follower counts on every profile (Q40)

Every profile header shows **"12 followers · 4 following"** to everyone, guests included, next to the stat strip.
`loadProfileShell` (`app/server/profile/page.server.ts`) reads `followCounts(ownerId)` (two indexed counts) on each
load, outside the profile page caches, so a new follow shows on the next view. A count of 0 still shows: it is the
honest number, and members don't need to be told about a number that names nobody.

The counts are plain numbers. For the owner they link to their own Following and Followers; for everyone else they are
text. Nobody else can open the lists (F4).

### The gate

Following needs all three:

1. A **verified email**. Better Auth already refuses a session to an unverified user
   (`databaseHooks.session.create.before` in `app/server/auth/auth.server.ts`), and Google sign-ins arrive verified
   (`app/server/auth/WIRING.md`), so every signed-in member passes today. The gate still checks the session user's
   `email_confirmed_at` (set from `emailVerified` in `app/server/auth/runtime.server.ts`) so the rule holds if sign-in
   ever changes. Never read `doc.auth_user` with SQL: its payload is encrypted.
2. **10 scored titles**: rows in `doc.user_score` with a score, whole movies and shows. Episode, season and part scores
   don't count.
3. A **handle** (Q45), because the other member's Followers list shows you by handle.

The gate applies when you follow, not later: dropping below 10 scores keeps the follows you have. Being followed and
blocking need no gate.

When the gate is not met, the button still reads Follow. Pressing it opens a small popover (`FollowGate.tsx`) that
names only what is missing, one line each, with the way to fix it:

- "Following opens after 10 scored titles. You've scored 6." with Score titles (Rate more).
- "Pick a handle so people can see who follows them." with Pick a handle (`/settings/profile`).
- Should `email` ever come back: "Confirm your email to follow members."

The server runs the same check; the popover is only the friendly version.

### Limits against abuse

`rateLimiter.take(name, userId, windows)` (fixed windows on the Valkey cluster, falling back to per-process memory),
checked in `follow()` and `block()`:

| Limit | Value | Answer when hit |
|---|---|---|
| New follows | 30 an hour, 100 a day | 429, "You've followed a lot of people today. Try again tomorrow." |
| People you follow in all | 1 000 | 403, "You follow 1,000 people, the most there is." |
| Follow or unfollow of the same person | 5 changes a day per pair | 429 |
| Blocks | 50 a day | 429 |

The numbers are generous for a real person at today's size (162 profiles) and stop a script. Public counts make
follow-farming visible, so the per-pair limit also stops anyone from making a count jump up and down. The 1 000 total
is a count of the member's rows, so it holds whatever Valkey does. Members who hit a daily limit are logged
(`console.warn` with the member id) so the owner can look at them.

### Your own Following and Followers

A new owner-only page, `/u/:handle/follows` (tabs Following, Followers, Friends), reached from the counts on your own
profile header and from Similar taste. Everyone else gets a 404 there (F4). Each row: face, @handle, the member match
with its bar when there is one, the Follow button. New route `app/routes/u.$handle.follows.tsx`; add the address to
`app/domain/member-paths.ts` as a Taste-area page.

## 2. Block

What a block does, from the moment it is written:

- Writes the block row first, then deletes the follow rows both ways, in the same request. Both members' counts drop
  accordingly.
- Neither can follow the other (`follow()` answers as if the handle did not exist).
- Neither appears under Similar taste, Following, Followers or Friends for the other.
- The blocked member, signed in, gets the ordinary "No profile at this address" 404 on the blocker's profile, its
  tabs, its share lists and Compare. The check runs in `loadProfileShell` (`app/server/profile/page.server.ts`) and
  the share-list routes before any cached read, so the header's in-process match cache (`keep()` in
  `app/server/profile/header.server.ts`) and the profile page caches are never reached.
- The blocker, opening the blocked member's profile, sees only a short notice, "You blocked @ana. Unblock", so the
  block can be undone where it was made.
- The command palette's Members group drops them for the signed-in viewer where results are served
  (`app/server/command-palette/groups.server.ts`; the member list in `catalog.server.ts` is a shared snapshot).
- Every later surface (activity, comments, the Inbox, leaderboards, MCP, Discord) reads `hiddenFrom(me)` and drops
  those members. Each later spec says so in one line.

What a block can't do, said plainly in the confirmation instead of promised away:

- Signed-out views are not affected. A public profile, its share lists and its link-preview cards stay public to
  guests, so a blocked member who signs out can still read them, and can tell from that that they were blocked.
- Reviews on title pages are public content and stay; the comments build (One conversation) applies blocks to its
  stream.

Where:

- A "More" (three dots) menu in the profile header next to Follow, with **Block @ana** (`BlockMenu.tsx`). The
  confirmation: "You won't see each other on GoodWatch while signed in. Any follows between you end. @ana isn't told,
  and anything public stays public to people who aren't signed in." Buttons: Block, Cancel.
- **Settings › Edit profile › Blocked members**: the list with Unblock beside each. Unblocking does not restore
  follows.

## 3. Minimal opt-out (Q9)

The opt-out stops your Wishlist, your Seen titles and your Shows from showing to other members. Scores were part of
it until [Q97](../community-talk/README.md#11-scores-are-always-visible-q97) made them always visible. It maps onto the existing
visibility parts in `app/domain/profile.ts`:

| Part | Opt-out sets it to | Why |
|---|---|---|
| `wishlist` | `me` | Q9: Wishlist (Want to See) |
| `seen` | `me` | Q9: seen titles |
| `shows` | `me` | Q43: the Shows tab lists shows by watch status, so it shows which shows you've seen |

The other parts (`lists`, `taste`, `hours`, `activity`, `badges`) keep their values. Share lists keep their own per-list
visibility. Follower counts are not a visibility part and stay. The activity row already needs both `activity` and the
part an item comes from (`loadProfileOverview` in `app/server/profile/page.server.ts`), so with the opt-out it shows
nothing.

UI, in Settings › Edit profile › Who sees what (`app/ui/profile/edit/EditProfile.tsx`):

- One switch above the rows reads **Hide Wishlist, Seen and Shows**. On sets all three to `me`.
  Off resets them to `everyone`. Each row remains editable. The switch is on whenever all three are `me`.
- Under the switch, “Your recap stays private and your name stays off leaderboards. Your scores still show on your
  Public profile.”
- Who sees what has no Scores row since Q97.
- The picture and cover stay as chosen: a favorite's poster or a cover backdrop is a title the member picked to show.

The switch is a preset, not a new stored mode: `profile_visibility` keeps its shape, and `parseVisibility` and
`canSee` don't change. One helper joins them for community readers:

```ts
// app/domain/community.ts
/** Whether other members may see this part of a member's library on community surfaces (similar taste, follows,
 * activity, boards). Community surfaces are signed-in only, so "members" and "everyone" both pass. */
export const sharesWithMembers = (visibility: ProfileVisibility, part: ProfilePart) =>
  canSee(visibility, part, "member")
```

### Closing what still leaks

With Scores and Seen both hidden, the profile's Stats tab still lists titles the member scored:
`statsForViewer` (`app/server/profile/taste-stats-view.ts`) keeps each decade's titles (by GoodWatch score), every
person's titles and the facts' titles, only without scores. Slice 3 fixes that: **a title list needs the viewer to see
Scores or Seen**; counts and averages follow their own parts as today. Since Q97 the viewer always sees Scores. Slice 3 checks every profile surface that lists titles (Stats, the public portrait, Tropes,
Hot takes, the link-preview cards in `app/server/og-image/profile-content.server.ts`) against that rule, with a test
per surface.

### What hidden Scores mean beyond the profile (F7)

Since [Q97](../community-talk/README.md#11-scores-are-always-visible-q97) scores can't be hidden: a Scores audience saved before it
is ignored, so every rule below except anonymous totals falls away.

- **Similar taste** excludes people who hide Scores from members. "22 in common" and "you
  both loved" are derived from scores, so showing them would undo the opt-out.
- **Profile match**: the header says “Private scores” once. The match card and header chip show no tier, count or bar.
- **Their own view** stays the same. They can still see and follow people under Similar taste.
- **Anonymous totals** (Q9, Q46): hidden scores keep counting in anonymous totals that meet the minimum group sizes
  (`MIN_TITLE_MEMBERS = 10`, `MIN_AVERAGE_MEMBERS = 25`, `MIN_COUNTRY_MEMBERS = 10`, `MIN_SOURCE_MEMBERS = 10` in
  `app/server/stats/members.ts`). That includes the public `/stats` page: `memberCounts()` stops checking visibility
  for every total that has one of these minimums, replacing the owner rule of 2026-11-15 that counted only parts set to
  `everyone`. Numbers without a minimum keep the old rule. New community totals, such as the chart planned for title
  pages of how people under Similar taste rated a title, follow the same minimums.

## 4. Similar taste on the Taste page

### Section name

Use `SIMILAR_TASTE_NAME` from `app/domain/profile.ts` for the **Similar taste** heading, navigation and notices.
Refer to people “under Similar taste”. The tiers describe individual matches. **Close to your taste** refers to
titles near a taste group.

### What a member sees

**Moved 2026-12-22:** the whole section is on Community › Find members (`/community/find#similar-taste`,
`SIMILAR_TASTE_PATH`), rendered by `ui/taste/portrait/SimilarTaste.tsx`, and the Taste page no longer has it. The rest of
this section describes it as first built.

A new section, **Similar taste**, on the member's own Taste page. That page is `/u/:handle` for its owner
(`app/routes/u.$handle._index.tsx`) and `/taste` for members without a handle (`app/routes/taste._index.tsx`); both
render `TastePageBody` → `TastePortrait` (`app/ui/taste/portrait/`). The section sits after Vs everyone in `Page()` of
`TastePortrait.tsx` and gets a "Similar taste" entry in its section nav. Visitors, and the owner with `?as=visitor`, don't
see it: the list is personal. Members without a handle see their list; their Follow press shows the gate's "Pick a
handle" line.

Layout, from the prototype round 2:

- One line under the heading: "Members who score titles the way you do. Each shows how many titles you've both scored,
  and the bar fills at 15, 30 and 50."
- **Taste twins, Like-minded, Common ground**: each tier a heading in its match colour with a count and its one-line
  meaning, then cards. A card: face, @handle, tier word, the bar with "22 in common", the Follows you tag, the Follow
  button; "You both loved X, Y and Z" with up to four small posters (titles both scored 8 or more); "They love
  <title>. You haven't rated it. It fits your <pull> side." (their 9 or 10 you haven't rated, best fit first, picked the
  way Compare tastes picks it).
- **Some overlap, Different worlds**: closed under "Show 7 people with less in common"; plain rows (face, handle, tier,
  bar, count, Follow).
- **No match yet**: one quiet line with up to five faces: "12 more members have scored some of the same titles. They
  don't have a match with you yet." It counts eligible members (rules 1–4 and 7 below) with 1 to 4 titles in
  common, or with 5 or more but fewer than 5 liked titles. No tiers.
- **How a match firms up**: a closed panel at the end with the prototype's four steps (5, 15, 30, 50 or more titles),
  each with the bar at that step and one plain line. No "so far" anywhere.
- Empty states:
  - Fewer than 5 liked titles of your own: "Rate 5 titles you love to find people under Similar taste" with Rate more (the
    existing thin rule, `MIN_LIKED` in `app/domain/taste-rules.ts`).
  - Nobody yet: "Nobody here yet. Members show up as they score titles you've scored." with Score more titles.

Ordering within a tier pulls the percent toward 50 when it rests on few titles, so a 5-title twin doesn't sit above a
200-title twin (research: similarity below about 30–50 shared titles misleads):

```ts
rankValue = 50 + (percent - 50) * Math.min(1, shared / 30)
```

The tier itself comes from the raw percent (`matchTier` in `app/domain/profile-taste.ts`), so the word here is the
word on that member's profile.

### What the percent rests on (Q47)

The member match blends two things (`blend` in `app/server/taste/member-match-formula.ts`): how alike the two tastes
are (each built from the member's liked titles), and how closely the two scored the titles they have in common (30 %).
Today the second part starts at `SHARED_FROM = 10` titles in common. The owner moved it to **5** (Q47), the same point
where Similar taste starts, so every match a member sees there rests partly on their own scores.

What that changes, all in slice 2:

- `SHARED_FROM = 5` in `member-match-formula.ts`.
- The ranking tables rank blended pairs against blended pairs, so they must be rebuilt with the new rule: bump the
  Valkey key from `member-match:v1:ranks` to `member-match:v2:ranks` (and its lock) in `member-match.server.ts`. Until
  the first v2 table is built, the existing fallback (the blend itself is the share) applies.
- Every existing profile match moves a little, most for pairs with 5 to 9 titles in common. Nothing is stored per
  pair, so nothing needs migrating.
- Update member profile Q14/Q18 in `docs/implementation/member-profile/README.md` ("from 10 on" becomes "from 5 on").

Agreement on 5 to 14 scores is noisy; the bar and the exact count are how a member sees that, and the ordering above
keeps such matches below better-founded ones in the same tier.

### The bar and the count

New shared pieces, used on the Taste page, the profile match and the follows page:

- `app/domain/profile-taste.ts`: `MATCH_MIN_SHARED = 5`, `MATCH_BASIS_STEPS = [5, 15, 30, 50] as const`,
  `basisStep(shared)` (0 to 4).
- `app/ui/profile/MatchBasis.tsx`: four short vertical bars in the match colour, filled up to `basisStep`, then
  "22 titles in common" (or "22 in common" in tight rows). It animates with transform only and stands still under
  reduced motion. Screen readers get the count and "2 of 4 steps" in the label.
- `app/ui/profile/TierWord.tsx`: the tier in its match colour (`matchColor` in `app/ui/profile/match.ts`).

"In common" means titles both members scored (the same `media_type` and `tmdb_id` in `doc.user_score`), counted as
`sharedScores` in `member-match.server.ts` counts them.

### Who can be listed

Viewer A sees member B under Similar taste when all of these apply.

1. B has a live handle (each entry links to a profile).
2. B's Scores are shared with members (F7). Always true since Q97.
3. Neither has blocked the other.
4. B is not A, and B's account is not deleted.
5. A and B have scored at least 5 of the same titles.
6. Both tastes have at least `MIN_LIKED` liked titles (the match needs both tastes).
7. B doesn't owe the 2026-10-23 profiles strip (`owesProfilesStrip`), the rule search and the palette already use
   (`publicProfileSearchable` in `app/server/profile/search-eligibility.server.ts`), without its 20-score floor.

### How the list is computed

`app/server/community/similar-taste.server.ts`, `getSimilarTaste(viewerId)`:

1. **Everyone who shares a title**, with the count, in one statement:

   ```sql
   SELECT b.user_id, count(*) AS shared
   FROM doc.user_score a
   JOIN doc.user_score b ON b.tmdb_id = a.tmdb_id AND b.media_type = a.media_type AND b.user_id <> a.user_id
   WHERE a.user_id = ? AND a.score > 0 AND b.score > 0
   GROUP BY b.user_id
   ```

2. **Filter** to rules 1–4 and 7 with one read of `doc.user_profile` and one of the candidates' `user_setting`
   rows (`profile_visibility`, `profile_public_notice_seen`), plus `hiddenFrom(viewer)`.
   Split the rest: 5 or more in common go on to the match, the others to the "no match yet" count.
3. **Match** each candidate with the existing blend: stored tastes (`readStoredTaste`, never rebuilding one), the
   shared score pairs from one statement over the candidates' scores, and the existing `rankTables()`. This is
   `getMemberMatch` in a batch; factor the per-pair part out of `member-match.server.ts` so both use one formula.
   Candidates without enough liked titles join the "no match yet" count.
4. **Card details** (both loved, their pick) only for the cards shown first: up to 12 per tier.

**Cache**: the ranked list (ids, percent, shared counts and selected title keys) is kept with `cached()` from `app/utils/cache.ts`
(`name: "community-similar-taste-v1"`, `params: { userId }`, 6 hours, `staleMinutes: 0` like other member caches),
declared with `declareResettableCache` so `resetCache` can drop it. `markTasteChanged`
(`app/server/taste/member.server.ts`, called on every score, Wishlist, watch and import write) resets the viewer's
entry. Rules 1–4 and 7 run again on every read, after the cache, so a block, a new opt-out, a deleted handle or a
member who clears the older profile notice shows at once. A listed member's own new scores reach the viewer's list within 6 hours.

The section loads deferred: the Taste page renders first and the list fills in, so a cold compute never holds the page.

**Measured 2026-12-13** through the read-only Crate proxy, excluding internal accounts. Of 170 live profiles,
167 shared Scores with members, 143 also cleared the earlier profile notice, and 71 had at least five liked titles.
Actual matches also require stored tastes, enough overlap and no block. The cold overlap query took 75 ms for
the median eligible scorer by liked count and 58 ms for the most prolific. Log total compute time on every cache miss.

**How it scales**: the join grows with (the viewer's titles) × (members per title). At 10× today (about 3 000 scorers,
250 000 scores) it stays a per-request query behind the cache. When a cold compute passes 500 ms at p95, move step 1 to
a nightly Windmill job that writes each member's top 200 candidates to a `doc.similar_taste` table, or draw candidates
from the taste vectors in Qdrant and count titles in common only for those. The page, the rules and the cache stay the
same.

## 5. Similar taste notice

Discovery starts as soon as the conditions in section 4 are met. The banner controls notification only.

| Change | Newly visible to whom | Needs a notice |
|---|---|---|
| Block | Nobody; the blocked member is not told. | No |
| Opt-out | Hides more, never shows more. | No |
| Follow | Your follower and following counts, to everyone (Q40). The names stay private. | No: a number names nobody, and every count starts at 0. |
| Similar taste | Your handle, tier, titles in common, titles you both loved and one of your favorites, in strangers' Taste pages and their AI apps (MCP). It is all on your profile already, but today almost nobody finds profiles in the app. | **Yes** |

### The notice, in the app only (Q41)

1. **The strip** reads “Other members can see you under Similar taste in Community and in connected
   AI apps.” **Edit privacy** opens Edit profile at Who sees what. **Got it** dismisses the strip. Either action
   acknowledges the notice. Show it on signed-in pages to members with a handle who share Scores with members (all of
   them since Q97).
   Show the older profile announcement first if both are due. Only the two buttons dismiss the strip.
2. **At handle claim**, show “You may appear under Similar taste.” once above the permanent handle field.
3. **In Who sees what**, the Scores row in section 3 (removed with Q97).

Both buttons save `similar_taste_notice_seen = "yes"`. Claiming a handle and saving profile settings leave this
marker alone. The older profile notice still requires confirmation for members who owe it.

## 6. Other apps (R3.5)

| App | Feature | When | Notes |
|---|---|---|---|
| MCP | `get_similar_taste`: people under Similar taste with tier, titles in common and profile link | **This build**, slice 8 | Read-only, same `getSimilarTaste` and rules, top 20. No MCP writes for community (R3.5). Counts against the existing `mcp-read` limit. |
| MCP | What people I follow rated (recent scores of the people you follow, optionally for one title) | Next build, with activity | Needs the activity rules (which events show: the `activity` part plus the event's own part) written once and shared. |
| Discord | `/compare @member` in a server: both linked members' tier, count and bar, with a link to Compare tastes | Next build | New command in `app/server/discord/commands.ts` and `router.server.ts`; the Discord spec lists `/compare` as out of scope today, so it needs a line there. Applies blocks (scores are always visible, Q97). 8 linked accounts today. |
| Discord | Similar taste for linked members of a Discord server | Later | Needs a server-scoped privacy rule (who in a server may see your match) and the server's member list. |
| YepWatch | Follow people you shared a room with | Later | Participants with a `member_user_id` (`doc.yepwatch_participant`) and a handle get a Follow button in the room's people sheet (`PeopleSheet` in `yepwatch-app/src/features/room/Sheets.tsx`) and in Decision history. Real multi-person rooms: 4, 0 and 0 in the last three weeks, so it waits. |

## 7. Search engines (R3.6, Q44)

Similar taste provides in-app discovery. Once it is live, the weekly Windmill sitemap job includes public
profiles under the same rules as `publicProfileSearchable`. A live account and handle, at least 20 public scores
and clearance of the 2026-10-23 profile notice are required. Since Q97 a Scores audience saved earlier keeps no
profile out. The Similar taste
banner doesn't affect eligibility. The job checks each live page before publishing (see [Member profiles](../../sitemap.md#member-profiles)).
Share-list indexing remains separate under #163.

## 8. Glossary

Proposed `CONTEXT.md` entries, each added in the slice that first shows the word:

**Follow**:
A member's one-way choice to keep up with another member. Following needs a verified email, 10 scored titles and a
handle; anyone with a public profile can be followed. A profile shows how many follow it and how many it follows;
only the two members know who.
_Avoid_: Subscribe, Connect, Add friend

**Friends**:
Two members who follow each other. Nothing is stored for it; it is the two follows.
_Avoid_: Mutuals, Connections

**Block**:
A member's choice that stops them and another member from seeing each other on GoodWatch while signed in. It ends any
follows between them, and the blocked member isn't told.
_Avoid_: Mute, Ban

**Member match**:
How alike two members' tastes and scores are, 1 to 99, with a tier: Taste twins, Like-minded, Common ground, Some
overlap, Different worlds. Always shown with the number of titles in common and its four-step bar. Not the same as a
title's Taste match.
_Avoid_: Compatibility, Similarity, Taste match

**Titles in common**:
The titles two members have both scored; the count a member match shows next to its tier.
_Avoid_: Overlap, Shared ratings

**Similar taste**:
The section on Community › Find members that groups people by member match tier. Each match has at least 5 titles in common
with you. People listed here have cleared the earlier profile notice; their scores are always visible (Q97).
_Avoid_: Neighbors, Taste neighbors, Closest tastes (too near Close to your taste, which is about titles), Similar
users, Taste buddies

Also update **Public profile**: today it reads "The page listing a person's public share lists under their handle",
which predates `/u/:handle`. Proposed: "The page at `/u/:handle` that shows what a member shares: their taste, scores,
Seen, Wishlist, shows, share lists and stats, each part as the member lets others see it, and how many follow them."

## 9. Slices in build order

Each slice ships to everyone on its own (no feature switches) and adds its tests next to the code. Backend-heavy
slices are marked **[backend]**; those can run through Codex.

### Slice 1 [backend]: tables and server modules

- `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`: `user_follow`, `user_block`; tests
  `goodwatch-flows/tests/test_user_follow_schema.py` and `test_user_block_schema.py`; apply with `init_database` in
  `goodwatch-flows/windmill/f/sync/init/cratedb.py` (dry run first). The owner applies or approves the apply.
- `app/domain/community.ts`.
- `app/server/community/follow.server.ts`, `block.server.ts`, `gate.server.ts`, `limits.server.ts`.
- `app/server/account-deletion.server.ts`: clear both tables both ways.
- No routes yet; nothing visible to members.

### Slice 2 [backend first, then UI]: the match from 5 titles, with its count and bar

- `app/server/taste/member-match-formula.ts`: `SHARED_FROM = 5` (Q47), with its tests.
- `app/server/taste/member-match.server.ts`: ranking table and lock keys to `v2`.
- `app/domain/profile-taste.ts`: `MATCH_MIN_SHARED`, `MATCH_BASIS_STEPS`, `basisStep`.
- `app/ui/profile/MatchBasis.tsx`, `app/ui/profile/TierWord.tsx`.
- `app/ui/profile/taste/Compare.tsx` (and its `twins/` strip) and `app/ui/profile/header/Compare.tsx` (`MatchChip`,
  `OrbitMatchTag`): the count and the bar next to the tier, which stays at every count (Q42).
- `app/server/profile/header.server.ts`: the header match carries `shared` (`getMemberMatch` already returns it).
- `docs/implementation/member-profile/README.md`: Q14/Q18 says agreement counts from 5.

### Slice 3: the opt-out and hidden scores in totals

As built; Q97 later dropped Scores from the opt-out and Who sees what (`OPT_OUT_PARTS = ["wishlist", "seen",
"shows"]`, [Q97](../community-talk/README.md#11-scores-are-always-visible-q97)).

- `app/ui/profile/edit/EditProfile.tsx` (Who sees what): the switch, its line, the Scores row's line.
- `app/domain/profile.ts`: `OPT_OUT_PARTS = ["scores", "wishlist", "seen", "shows"]`, `isOptedOut(visibility)`.
- `app/server/profile/taste-stats-view.ts` and the other title-listing surfaces in section 3: no title lists without
  Scores or Seen.
- `app/server/profile/compare.server.ts`, `app/server/profile/header.server.ts`: no member match when the owner's
  Scores are hidden from members (F7), with “Private scores” shown once in the header.
- `app/server/stats/members.ts`: `memberCounts()` counts hidden parts in every total that has a minimum group size
  (Q46), with its header comment and tests.

### Slice 4: the notice

- `app/domain/profile.ts`: `owesSimilarTasteNotice(...)`.
- `app/server/profile/settings.server.ts` (`PROFILE_KEYS`) and `app/routes/api.user-settings.get.tsx`: the dismissal key.
- `app/server/account/summary.server.ts`: `similarTasteStrip` next to `profilesStrip`.
- `app/ui/site-strip/SimilarTasteStrip.tsx`, beside `ProfilesStrip.tsx`, plus the handle and Scores notices.

### Slice 5: Block

- `app/routes/api.block.ts`.
- `app/ui/community/BlockMenu.tsx`; `app/ui/profile/header/Controls.tsx` and `Layouts.tsx`: the More menu.
- `app/server/profile/page.server.ts` (`loadProfileShell`), `app/routes/u.$handle.tsx` and the share-list routes
  (`app/routes/u.$handle.lists.*`): 404 for the blocked member, the notice for the blocker, before any cached read.
- `app/server/command-palette/groups.server.ts`: drop blocked members for the viewer.
- `EditProfile.tsx`: Blocked members.
- `app/telemetry/product-events.ts`: `member blocked`, `member unblocked`.
- `CONTEXT.md`: Block, and the Public profile update.

### Slice 6: Follow on profiles

- `app/routes/api.follow.ts`.
- `app/ui/community/FollowButton.tsx`, `FollowGate.tsx`; `app/ui/profile/header/Controls.tsx` and `Layouts.tsx`:
  Follow, and the follower and following counts for everyone.
- `loadProfileShell`: the visitor's follow state and `followCounts`, outside the page caches.
- `app/routes/u.$handle.follows.tsx`, `app/domain/member-paths.ts`.
- `app/telemetry/product-events.ts`: `member followed`, `member unfollowed`, `follow gate shown`.
- `CONTEXT.md`: Follow, Friends.

### Slice 7 [backend first, then UI]: Similar taste on the Taste page

- The read-only measurement of cold compute time, and a fresh count of eligible members, before the UI.
- `app/server/community/similar-taste.server.ts`: candidates, filter, batch match, card details, cache, timing log.
- `app/server/taste/member-match.server.ts`: the per-pair match factored out for batching.
- `markTasteChanged` in `app/server/taste/member.server.ts`: reset the viewer's cached list.
- `app/ui/taste/portrait/SimilarTaste.tsx` (section, tiers, cards, rows, no-match line, firms-up panel, empty
  states), wired into `app/ui/taste/portrait/TastePortrait.tsx` and its section nav.
- `app/routes/api.taste.similar.ts` serves the signed-in viewer only. The owner’s section fetches it after the portrait renders, outside the page cache.
- `app/telemetry/product-events.ts`: `similar taste shown`.
- `CONTEXT.md`: Member match, Titles in common, Similar taste.

### Slice 8 [backend]: MCP `get_similar_taste`

- `app/server/mcp/tools.server.ts`: `get_similar_taste` in `ReadToolName` and `readToolDefinitions` (empty strict
  schema, like `get_taste`).
- `app/server/mcp/data.server.ts`: its branch in `readMemberTool`, with `url` and `link` for each profile as the other
  read tools return them; `app/server/mcp/policy.server.ts` if read tools are listed there.
- MCP guidance reads “Use `get_similar_taste` to find people listed under Similar taste in Community.”

### Slice 9: profiles in the sitemap

After slice 7 is live (Q44).

- `goodwatch-webapp/scripts/sitemap_profiles.py`: `PROFILES_IN_SITEMAP = True` enables profile selection, writing
  and inclusion in the index.
- Check that the next run of `goodwatch-flows/windmill/f/seo/regenerate_sitemaps.py` lists the expected profiles and
  that each answers `index`.

## 10. Owner answers (2026-12-12)

| # | Question | Answer |
|---|---|---|
| Q40 | Who sees follows? | Counts for everyone; the lists stay with the two members (F4). |
| Q41 | One-time email to handle owners? | No. The notice is in the app only (section 5). |
| Q42 | Hide the profile match's tier under 5 titles in common? | No, keep it (F9). The owner chose Similar taste for the section (F12). |
| Q43 | Does the opt-out also hide Shows? | Yes. |
| Q44 | Profiles in the sitemap in this build, after the list is live? | Yes (slice 9). |
| Q45 | Does following need a handle? | Yes. |
| Q46 | Does `/stats` count hidden scores in totals with a minimum group size? | Yes (slice 3). |
| Q47 | Score agreement from 5 titles in common instead of 10? | Yes, from 5 (slice 2). |
