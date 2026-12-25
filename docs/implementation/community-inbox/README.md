# Inbox and Weekly email

A bell in the site header opens a short list of things that involve the member: someone followed them, someone
replied or reacted, they reached a badge step, a title they want landed on their services. The bell's number counts
what's new among the people things and goes down as each line is viewed; newly available titles show in the list but
never add to it. Older lines are on the Inbox page. A Weekly email collects the same week on Wednesdays, starts Off until
the member turns it on, and reaches no member until the owner has tried it on their own account and approved it.

Status: owner answers in (2026-12-13, Q90–Q94, section 9). Tickets IN1–IN7 approved (Q109–Q110); issue numbers in
section 8.

Sources:

- Owner decisions: [community exploration brief](../../research/community-exploration-brief.md) (Q5, Q6, Q15, R3.3,
  R3.5, Prototype picks › Notifications, Q38, Q81). Later picks win over earlier rounds.
- Visual reference only: the notifications prototype, `goodwatch-webapp/app/routes/prototype.community-inbox.tsx` and
  `goodwatch-webapp/app/ui/prototype-community-inbox/` (9383f1fd6). The owner picked its **Bell with a short list**
  variant. No prototype code, route or name moves to production.
- Builds on: the [follow spec](../community-follow/README.md) (`doc.user_follow`, `hiddenFrom`, "the Inbox keeps its own
  record", section 1 Model) and the [badges spec](../community-badges/README.md) (one Inbox line at launch, Q38; steps
  reached on event "show as New on their next visit and in the Inbox").
- Read next to it: the [Talk spec](../community-talk/README.md), which produces replies and reactions, and the
  [Community page spec](../community-page/README.md), which owns member activity. Activity never reaches the Inbox.

Paths below are relative to `goodwatch-webapp/app/` unless they start with another top-level folder.
`crate_schemas.py` means `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`.

## What this build decides

| # | Decision | From |
|---|---|---|
| I1 | A bell in the header with a short list. Members only. | Picks, Notifications |
| I2 | The list holds things that involve you: new followers, replies to your comments, reactions to your reviews and comments, badge steps you reached, and newly available titles. What people you follow do stays in their activity, never here. | Q15, prototype settings copy |
| I3 | Newly available titles show in the list but don't add to the bell's number. | Picks, Notifications |
| I4 | The Weekly email starts Off for every member, new and existing, until they turn it on. | Picks, Notifications |
| I5 | Glossary words: **Inbox** and **Weekly email**. Notification stays under Avoid. | Picks, Notifications |
| I6 | The badge launch line ("Your badges are here") moves from the profile strip into the Inbox, without adding to the number. | Q38, badges spec Launch |
| I7 | Blocks hide both members from each other's Inbox at once. | R3.3 |
| I8 | No MCP, Discord or YepWatch delivery in this build. MCP stays read-only for community. | R3.5 |
| I9 | No feature switch: the bell ships to every member. PostHog events carry the member's identity. | PRODUCT.md, Q81 |
| I10 | No line for "a member with similar taste rated a title on your Wishlist". | Q90 |
| I11 | The bell's number goes down one by one, as each counted line is viewed. | Q91 |
| I12 | A full Inbox page holds the older lines; the bell keeps the short list. | Q92 |
| I13 | The Weekly email uses the account emails' sender (Purelymail) for now. | Q93 |
| I14 | The Weekly email goes out on Wednesdays at 14:00. It is designed and test-sent to the owner's own account first; no member gets it, or sees the choice to turn it on, until the owner approves. | Q94 |

### Defaults this spec chose

Not in the brief; each is easy to change in review.

| Default | Value |
|---|---|
| Gathering | One line per kind, object and UTC day: six follows in one day are one line ("@ana, @ben and 4 others followed you") |
| Viewed | A line counts as viewed once at least half of it has been on screen for one second in the open bell or on the Inbox page (Q91). Mark all read views them all. Shows "9+" above nine. |
| Short list | The bell: the latest 15 lines, newest first, grouped Today, Yesterday, Earlier this week, Last week, Earlier, then **See all** |
| Inbox page | `/inbox`: every kept line, 30 at a time (Q92) |
| Keep | Lines are deleted after a year |
| Same follower twice | No second follow line for the same pair within 30 days (follow spec, section 1) |
| Unfollow before you look | A follow line drops a follower who has unfollowed since |
| Per-kind switches | All on. Switching a kind off hides its lines and stops it counting; turning it back on shows them again |
| Weekly email | Wednesdays at 14:00 Europe/Berlin (Q94; the owner's time zone, until members have their own), only in weeks with at least one line, only the kinds switched on |
| One-tap off | Every Weekly email has a link that turns it off on a page with one button, and `List-Unsubscribe` headers |
| Phones | The bell sits in the top bar next to search and opens a sheet |

## 1. What reaches the Inbox

| Kind | Line | Counts | Lead picture | Opens | Produced by | Ships with |
|---|---|---|---|---|---|---|
| `follow` | "@ana followed you" · "@ana, @ben and 4 others followed you". One follower also gets the Follow button. | Yes | Face | The follower's profile, or your Followers list for several | `follow()` after a real insert (`server/community/follow.server.ts:77`) | Inbox slice 2 |
| `badge` | "You reached Took a chance: 25 titles" in the badge's own colour | Yes, until the step is seen | The badge mark | `/u/:handle/badges` with the badge open | `evaluateBadges` when it pushes a live step (`server/badges/evaluate.server.ts:109`) | Inbox slice 2 |
| `badge-launch` | "Your badges are here" | No | The Badges mark | `/u/:handle/badges` | The launch row's `inbox_line` (`evaluate.server.ts:120`) | Inbox slice 2 |
| `available` | "Wildwood is on Netflix now. It's on your Wishlist." | No | The poster | The title page | Read live from Recently landed (`getRecentlyLanded`, `server/newly-available.server.ts:227`), not stored | Inbox slice 3 |
| `reply` | "@ana replied to your comment on Severance · S2 E4" with the first line of the reply, covered if it is covered for you | Yes | Face | The comment, scrolled into view | Talk, when a reply is published | Talk slice 6 |
| `reaction` | "@ana and 3 others reacted to your review of Dune" with the reaction counts | Yes | Face | The review or comment | Talk, when a reaction is added | Talk slice 6 |
| `list-comment` | "@ana commented on your share list Shows that rewired my brain" with the first line | Yes | Face | The comment on the list page | Talk, when a share-list comment is published | Talk slice 8 |

Rules for every line:

- A line never shows text a member couldn't see on the page it opens. A reply on an episode the member hasn't watched
  shows "Covered until you've watched S2 E4" instead of its words (Talk, Spoilers).
- An actor who is blocked by or blocking the member (`hiddenFrom(me)`, `server/community/block.server.ts:61`) drops out
  of every line at read time. A line with no actors left is not shown.
- An actor whose account is deleted or whose handle is gone drops out the same way.
- A follow line drops followers who no longer follow (one `followerIds(me)` read, `follow.server.ts:103`).
- A badge line is read once its step is seen (`user_badge_step.seen_at`), wherever it was opened: the earned banner's
  See badge, the Badges tab, or the Inbox. Steps reached by import, bulk writes or history are pre-seen
  (`evaluate.server.ts:95-100`) and never make a line.
- Nothing in the Inbox reveals another member's scores, Wishlist, Seen or Shows. The kinds above carry none, which is
  why "a member with similar taste rated a title on your Wishlist" is not a kind (Q90).

### Newly available, without double counting

Newly available already has a number: it joins the New episodes signal on the Watch key (`useOpenerSignal`,
`ui/navigation/useWhatsNew.ts:27`; `CONTEXT.md:132-134`). The Inbox shows the same titles as plain lines and never
counts them, so a title landing moves one number, the Watch key's, as today. Opening the Inbox doesn't clear the Watch
key's number; a My movies or My shows visit still does (`CONTEXT.md:125-126,140-141`). The Inbox reads Recently landed
(the 14 days after a title landed, `CONTEXT.md:136-138`) at request time, so nothing is stored and a title that leaves
your services drops out by itself.

## 2. Data

### `doc.user_inbox`

One row per line, in `SCHEMAS` of `crate_schemas.py` next to `user_follow` (`crate_schemas.py:1506`), applied with
`init_database` in `goodwatch-flows/windmill/f/sync/init/cratedb.py` (dry run first), with a schema test like
`goodwatch-flows/tests/test_user_follow_schema.py`. Creating it is slice 1 and the owner applies or approves the
apply.

```python
"user_inbox": {
    "columns": {
        "user_id": "TEXT NOT NULL",       # the member whose Inbox this is
        "id": "TEXT NOT NULL",            # "<kind>:<object>:<UTC day>", so gathering is an upsert
        "kind": "TEXT NOT NULL",          # follow | badge | badge-launch | reply | reaction
        "object": "TEXT",                 # badge:<badge>:<step>, comment:<id>, review:<id>; empty for follow
        "actor_ids": "ARRAY(TEXT)",       # auth_user ids, newest last; empty for badge kinds
        "reactions": "OBJECT(DYNAMIC)",   # reaction kind -> count, reaction lines only
        "counts": "BOOLEAN NOT NULL",
        "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        "updated_at": "TIMESTAMP WITH TIME ZONE NOT NULL",  # last actor added; orders the list
        "read_at": "TIMESTAMP WITH TIME ZONE",
    },
    "primary_key": ["user_id", "id"],
    "clustered_by": "user_id",
    "shards": 1,
    "timestamps": False,
    "replicas": "0-1",
},
```

- Gathering: `INSERT … ON CONFLICT (user_id, id) DO UPDATE SET actor_ids = array_unique(actor_ids, excluded.actor_ids),
  updated_at = excluded.updated_at, read_at = NULL`. A new actor on a line you already read makes it new again.
- Lines are hard-deleted after a year by the daily job (section 5); `available` lines are never stored.
- `read_at` is set when the line is viewed (I11), so the number is simply the counted lines with `read_at` null.
- The badge launch line stays where it is (`doc.user_badge_launch.inbox_line`, `opened_at`,
  `crate_schemas.py:1466`) and the Inbox reads it, so the badges build needs no migration. Opening it from the Inbox
  sets `opened_at` like `openLaunch` does today (`server/badges/page.server.ts:90-94`).
- Follow dedupe (30 days per pair): before adding a follow actor, `addLine` checks for a `follow` row of this member
  with that actor in `actor_ids` and `created_at` in the last 30 days. Follows hard-delete and re-insert with a new
  `created_at` (`follow.server.ts:64-67`, `server/community/edges.server.ts:3`), so the follow table can't answer this
  itself; the Inbox row can.
- At today's size (162 handles, a few follows a day) the table stays tiny. At 100× it is still one clustered read of
  at most 30 rows per member and page.

### `doc.user_weekly_email`

The sent log, so a restart or a second process never sends a week twice (the auth mail queue is in memory and lost on
restart, `server/auth/mail.server.ts:50-116`).

```python
"user_weekly_email": {
    "columns": {
        "user_id": "TEXT NOT NULL",
        "week": "TEXT NOT NULL",          # ISO week, "2027-W03"
        "sent_at": "TIMESTAMP WITH TIME ZONE",
        "lines": "INTEGER",
        "state": "TEXT NOT NULL",         # claimed | sent | failed | empty
    },
    "primary_key": ["user_id", "week"],
    "clustered_by": "user_id",
    "shards": 1,
    "timestamps": False,
    "replicas": "0-1",
},
```

### `doc.user_weekly_premiere`

The premieres a member's Weekly emails told by a streaming hint (`docs/streaming-hints.md`), so that the offer that
follows isn't told again: `user_id`, `title_key`, `week` and `service_ids`, one row per member and title. Rows older than
a year are deleted with the Inbox's.

### Settings

Key/value rows in `user_setting` (`crate_schemas.py:867`), written through `setUserSettings`
(`server/user-settings.server.ts:115`). Keys missing from `UserSettingsSchema` are dropped on read, so each goes into
`UserSettingsMap` and `UserSettingsSchema` (`routes/api.user-settings.get.tsx:11-58`):

| Key | Values | Default (no row) |
|---|---|---|
| `inbox_follow`, `inbox_reply`, `inbox_reaction`, `inbox_list_comment`, `inbox_badge`, `inbox_available` | `on`, `off` | on |
| `weekly_email` | `off`, `weekly` | off |

`inbox_list_comment` is for comments on your share lists (Talk, section 9).

### Account deletion

`deleteMemberData` (`server/account-deletion.server.ts:34`) deletes the member's `user_inbox`, `user_weekly_email`
and `user_weekly_premiere` rows. Lines in other members' Inboxes where they were an actor drop them at read time (section 1), so no array rewrite
is needed.

## 3. Server

New folder `server/inbox/`:

| Module | Exports |
|---|---|
| `lines.server.ts` | `addLine(userId, { kind, object, actorId?, reaction?, counts })` (gathering, dedupe, the member's switch for that kind does not stop writing), `removeActor(userId, kind, object, actorId)` (an unreaction or a deleted reply) |
| `read.server.ts` | `readInbox(userId, { limit, before })`: stored lines + the launch line + Recently landed, filtered (blocks, deleted actors, ended follows, switched-off kinds, covered text), newest first, 15 for the bell or 30 a page; `inboxCount(userId)`: counted lines with `read_at` null and the kind switched on |
| `state.server.ts` | `markViewed(userId, ids)` (sets `read_at` on lines that have been on screen; a badge line's step is marked seen through `seen()` in `server/badges/page.server.ts:145`; the launch line sets `opened_at`), `markAllRead(userId)` |
| `weekly.server.ts` | `startWeeklyEmail()`, `weekFor(userId, week)`, `sendWeek(userId, week)` |

New domain file `domain/inbox.ts` (types and pure rules): `InboxKind`, `COUNTED_KINDS`, `gatherId(kind, object, day)`,
`dayGroup(updatedAt, now)` (Today under 12 h, Yesterday under 36 h, as the prototype's `dayOf`), `namesLine(handles)`
("@a, @b and 4 others"), `INBOX_KEEP_DAYS = 365`, `INBOX_BELL_LINES = 15`, `INBOX_PAGE_LINES = 30`,
`FOLLOW_REPEAT_DAYS = 30`, `VIEWED_AFTER_MS = 1000`.

Producers call `addLine` after their own write commits and never fail their write over it: an Inbox error is logged
and swallowed, like `badgeLaunchLine` does for the profile (`server/badges/page.server.ts:77-89`).

- `follow()` (`server/community/follow.server.ts:77`): on a real insert, `addLine(other, { kind: "follow", actorId:
  me.id, counts: true })`.
- `evaluateBadges` (`server/badges/evaluate.server.ts:109`): for each live step it pushes to `reached`, `addLine(user,
  { kind: "badge", object: "badge:<id>:<step>", counts: true })`. The on-event queue (`drain`, `:228`) goes through
  the same function, so steps from other members' actions reach the Inbox too.
- Talk (its slice 6): replies and reactions.

### API

Resource routes in the style of `routes/api.new-episodes.ts`: signed-in member, `Cache-Control: private, no-store`.

| Route | Method | Answer |
|---|---|---|
| `/api/inbox/count` | GET | `{ count }`. Polled like New episodes: on load, on window focus, after navigation, at most once a minute. |
| `/api/inbox` | GET | `{ lines, more }` for the open bell (`?limit=15`) or a page of the Inbox page (`?before=`). Reading doesn't mark anything. |
| `/api/inbox` | POST | `{ action: "viewed", ids }` (batched as lines come on screen) or `{ action: "read-all" }`, answers `{ count }`. |

The root loader never revalidates on navigation (`utils/root-revalidation.ts`), so the number is a client query (key
`["inbox-count", userId]`), never root loader data.

### Product events

Added to `PRODUCT_EVENTS` and, for new properties, the allow-list (`telemetry/product-events.ts:2-47,53-127`):

| Event | Properties |
|---|---|
| `inbox opened` | `count`, `lines`, `place` (bell, page) |
| `inbox line opened` | `kind` |
| `inbox all read` | `count` |
| `inbox kind switched` | `kind`, `on` |
| `weekly email switched` | `on`, `from` (`settings` or `email`) |
| `weekly email sent` | `lines`, `kinds` (server) |

They carry the member's identity like every other event (Q81). No free text.

## 4. The bell and the list

### Placement

- **Desktop**: in `SiteHeader` (`ui/navigation/SiteHeader.tsx:97-122`), between the search block (`:109-116`) and
  `AccountSlot` (`:117`). Members only; guests and the loading state get nothing in its place.
- **Phones**: in the top bar's `EndKey` (`ui/navigation/PhoneBar.tsx:161-169`) next to the search key. Settings bars
  hide the end keys (`PhoneBar.tsx:254`), so the bell isn't on settings pages; that's fine.
- The number uses the New episodes signal's look (`NewEpisodesMark`, `ui/navigation/bits.tsx:13-27`), as a separate
  `InboxMark` that reads the Inbox count. The two numbers never add up into one.

New components in `ui/inbox/`: `InboxBell.tsx` (button, mark, panel on desktop, sheet on phones), `InboxList.tsx`
(groups and lines), `InboxLine.tsx` (one line per kind), `InboxEmpty.tsx`.

### The panel

From the prototype's bell variant:

- Heading **Inbox**, **Mark all read** and a gear to Settings › Inbox and email.
- Lines grouped by day, the latest 15. Each: lead picture (face, badge mark or poster), the words, when, a dot while
  unread. A single follower gets the Follow button (`ui/community/FollowButton.tsx`); a reply quotes its first line; a
  reaction line shows the counts per reaction.
- **The number goes down per line viewed** (Q91): an `IntersectionObserver` marks a counted line viewed once at least
  half of it has been on screen for a second, batches the ids to `POST /api/inbox`, and the number drops by one for
  each. Opening the bell alone doesn't clear lines further down that were never scrolled to. A viewed line loses its dot
  the next time the list opens, so the reader still sees what was new this time.
- **See all** at the end opens the Inbox page.
- Footer with the Weekly email line, only once the owner has approved the Weekly email (section 5): "Want this as an
  email on Wednesdays?" with **Send me a weekly email** while it's off, "Weekly email on, Wednesdays." with a link to
  settings while it's on.

### The Inbox page (Q92)

`/inbox` (`routes/inbox.tsx`, members only, `private, no-store`, an `INBOX_PATH` in `domain/member-paths.ts`): the same
lines and groups as the bell, 30 at a time with **Show older** down to a year back, with **Mark all read** and the
gear. Lines are viewed on this page the same way. On phones it is a page of its own, reached from the bell's sheet.
- Motion: the panel fades and slides with transform and opacity only; nothing moves under reduced motion. Keyboard: the
  bell is a button with `aria-expanded`, the panel traps focus while open and closes on Escape, and the mark has a label
  ("3 new in your Inbox").

### Empty and nearly empty

Today nobody follows anyone much, Talk doesn't exist yet and about 68 members are active in a month, so most Inboxes
will hold a badge line and an arrival or two. That is the normal state, not an error:

- Nothing at all: "Nothing here yet. When someone follows you, replies or reacts, it shows here." with **Find people
  with similar taste** (Community › Find members, Similar taste section).
- Only arrivals and badges: the list as it is, with no filler.

## 5. Weekly email

### The owner's test first (Q94)

The Weekly email is designed and tried before any member can get it:

1. **Design.** Build the email (content below) and a dry run that renders any member's week to a local HTML file
   without sending (`goodwatch-webapp/scripts/weekly-email-dry-run.ts`; `--fixture busy|quiet` needs no database).
2. **Test sends to the owner only.** The owner-only admin page `/admin/weekly-email` (account menu, Admin; the old `/email/weekly-test` redirects there) shows the owner's
   last 7 days as the email and **Send it to me** sends exactly that to the owner's own account. The owner is the first
   id in the staff list (`FEEDBACK_STAFF_MEMBER_IDS`), resolved by account id, never by an address written into code or
   a ticket; everyone else gets a 404. It can be used as often as the owner wants while the design changes, and it
   writes no sent log. (A page rather than a script: the sender's credentials exist only on the deployed server, and
   its image carries no scripts.)
3. **Approval.** Until the owner approves, the scheduled job doesn't exist, the Settings choice and the bell's footer
   line aren't shown, and `weekly_email` can't be set by members. This is a one-time release gate on an unfinished
   email, not a feature switch: once approved, it ships to everyone at once (I9).

### Turning it on and off

- Off for everyone at launch and for every new member (I4). No one-time email announces it; the panel footer and
  Settings offer it once the owner has approved it.
- **Settings › Inbox and email**: a new page `routes/settings.inbox.tsx`, with a `SETTINGS_PATHS` key
  (`domain/member-paths.ts:173-187`) and a `SETTINGS_PLACES` row (`ui/navigation/areas.ts:641-678`), built from
  `SettingsPage` and `PagePart` (`ui/settings/SettingsPage.tsx:8,40`). Two parts, with the prototype's words:
  - **In your inbox**: "Things that involve you. What the people you follow watch stays in their activity, never here."
    One switch per kind.
  - **Weekly email** (after approval): Off / Weekly. Off: "Off until you turn it on." On: "Wednesday afternoons, only
    in weeks when something happened. Every email has a link that turns it off."
- **Off from the email**: a link to `/email/weekly-off?u=<id>&t=<token>` where the token is an HMAC of the member id
  and the purpose with the server's secret. The page has one button, **Turn off the weekly email**, so link scanners
  that fetch the page don't switch it off. The email also carries `List-Unsubscribe` (only that page's HTTPS URL)
  and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`; a `POST` to the page with the token turns it off without the
  button (RFC 8058). This is the first unsubscribe in the app.

### Content

From the prototype's email mock:

- Subject: the most personal line first, then newly available: "ana followed you, and Wildwood is on Netflix now".
  Fallback "Your week on GoodWatch".
- Heading "Your week on GoodWatch", then sections in order: New followers, Replies, Reactions, Your Wishlist (Recently
  landed titles with `w92` posters), Badges. Button **Open your Inbox** (opens the site with the bell open).
- A Want to See show that premiered in the week on one of the member's services by a streaming hint is among the newly
  available titles, with the tag "Premiere". It follows the same switch (`inbox_available`) and isn't an Inbox line.
- A week with only arrivals: "A quiet week among members, but something you wanted landed on your services." A week
  with nothing: no email.
- Footer links **Choose what's in it** · **Turn it off**.
- Lines follow the same filters as the bell at send time (blocks, covered text, switched-off kinds).
- Built with `email()` in `server/auth/emails.server.ts:8-64`, so it looks like the account emails.

### Sending

- After approval: an in-process job beside `startBadgeRefresh` on the non-search roles (`entry.server.tsx:104-108`),
  copying the badges nightly guard (`server/badges/evaluate.server.ts:228-249`): a check every 15 minutes, and from
  Wednesday 14:00 Europe/Berlin a run guarded by Redis `inbox:weekly:<week>` and its `:lock`. The week it covers runs
  Wednesday to Tuesday.
- It reads the members with `weekly_email = weekly` from `user_setting`, claims `(user_id, week)` in
  `doc.user_weekly_email` (`state = claimed`, insert-if-absent), builds the week, and sends through `smtpTransport`
  (`server/auth/mail.server.ts:12-46`) one at a time with a short pause. Addresses are read one account at a time by id
  from the auth store (`server/auth/call-shapes.server.ts:7-12`), never by SQL over `doc.auth_user`.
- An empty week writes `state = empty` and sends nothing. A failed send writes `failed` and is retried once in the same
  run.
- A daily guard deletes `user_inbox` rows older than a year.
- Volume: at today's size a few dozen emails a week at most, through the account emails' sender (Q93; the owner says
  Purelymail's limits are generous).

## 6. Glossary

Proposed `CONTEXT.md` entries, added in the slice that first shows the word:

**Inbox**:
The list behind the bell in the header: things that involve you, such as new followers, replies, reactions, badge
steps you reached, and newly available titles. The bell's number counts new lines about people and badges; newly
available titles show without adding to it. What people you follow do is their activity, not your Inbox.
_Avoid_: Notification, Notifications, Alerts, Activity, Feed

**Weekly email**:
An optional Wednesday email with the week's Inbox lines. Off until the member turns it on; sent only in weeks when
something happened.
_Avoid_: Digest, Newsletter, Notification email

Keep **Notification** under Avoid in **New episodes signal** and **Newly available** (`CONTEXT.md:130,134`). The New
episodes signal also avoids "Unread count"; the Inbox's number is "the Inbox number" or "new in your Inbox" in docs and
copy, never "unread count" or "badge".

## 7. Other apps

| App | Inbox | When |
|---|---|---|
| Email | The Weekly email | This build |
| MCP | Nothing. A read tool for your own Inbox is possible later; R3.5 allows reads only. | Later, if asked |
| Discord | Nothing. No DM code exists (`server/discord/rest.server.ts` posts to channels only). | Later |
| YepWatch | Nothing. No push notifications in the app (`yepwatch-app/package.json`). | Later |

## 8. Slices in build order

Each slice ships to everyone (no feature switch) and adds its tests beside the code. **[backend]** slices can run
through Codex. Each slice is a GitHub issue, numbered below.

### IN1 (#836) [backend]: tables, settings keys and the line store

- `crate_schemas.py`: `user_inbox`, `user_weekly_email`; schema tests; apply with `init_database` (dry run first). The
  owner applies or approves the apply.
- `routes/api.user-settings.get.tsx`: the settings keys.
- `domain/inbox.ts`; `server/inbox/lines.server.ts`, `read.server.ts`, `state.server.ts` with tests for gathering,
  dedupe, ended follows, blocks, deleted actors, viewed lines and the one-year keep.
- `server/account-deletion.server.ts`: delete both tables' rows.
- Nothing visible yet.

### IN2 (#837): the bell with follows and badges

- `routes/api.inbox.ts`, `routes/api.inbox.count.ts`.
- `ui/inbox/*`; `SiteHeader.tsx`, `PhoneBar.tsx`; the number going down per viewed line.
- Producers: `follow()` and `evaluateBadges`.
- The launch line in the Inbox: remove `BadgesLaunchStrip` from `routes/u.$handle.tsx:68-70` and
  `ui/site-strip/BadgesStrip.tsx:44-58`, whose comment already says it waits for the Inbox (#812).
- `telemetry/product-events.ts`: `inbox opened`, `inbox line opened`, `inbox all read`.
- `CONTEXT.md`: Inbox.

### IN3 (#838): newly available lines

- `read.server.ts`: Recently landed from `getRecentlyLanded` (`server/newly-available.server.ts:227`), not counted.
- Tests: an arrival never moves the Inbox number and opening the Inbox never clears the Watch key's number.

### IN4 (#839): the Inbox page

- `routes/inbox.tsx`, `INBOX_PATH`, **See all** in the bell, paging to a year back (Q92).

### IN5 (#840): Settings › Inbox and email

- `routes/settings.inbox.tsx`, `SETTINGS_PATHS`, `SETTINGS_PLACES`; the per-kind switches. The Weekly email part
  waits for IN7.
- `telemetry/product-events.ts`: `inbox kind switched`.

### IN6 (#841) [backend first, then email]: design the Weekly email and test it on the owner

- `server/inbox/weekly.server.ts` (`weekFor`, `sendWeek`), the email template, the sent log, the one-tap off route
  `routes/email.weekly-off.tsx` with the HMAC token and the `List-Unsubscribe` headers.
- The dry run to a local file (`scripts/weekly-email-dry-run.ts`), and the owner-only admin page `/admin/weekly-email`
  (light/dark and phone/desktop preview, the sent log's weekly counts) that sends the owner's week to the owner only.
- `weeklyAudience()` returns the owner alone; `sendWeek` refuses anyone outside it. Members can't set `weekly_email`
  through `/api/user-settings/set` (only the off link sets it, to `off`).
- No schedule, no member-facing choice.

### IN7 (#842): open the Weekly email to members, after the owner approves IN6

- The Wednesday 14:00 job in `entry.server.tsx`, the Settings choice and the bell's footer line.
- Open the seams IN6 left closed: `weeklyAudience()` reads the members with `weekly_email = weekly`, the job calls
  `sendWeek(userId, weekKey(now))` for each, and `/api/user-settings/set` accepts `weekly_email`.
- `telemetry/product-events.ts`: `weekly email switched`, `weekly email sent`. `CONTEXT.md`: Weekly email.

Replies and reactions arrive with Talk slice 6 and share-list comments with Talk slice 8, which call `addLine`. Their
line components ship here with the others, so Talk only has to produce.

## 9. Owner answers (2026-12-13)

| # | Question | Answer |
|---|---|---|
| Q90 (IQ1) | Lines for "a member with similar taste rated a title on your Wishlist"? | No (I10). |
| Q91 (IQ2) | When does the bell's number go down? | Per line viewed (I11). |
| Q92 (IQ3) | A full page for older lines? | Yes: the Inbox page (I12, IN4). |
| Q93 (IQ4) | Which sender for the Weekly email? | The account emails' sender for now; Purelymail's limits are generous (I13). |
| Q94 (IQ5) | When does the Weekly email go out? | Wednesday 14:00, after it's designed and test-sent to the owner's own account only; no member gets it until the owner approves (I14, IN6, IN7). |
