# Talk: one conversation on title pages

Members talk about a title in one stream on its page. A review is a comment with a score: the optional text on your
rating. Everyone else's comments sit in the same stream, sorted Best, Newest or Following, with one level of replies
and a small set of reactions. Spoilers stay covered until you've watched; an episode's whole discussion stays covered
until you've watched that episode. A check at write time refuses links and digs at a person, covers likely spoilers
and briefly holds shouting. Reports go to the staff Discord forum, where the owner decides. Next to Talk, the title page
shows the share lists the title is in, and share lists get comments of their own.

Status: owner answers in (2026-12-13, Q95–Q103, section 16). Tickets TK1–TK10 approved (Q109–Q110); issue numbers in
section 15.

Sources:

- Owner decisions: [community exploration brief](../../research/community-exploration-brief.md) (Q4, Q12, Q13, R3.1,
  R3.2, R3.3, R3.4, R3.6, R3.7, Prototype picks › Comments and reviews and › Shareable growth cards, Q81).
- Visual reference only: the comments prototype, `goodwatch-webapp/app/routes/prototype.community-talk.tsx` and
  `goodwatch-webapp/app/ui/prototype-community-talk/` (27a7720ae), variant **One conversation** (`Stream`,
  `variants.tsx:310-464`); the share-list section in `goodwatch-webapp/app/ui/prototype-community-share/views-more.tsx:453-541`
  (round 2, 5d2a821fb). No prototype code, route or name moves to production.
- Builds on: the [follow spec](../community-follow/README.md) (`hiddenFrom`, `followingIds`, the gate, the limits;
  "the comments build applies blocks to its stream", section 2) and the [badges spec](../community-badges/README.md)
  (First review chip, Helpful, the conversation badges; tickets #826, #827).
- Read next to it: the [Inbox spec](../community-inbox/README.md) (reply and reaction lines) and the
  [Community page spec](../community-page/README.md) (reviews as activity, people you follow beside the score).

Paths below are relative to `goodwatch-webapp/app/` unless they start with another top-level folder.
`crate_schemas.py` means `goodwatch-flows/windmill/f/sync/models/crate_schemas.py`.

## What this build decides

| # | Decision | From |
|---|---|---|
| T1 | One stream per title: reviews and comments together. A review is a comment with a score; sorts are Best, Newest and Following. | Picks, One conversation |
| T2 | A review is the optional text on your rating, `user_score.review`: one per title, shown on the title page and your profile. | Q13 |
| T3 | Replies, one level deep. Reactions from a small fixed set. | Q12, prototype |
| T4 | Spoilers are covered until the reader has watched. A whole episode discussion is covered until the reader has watched that episode. | Q12, Picks |
| T5 | The check's strictness stays as prototyped: links and digs at a person are refused, likely spoilers are covered, shouting is held briefly. Flagged text is held or covered, never silently deleted. | Picks, R3.2 |
| T6 | The check is a Jev/TypeSafe call at write time, with no human queue. | R3.2, Q4 |
| T7 | Comments need at least 5 words; replies can be short. | Picks |
| T8 | Posting needs a verified email and 10 scored titles. | R3.4 |
| T9 | Reported comments and reviews go to the private staff Discord forum, like feedback reports. The owner decides. | R3.1 |
| T10 | Blocks hide both members' posts, replies and reactions from each other. | R3.3 |
| T11 | Reviews render on title pages and are indexable now. | R3.6 |
| T12 | Any language. | R3.7 |
| T13 | Owner controls for replies to your posts: Everyone, People I follow, Off. | Q12 |
| T14 | "In members' share lists" is its own title page section, neutral words, grouped by the suggestion a list started from or by titles that read alike. | Picks, growth cards round 2 |
| T15 | No MCP writes for community. No feature switch. PostHog events carry the member's identity, never the text. | R3.5, PRODUCT.md, Q81 |
| T16 | Posting needs a handle, on top of R3.4's gate. | Q95 |
| T17 | Imported reviews publish only when their member confirms. A member who missed the prompt sees it again in every discussion area where it applies, until they confirm or decline explicitly. The imports are extended to bring in reviews and comments. | Q96 |
| T18 | Reviews show on title pages with their score. Scores are no longer a visibility part: the switch goes, and a saved "Only me" or "Members" for Scores stops applying (section 11). | Q97 |
| T19 | Several reports never hide a post on their own; staff decide. | Q98 |
| T20 | Reviews need 5 words, like comments. | Q99 |
| T21 | Reactions and reports need sign-in only, not the 10-score gate. | Q100 |
| T22 | A reaction can be any emoji. A mapping says which count as Helpful for #827, starting with 👍 Agree and ❤️ Love this. | Q101 |
| T23 | schema.org Review markup on title pages now. | Q102 |
| T24 | Comments on share lists in this build. | Q103 |

### Defaults this spec chose

Not in the brief; each is easy to change in review.

| Default | Value |
|---|---|
| Lengths | Comments 5 words to 1 000 characters; replies 1 to 500 characters; reviews 2 000 characters |
| Edits | Your own posts, any time; each edit runs the check again and shows "edited" |
| Deleting | Your own posts: soft delete. A deleted comment with replies leaves "Deleted comment" above them |
| One reaction | One reaction per member per post; picking another switches it |
| Hide for me | Any post, from its menu, undoable |
| Shows | A post on the show as a whole covers like a title post: until the reader marks the show Seen or has watched every aired episode |
| Guests | Read everything not covered; covered text is never in the HTML |
| Placement | Talk after Episodes (shows) or At a glance (movies); "In members' share lists" right below Where to watch |
| Check outage | Every post is held for its author until the check answers; nothing goes live unchecked |
| Rate limits | Comments 10 an hour and 30 a day; replies 30 an hour; reactions 120 an hour; reports 20 a day; the same text twice in 24 hours is refused |
| Refused reactions | A short list of emoji that read as a dig at a person (starting with 🖕), refused like a dig in text |

## 1. The model

Three kinds of post, one stream:

| Kind | Stored in | One per | Score chip | Minimum | Where |
|---|---|---|---|---|---|
| Review | `doc.user_score.review` (text, T2) plus `doc.talk_review` (publication, cover, state) | member and title | Yes: the member's current score | 5 words (Q99) | Title stream; your profile |
| Comment | `doc.talk_post` | — | The author's score for that title or episode, if they have one | 5 words | Title stream, an episode's discussion, or a share list (section 10) |
| Reply | `doc.talk_post` with `parent_id` | — | No | 1 word | Under a review or comment |

Reactions (`doc.talk_reaction`) and replies point at a **target**: `review:<user_id>:<media_type>:<tmdb_id>` or
`post:<id>`. A review keeps its target key for life, so a reaction stays on it through edits and score changes.

### Reviews stay on `user_score`

Q13 makes the review the text on your rating, and the badges build already reads it there (a review counts at 60
characters or more, `server/badges/history.server.ts:106`, `server/badges/rules.ts:144`). So the text stays in
`user_score.review` (`crate_schemas.py:957`) and Talk adds a side row for what `user_score` can't hold: when it was
published, whether it is covered, and its state. A review shows in Talk only with a live `talk_review` row.

**First fix the review loss.** Today any score change on the web sets the review to null: `updateScores`
(`server/scores.server.ts:73-80`) sends `review: review || null`, and the upsert writes every column it's given
(`utils/crate.ts:534-541`). None of the web callers pass a review (`hooks/useUserDataMutations.ts:191-216`), so the
next re-score deletes it. MCP keeps it (`server/mcp/title-write.server.ts:320-328`). Slice 1 writes `review` only when
the caller sends one, adds a length limit and a type check to `routes/api.update-scores.tsx:6-16` (which spreads raw
JSON today), and stops using `user_score.updated_at` as a review time anywhere.

**Existing and imported reviews.** Four reviews exist, by two members (community size research, section 3.4).
Letterboxd imports can bring review text of up to 20 000 characters (`server/imports/files.server.ts:437-440`). At launch
the four existing reviews get a `talk_review` row after passing the check, with `published_at` set to the launch time.

### Imported reviews publish only when confirmed (Q96)

- An imported review gets a `talk_review` row in state `pending`. It shows nowhere but the member's own score until
  they answer.
- **At the end of an import** that brought reviews, the import summary asks once: "Publish your 12 imported reviews on
  their title pages?" with **Publish all**, **Choose one by one** and **Keep them private**. Each review still passes
  the check (section 5) before it goes live; one that fails stays `pending` with the check's words shown to its member.
- **Missed prompts come back.** As long as a review is `pending`, every discussion area where it applies asks again:
  that title's Talk shows the member a card above the composer, "You have a review of {title} from your Letterboxd
  import. Publish it here?", with **Publish** and **Keep private**; the member's own Scores tab marks it the same way.
  Ignoring or closing the card is not an answer: it comes back on the next visit.
- **Publish** sets state `live` and `published_at`; **Keep private** (or Keep them private) sets state `private`, and
  the prompt never returns for that review. A private review can still be published later from the member's own score.
- Reviews imported before Talk ships (none are known beyond the four web reviews) become `pending` at launch.
- Bringing more reviews and comments in from the other import sources is its own slice (section 12, TK9).

## 2. Data

All in `SCHEMAS` of `crate_schemas.py` next to `user_follow` (`crate_schemas.py:1506`), applied with `init_database`
(dry run first), each with a schema test. Slice 2 creates them; the owner applies or approves the apply. Every table
soft-deletes with `deleted_at` like the other social tables, because reports, the owner's decisions and the badges
need what was said and what happened to it.

```python
"talk_post": {
    "columns": {
        "id": "TEXT NOT NULL",                # ULID, sorts by time
        "user_id": "TEXT NOT NULL",
        "media_type": "TEXT",                 # movie | show; null on a share-list comment
        "tmdb_id": "INTEGER",
        "episode_tmdb_id": "INTEGER",         # set for an episode's discussion
        "season_number": "INTEGER",
        "episode_number": "INTEGER",
        "list_id": "TEXT",                    # set for a comment on a share list (then media_type and tmdb_id are null)
        "parent": "TEXT",                     # target key for a reply, null for a comment
        "source": "TEXT",                     # web, or the import source for an imported comment
        "text": "TEXT NOT NULL",
        "spoiler": "TEXT NOT NULL",           # none | author | check | staff
        "state": "TEXT NOT NULL",             # pending | private (imported comments, Q96) | live | held | hidden
        "check": "OBJECT(DYNAMIC)",           # verdict, probabilities, model, checked_at
        "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
        "edited_at": "TIMESTAMP WITH TIME ZONE",
        "deleted_at": "TIMESTAMP WITH TIME ZONE",
        "hidden_at": "TIMESTAMP WITH TIME ZONE",
        "hidden_by": "TEXT",                  # staff id, or "check" while held
    },
    "primary_key": ["id"],
    "shards": 1, "timestamps": False, "replicas": "0-1",
},
"talk_review": {
    "columns": {
        "user_id": "TEXT NOT NULL", "media_type": "TEXT NOT NULL", "tmdb_id": "INTEGER NOT NULL",
        "published_at": "TIMESTAMP WITH TIME ZONE",  # set once when it goes live; #826 and the Reviews board read it
        "spoiler": "TEXT NOT NULL",
        "state": "TEXT NOT NULL",             # pending (imported, unanswered) | private | live | held | hidden
        "source": "TEXT NOT NULL",            # web, or the import source
        "check": "OBJECT(DYNAMIC)",
        "edited_at": "TIMESTAMP WITH TIME ZONE", "deleted_at": "TIMESTAMP WITH TIME ZONE",
        "hidden_at": "TIMESTAMP WITH TIME ZONE", "hidden_by": "TEXT",
    },
    "primary_key": ["user_id", "media_type", "tmdb_id"],
    "shards": 1, "timestamps": False, "replicas": "0-1",
},
"talk_reaction": {
    "columns": {
        "target": "TEXT NOT NULL", "user_id": "TEXT NOT NULL",
        "reaction": "TEXT NOT NULL",          # one emoji (an RGI emoji grapheme, skin tone kept)
        "target_user_id": "TEXT NOT NULL",    # the author, for Helpful and the Inbox without a join
        "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL",
    },
    "primary_key": ["target", "user_id"],
    "shards": 1, "timestamps": False, "replicas": "0-1",
},
"talk_hidden": {
    "columns": {"user_id": "TEXT NOT NULL", "target": "TEXT NOT NULL",
                "created_at": "TIMESTAMP WITH TIME ZONE NOT NULL"},
    "primary_key": ["user_id", "target"],
    "shards": 1, "timestamps": False, "replicas": "0-1",
},
```

- Reactions hard-delete: taking a reaction back carries nothing worth keeping, like a follow.
- Account deletion (`deleteMemberData`, `server/account-deletion.server.ts:34`): delete the member's reactions and
  hidden rows, soft-delete their posts and review rows, and blank their text. Replies under them keep "Deleted comment".
- Reports reuse `feedback_report` (`crate_schemas.py:1339`) with a new kind (section 6).
- Size: at today's volume (4 reviews in all) the tables stay tiny. A title stream is one read by `(media_type,
  tmdb_id)`. When a busy title passes a few thousand posts, add `clustered_by` on `tmdb_id` in a new table version.

## 3. Who sees what

For each post and each reader, in this order:

1. **Deleted** posts never show; a deleted comment with live replies shows as "Deleted comment".
2. **Blocks**: posts, replies and reactions by members in `hiddenFrom(reader)` (`server/community/block.server.ts:61`)
   are dropped for a signed-in reader. Guests see public posts; a block can't reach signed-out views (follow spec,
   section 2, says so plainly in the block confirmation).
3. **Hidden by staff**: gone for everyone but the author, who sees "Hidden by GoodWatch after a report".
4. **Held**: only the author sees it, with "Only you can see this for a few seconds while a second check runs."
5. **Hidden for me** (`talk_hidden`): gone for that reader, with Undo where it was.
6. **Owner control**: replies from people the author's setting doesn't allow are hidden, not deleted, and come back if
   the setting opens again.
7. **Covered** (section 4): shown as a cover without its text.
8. **Pending and private reviews** (imported, not confirmed or declined, Q96): only their member sees them.
9. **Score chip**: always shown. Scores are no longer hidable (Q97, section 11), so a review always carries its score.

Authors need a live handle: a post shows under `@handle`, linked to the profile (Q95).

## 4. Spoilers

### When the reader counts as having watched

| Post on | Watched means | Read from |
|---|---|---|
| A movie | Any watch row; a score records one (`server/scores.server.ts:42-46`) | `getMovieTracking` (`server/tracking.server.ts:1703-1740`) |
| A show as a whole | State Seen, or every aired episode watched in any pass | `getShowTracking`, `WatchStateEntry` (`domain/tracking/storage.ts:619-638`) |
| An episode | A watch row for that episode in any pass, as the episode list already uncovers (`ui/tracking/EpisodeList.tsx:527-538`); an episode score records one (`server/episode-scores.server.ts:345-348`) | `getShowTracking` |

### What is covered

- On a title, a post with `spoiler` set (by its author, or by the check) is covered until the reader has watched. Other
  posts show openly. The author always sees their own post uncovered.
- On an episode, the **whole discussion** is covered until the reader has watched that episode (Picks), from the
  prototype's `EpisodeGate` (`ui/prototype-community-talk/scenes.tsx:289-327`): "Seen “{episode}”? {N} members talk
  about what happens in it. It stays covered until you mark it watched." with **I've watched it** (logs the watch
  through the existing tracking path) and **Show anyway**. A discussion with no posts has no gate.
- A cover reads "Spoiler · tap to show" with the reason ("Covered until you've seen Severance", "Covered until you've
  watched the episode"). Tapping fetches the text; once shown it keeps a small Spoiler tag.
- Covered text is never in the server HTML or the first JSON. `/api/talk/reveal` returns it on a tap, so crawlers and
  link previews never index a spoiler.
- An author can mark their own post a spoiler, and undo the check's cover with "It isn't a spoiler". That undo is
  recorded in `check` and goes to the owner's Discord thread only if the post is later reported.

## 5. The automatic check

### Order

Run on every new post and every edit, before anything is stored as live:

| Step | Rule | Outcome | Copy (prototype `parts.tsx:606-637`) |
|---|---|---|---|
| 1. Length | Comments under 5 words (T7); empty replies | Refused, text stays in the box | "{N} more words" |
| 2. Links | URLs, bare domains, "promo code", "follow me"-style ads. Code, language-neutral. | Refused | "Not posted: links and ads can't go in comments. Take the link out and post again." |
| 3. Repeats | The same text by the same member within 24 hours, anywhere | Refused | "You've already posted this." |
| 4. Digs at a person | Jev question (below) | Refused | "Not posted: this reads like a dig at a person. Say what you think of the show instead." |
| 5. Spam | Jev question | Held, staff thread opened | "Posted, but only you see it while a second check looks at it." |
| 6. Shouting | Over 60% capitals among cased letters, `!!!`, or a character six times in a row. Code; scripts without case skip it. | Held for a few seconds, then a second check (step 4 with the stricter threshold); passes go live | "Posted, but only you see it for a few seconds while a second check looks at it." |
| 7. Spoiler | Jev question | Live under a cover (`spoiler = check`) | "Posted under a spoiler cover: it seems to tell what happens." with **It isn't a spoiler** |

Reviews follow the same order, except that a review is never held for shouting (the prototype ignores `hold` for
reviews, `scenes.tsx:109-113`), and refusals read "Not saved: …" because the score saves anyway.

### Jev questions

The repo already calls TypeSafe for search (`server/search-runtime/runtime.server.ts:10-36,378-401`, `JEV_MODEL =
"jev-1.13.0"`, `@typesafe-ai/sdk` 0.6.0). Talk adds `server/talk/check.server.ts` with one `systemOne` request per post,
asking three typed questions about the text with the title's name as context:

- Does it insult, mock or attack a person (a member, an actor, anyone), rather than the work?
- Does it reveal what happens in the title (plot events, deaths, twists, the ending)?
- Is it advertising or spam?

Thresholds start where the prototype's examples land (`parts.tsx:499-509` are the test cases) and live in
`domain/talk.ts`. The questions are language-neutral by design (R3.7); tests include German, Spanish and Japanese cases.
Use the `typesafe-ai` skill when writing the questions and state.

Operational rules:

- Deadline 1 500 ms like search. On a timeout, an overload (529), a missing key or a spent allowance, the post is
  stored **held** with `hidden_by = "check"` and the author is told "Only you can see this until a check finishes." A
  job retries held posts every minute. Nothing goes live unchecked and nothing is dropped (R3.2).
- `TYPESAFE_API_KEY` must be set on the page role, not only the search role (`docs/search-role.md:23-24`).
- Cost: Jev bills about $0.042 per million input tokens (`runtime.server.ts:23-29`); a post of 100 tokens costs well
  under a thousandth of a cent. Talk shares search's monthly allowance (`docs/search-overflow.md:3`). Log tokens per
  check so the owner can see both.
- The verdict, probabilities and model go into `check` on the row, so a report thread can show why something was
  covered or held.

## 6. Reports, the owner's decisions, and spam limits

### Reporting (R3.1)

- Every post's menu offers **Report** to signed-in members who didn't write it. Reasons, from the prototype
  (`parts.tsx:183-294`): Spoiler without a cover, Spam or ads, Mean to someone, Something else (with an optional line).
  After sending: "Thanks. You reported this and it's hidden for you." with Undo (the hide, not the report).
- A report writes a `feedback_report` row with a new kind `talk` (`server/feedback/schema.ts:20`,
  `server/feedback/discord-post.ts:47-52` accept four kinds today) and `dedupe_key = talk:<target>`, so more reports
  on the same post raise `duplicate_count` on one thread instead of opening new ones.
- The thread posts through `postDiscord` (`server/feedback/discord.server.ts:326-361`) to the staff forum
  (`DISCORD_FEEDBACK_FORUM_CHANNEL_ID`): the post's text, the title or episode, the author's handle and account age,
  the check's verdict, the reasons and how many members reported it, and a link.
- Staff decide with buttons, routed like the correction buttons (`server/discord/router.server.ts:412-414`,
  `server/feedback/review.server.ts:16`): **Keep** (closes the thread), **Cover** (sets `spoiler = staff`), **Hide**
  (state `hidden`; the author sees why), **Hide and block posting for 7 days**. Each decision is a
  `catalog_correction_event`-style line on the report and is undoable from the thread.
- Nothing hides for everyone without a staff press. The prototype's "if a few members report it, it's hidden for
  everyone" is not built (Q98).
- Held posts from step 5 (spam) open a thread the same way, with **Release** and **Hide**.

### Spam limits

On `rateLimiter.take` (`server/rate-limit.server.ts:97`) through the community `enforce` (`server/community/limits.server.ts:3-20`),
with the limits in `domain/talk.ts`:

| Limit | Value |
|---|---|
| Comments | 10 an hour, 30 a day |
| Replies | 30 an hour, 100 a day |
| Reviews | Bounded by scores; edits 20 a day |
| Reactions | 120 an hour |
| Reports | 20 a day (the feedback member limit, `server/feedback/handler.server.ts:116-117`) |
| Same text | Refused within 24 hours (check step 3) |
| Posting blocked by staff | 7 days, shown to the member as "You can post again on {date}." |

Members who hit a daily limit are logged with their id, as follows are.

### The gate (R3.4)

Posting a comment, reply or review needs a verified email and 10 scored titles, reusing `followGate`
(`server/community/gate.server.ts:6-20`), which also asks for a handle (Q95). The composer shows the gate's popover
(`ui/community/FollowGate.tsx`) with Talk's words: "Talk opens after 10 scored titles. You've scored 6." Reacting and
reporting need sign-in only (Q100).

## 7. The title page

### Placement and caching

- A new `talk` section in `useTitleSections` (`ui/details/title-sections.tsx:152-258`), after Episodes on shows and
  after At a glance on movies, with a reserved height in `sectionHeight` (`ui/details/section-heights.ts:86`) and an
  "On this page" entry.
- A `share-lists` section right below Where to watch (section 9).
- Title pages are cached hard: anonymous HTML up to 2.5 hours in the page cache (`docs/page-cache.md:282-292`), title
  data up to 24 hours (`server/title-details-cache.ts:18-22`), and a loader that sends `private`, `no-store` or a cookie
  turns the whole page private (`utils/headers.ts:28-39`). No document request may `defer`
  (`docs/navigation-cache.md:9`). So:
  - **Guests (and crawlers)**: the loader adds `talkPreview(title)`: the top five uncovered, live reviews and comments
    by Best, from a per-title cache of 5 minutes (`cached()`, `utils/cache.ts:647`, `name: "talk-preview-v1"`), inside
    the loader budget like `titleSidesWithin` (`server/title-sides.server.ts:55,229`). It is public data, so the page
    stays cacheable. This is how reviews are indexable (R3.6).
  - **Members**: the section fetches `/api/talk` (`private, no-store`) after paint, like Similar taste and Talked about
    now (`ui/talked-about-now/TalkedAboutNowSlot.tsx`), so blocks, covers, the Following sort, held posts and your own
    reactions are always the reader's own.
- **Review markup (Q102)**: the guest HTML also carries schema.org JSON-LD for the title (`Movie` or `TVSeries`, with
  name, year and URL) holding up to five `Review` items from the preview: `author` as a `Person` named by the handle
  with the profile URL, `reviewRating` (`ratingValue` the score, `bestRating` 10, `worstRating` 1), `reviewBody`,
  `datePublished` from `published_at`, and `inLanguage` when the check detected one. Only live, uncovered reviews go in;
  comments, covered and held posts never do. No `aggregateRating`: there is no member average with a minimum group
  behind it. Built in a new `utils/title-jsonld.ts` and emitted from the title routes' `meta` (`utils/detailsMeta.ts`
  emits none today; the only JSON-LD is the start page's, `routes/_index.tsx:60`). Checked with Google's Rich Results
  Test on one movie and one show before the slice closes.

### The stream

From the prototype's One conversation (`variants.tsx:310-464`), with the owner's heading words kept short:

- Heading **Talk** with the count of reviews and comments. No explanation line.
- Composer on top for members: **Comment** or **Review with your score** ("Your review" once you have one). The review
  side is the rating control with a text field; saving a review publishes it. Guests see "Sign in to join in".
- Sort: **Best**, **Newest**, **Following** (with the count of people you follow in it). Your own posts come first in
  every sort.
  - Best: people you follow first, then reactions from distinct members (not yours, not hidden from you), then reviews
    before comments, then newest.
  - Newest: `published_at` for reviews, `created_at` for comments.
  - Following: only authors you follow (`followingIds(me)`, `server/community/follow.server.ts:112`).
- On shows, a scope row: **The show** and the season's episodes as chips with a dot where there is talk (prototype
  `variants.tsx:418-438`). An episode chip opens that episode's discussion with its gate.
- Five posts, then "Show {N} more" (pages of 20 through `/api/talk?cursor=`).
- A card: face, @handle, Friend or You follow, when, edited; the score chip (`MemberScore` look:
  `selectedScoreStyle`, `scoreLabels`); the text or its cover; reactions as pills with counts and names on hover; Reply;
  the menu (Edit and Delete on yours; Report and Hide for me on others').
- Replies sit under their post, oldest first, two shown and "{N} more replies".
- Empty states:
  - No talk: "Nobody has talked about {title} yet." with **Leave the first comment** and **Score it and say why**.
  - Following with nobody: "Nobody you follow has talked about it yet."
- Motion: transform and opacity only; nothing moves under reduced motion. The cover, Reply and reactions are buttons
  with names; the sort is a `Segmented` with a label.

### Reactions

Any emoji (Q101). The reaction row offers the prototype's four as quick picks (`ui/prototype-community-talk/data.ts:58-64`:
👍 Agree, ❤️ Love this, 😂 Funny, 🤔 Not sure) and a **+** that opens an emoji picker (a maintained, lazy-loaded picker
chosen in the slice, with search; no new font). Pills show each emoji used with its count, the most used first, three on
a phone and "+N" for the rest; names show on hover or long press.

- One reaction per member per post; picking another switches it, picking it again takes it back. Not on held, hidden
  or covered posts until revealed.
- The server accepts exactly one RGI emoji grapheme (`Intl.Segmenter` and the `\p{RGI_Emoji}` property in a `v`-flag
  regex), keeps skin tones, and refuses a short list that reads as a dig at a person (starting with 🖕), like a dig in
  text.
- **Helpful mapping** for #827: `HELPFUL_REACTIONS` in `domain/talk.ts`, starting with 👍 and ❤️ (any skin tone of 👍
  counts). Other members' helpful reactions on your reviews count for the Helpful board and the conversation badges; the
  owner can add emoji to the mapping later, and the board counts by the mapping at read time.

### Owner control for replies (T13)

A member-wide setting, **Who can reply to your reviews and comments**: Everyone (default), People I follow, Off, on
Settings › Inbox and email (the Inbox spec's page) and in the menu of your own post. People I follow: others can still
react. Off: existing replies are hidden, not deleted, and come back when it's turned on. Stored as `talk_replies` in
`user_setting`, added to `UserSettingsSchema` (`routes/api.user-settings.get.tsx:11-58`).

## 8. Reviews elsewhere

- **The rating flow and score controls**: wherever a member scores a title on the web (`ui/title-actions/TitleControl`,
  the quick list, the rating flow), "Want to say why?" opens the review field after a score, from the prototype's
  `RateAndReview` (`scenes.tsx:83-227`): "{Label}. Want to say why? Optional. It shows on {title} and your profile."
  Saved: "Saved. Your review is on {title} and on your profile."
- **The profile** (T2): a review shows under its title on the Scores tab and in a Reviews row on the overview, under
  the same rules as section 3, with the score. The profile gets no new visibility part.
- **The Following feed**: a published review is an activity event (Community page spec).
- **MCP**: `rate_title` keeps the review as it does today and gets no review parameter (R3.5). The member's own review
  stays in the title state it already returns (`server/mcp/title-write.server.ts:245`).
- **Imports**: publish only when their member confirms (section 1, Q96).

## 9. In members' share lists

Its own section on the title page (growth cards picks), right below Where to watch.

- **Which lists**: live (`deleted_at IS NULL`), `visibility = 'public'` (`server/share-lists/store.server.ts:51`),
  share cards only (five items, `LIST_SIZE`, `ui/share-card/model.ts:41`; AI-app collections with
  `collection_metadata` are left out), by members whose Lists part is visible to the reader and who aren't in
  `hiddenFrom(reader)`.
- **Lookup**: nothing finds lists by title today; every `user_list` read is by id or by member
  (`server/share-lists/view.server.ts:76,104,193,214`). Add `server/share-lists/title-index.server.ts`: an in-process
  index from title key to list ids over all public share cards, rebuilt every 10 minutes and reset on a list write
  (`server/share-lists/store.server.ts:275,454`). At today's size (11 public lists) that's trivial; past about 10 000
  public lists, move to a `user_list_item` table written with the list.
- **Grouping**: by the suggestion a list started from (`prompt_id`, 8 `LIST_PROMPTS`, `ui/share-card/model.ts:53-73`),
  then lists without one by a normalized title (lowercase, no punctuation or leading articles, digits kept). "Titles
  that read alike" beyond that waits until there are enough lists to need it.
- **Words**, neutral as the owner asked, because lists can be about anything ("Worst movies of 2024"): heading
  **In members' share lists**, then one row per group: the suggestion or list title, how many lists, the makers' faces,
  and links to the lists. "{title} is in {N} share lists, under {G} different titles." only when there are two groups
  or more. Never "loved", "top" or "best" unless it's the list's own title.
- **Few lists**: with none, the section isn't shown. With one, it's one row.
- Cached per title with the index; public data, so it renders in the guest HTML with the page.

## 10. Comments on share lists (Q103)

- **Where**: under the list on its page (`routes/u.$handle.lists.$id.tsx`), a **Comments** part with the same cards,
  composer, replies, reactions, reports and limits as Talk. Stored in `talk_post` with `list_id`.
- **Who sees them**: whoever may see the list. A public list's comments are public; an unlisted list's comments show to
  anyone with the link; a private list has no comments. Blocks drop both ways, and a blocked member already gets the
  ordinary 404 on the list (`guardList`, `server/community/block.server.ts:53`).
- **Spoilers**: a list spans several titles, so a comment flagged as a spoiler (by its author or the check) stays
  covered for everyone until tapped, with "Covered because it gives something away" (the prototype's list rule,
  `ui/prototype-community-talk/parts.tsx:297-303`).
- **The list maker's control**: **Who can comment** per list, Everyone (default), People I follow or Off, in the list
  editor (`routes/u.$handle.lists.$id_.edit.tsx`), from the prototype's `AudienceControl` (`scenes.tsx:346-373`). Off
  hides existing comments without deleting them; they come back when it's turned on. Stored as a new `comments` column
  on `user_list` (`crate_schemas.py:1231`; init adds missing columns), `everyone | following | off`.
- **The maker's Inbox**: a `list-comment` line, gathered per list and day (Inbox spec, section 1).
- **Caching**: share-list pages are cached 10 + 10 seconds for guests (`docs/page-cache.md:161-163`); comments render
  in the guest HTML from the same 5-minute preview cache as title pages, and members fetch theirs after paint.
- Empty: "No comments yet." for members, nothing for guests.

## 11. Scores are always visible (Q97)

The owner removed Scores from the hidable parts: reviews show on title pages with their score, and a member's scores
are visible wherever their profile is. This is its own slice (TK10) because it reaches well past Talk.

- `PROFILE_PARTS` (`domain/profile.ts:8-18`) drops `scores`; Who sees what (`ui/profile/edit/EditProfile.tsx:50`) loses
  the row. A saved `scores` value in `profile_visibility` is ignored on read (`parseVisibility`, `domain/profile.ts:95-103`)
  and dropped on the next save. The change is silent: no notice to the members who had narrowed Scores (5 members, all
  "Only me", every one of them also keeping their other parts to themselves; owner, #852).
- The opt-out preset (`OPT_OUT_PARTS`, `domain/profile.ts:39-46`) becomes Wishlist, Seen and Shows; its switch reads
  **Hide Wishlist, Seen and Shows**.
- Every reader of the Scores part, from `rg '"scores"'` over `goodwatch-webapp/app`, treats it as visible:
  - Profiles: `server/profile/scores.server.ts:18,31`, `header.server.ts:61,70` (the "Private scores" label goes),
    `page.server.ts:293`, `compare.server.ts:56`, `tropes-model.ts:48`, `routes/u.$handle._index.tsx:74,93`,
    `routes/u.$handle.stats.($view).tsx:42,155`, `routes/u.$handle.scores.tsx:33`, `ui/profile/header/Layouts.tsx:164`,
    `ui/profile/pages/TasteProfilePage.tsx:71`, `ui/profile/tropes/TropesTab.tsx:89`, `ui/profile/taste/ShareMenu.tsx:13`,
    `domain/profile.ts:53,62`.
  - Link previews: `server/og-image/profile-content.server.ts:95,135,153,227,234,254`.
  - Similar taste and follows: `server/community/similar-taste.server.ts:84` (rule 2 goes), `server/community/lists.server.ts:38`.
  - Badges: `domain/profile.ts:291-303` (`badgeAccess`), `server/badges/page.server.ts:48-55`,
    `server/badges/history.server.ts:323`.
  - Share lists: `server/share-lists/owner-scores.server.ts:16`.
  - Discord cards: `server/discord/profile-cards.ts:40,52`.
  - Sitemap and search: `server/profile/search-eligibility.server.ts:17` (`publicProfileSearchable`), and the Windmill
    side in `goodwatch-webapp/scripts/sitemap_profiles.py`.
  - MCP: `get_similar_taste` through Similar taste's eligibility; check the other read tools that return profile scores.
  - `/stats`: `server/stats/members.ts` (`memberCounts`) stops treating Scores as hidden.
  - Leaderboards and the recap (#821, #824, #825): their Scores checks fall away.
- The same slice updates the [follow spec](../community-follow/README.md) (F6, F7, sections 3–4, the Similar taste
  rules and glossary) and the [badges spec](../community-badges/README.md) (Leaderboards, Privacy and opt-out), and adds
  a line to `CONTEXT.md`'s Public profile entry.
- Tests: a member with a saved Scores "Only me" shows scores on every surface above; the opt-out leaves Scores alone.

**As built.** `ProfilePart` has no `scores`: readers drop their Scores checks, boards of scores (Reviews, Good calls,
Hidden gems) carry `part: null`, and `parseVisibility` reads only the parts in Who sees what, so a stored `scores` value
never counts, not even toward the Badges default (Q88). The sitemap script no longer reads `profile_visibility`. View
helpers that can still strip scores (`statsForViewer`, the portrait's `scores` option, `everyoneTakes`) are always
asked for them.

## 12. Reviews and comments from imports (Q96)

The existing imports are extended to bring in what members wrote elsewhere, landing as `pending` (section 1) so nothing
publishes without its member's yes:

What each source holds, as built in TK9 (#851):

| Source | What it holds | What the import does |
|---|---|---|
| Letterboxd | Review text per film (`reviews.csv`, with the date it was written) | The review on the score, with a `pending` `talk_review`, `source` `letterboxd`, `written_at` the review's date |
| Generic CSV | The Letterboxd import format's `Review` column | The same, `source` `csv` (the format has no review date: `written_at` empty) |
| Wishlist files | Watcharr's "thoughts" per title; the other wishlist files hold no member text | Watcharr thoughts as reviews, `source` `watcharr` |
| TV Time | Episode and show comments (`episode_comment.csv`, `comments-prod-comments.csv` in the official archive) | `pending` `talk_post` rows on the episode, or on the show, `source` `tvtime`, `written_at` the comment's date. Replies to other members, deleted comments and movie comments (TV Time movies have no catalog id) stay out. The files' headers aren't documented: the reader takes the usual column names and leaves a note, never an error, for a file it can't read |
| Trakt | Comments on movies, shows and episodes (`comments*.json`, Trakt's API comment objects) | `pending` `talk_post` rows on the title or episode, `source` `trakt`; Trakt's spoiler flag becomes the author's cover. Replies, season and list comments stay out |
| IMDb list | List and item descriptions | Notes, not reviews: not imported. IMDb exports no reviews |
| MovieLens | Ratings, tags, a wishlist | No member text beyond tags: nothing for Talk |
| Kodi | Library ratings and plays (`videodb.xml`) | No member text: nothing for Talk |
| TMDB | Ratings, watchlist, favorites, lists with entry notes | Entry notes are notes, not reviews; TMDB's API lists no account reviews: nothing for Talk |
| Plex | Ratings and plays | No member text (Plex's reviews are critics'): nothing for Talk |
| MyAnimeList / Kitsu | Personal notes (`my_comments`, Kitsu notes) | Notes, not reviews: not imported |
| MDBList | Ratings, watchlist, lists | No member text in what the reader reads: nothing for Talk |

- A review (text on a title the member scores) becomes the review with a `pending` `talk_review`. A comment on an
  episode becomes a `pending` `talk_post` on that episode, with `source` and the original date kept in `written_at`.
- An import never runs the check and never publishes. It never writes over a review that is out in Talk (`live`,
  `held` or `hidden`): that row is kept, and the Result says why. Undo takes back only what still waits or is
  private; a review or comment its member published since stays.
- Publishing an imported comment (or editing it, which is its member's Publish) runs the check and puts it in the
  stream as new; `written_at` keeps when it was first written.
- Pending imported comments follow the same prompts as reviews: once at the end of the import, then again in each
  episode's discussion until answered.
- Import previews say how many reviews and comments were found, before the member confirms the import.
- Text over the Talk limits is kept whole on the member's score but can't publish until it's shortened; the prompt
  says so.

## 13. Product events

Added to `PRODUCT_EVENTS` and the allow-list (`telemetry/product-events.ts:2-47,53-127`). Text never goes in
properties.

| Event | Properties |
|---|---|
| `talk posted` | `kind` (comment, reply, review), `scope` (title, episode), `verdict`, `words`, `media_type`, `tmdb_id` |
| `talk refused` | `reason` (short, link, repeat, dig), `kind` |
| `talk edited`, `talk deleted` | `kind` |
| `talk reacted` | `emoji`, `helpful`, `on` (review, comment, reply, list comment) |
| `talk import prompt answered` | `answer` (publish, keep private), `where` (import, talk, scores), `count` |
| `talk uncovered` | `scope`, `how` (tap, watched, show anyway) |
| `talk reported` | `reason` |
| `talk hidden for me` | `kind` |
| `talk sort changed` | `sort` |
| `talk replies setting changed` | `value` |
| `share lists section shown` | `lists`, `groups` |

The existing `review saved` event (`telemetry/product-events.ts:11`, fired by imports today) also fires when a review is
published on the web.

## 14. Glossary

Proposed `CONTEXT.md` entries:

**Talk**:
The conversation on a title's page: reviews and comments in one stream, with replies and reactions. An episode has its
own discussion, covered until you've watched it.
_Avoid_: Comments section, Discussion board, Forum

**Review**:
The optional text on your score for a title, one per title, shown in Talk with your score and on your profile.
_Avoid_: Rating text, Critique

**Comment**:
A post in Talk without a score, on a title, an episode or a share list. At least five words.
_Avoid_: Post (in copy), Message

**Spoiler cover**:
What hides a post's words until you've watched the title or episode, or tap to show it.
_Avoid_: Blur, Spoiler tag

## 15. Slices in build order

Each slice ships to everyone (no feature switch) and adds its tests beside the code. **[backend]** slices can run
through Codex. Each slice is a GitHub issue, numbered below.

1. **TK1 (#843) [backend] Keep reviews safe.** `updateScores` writes `review` only when given; length and type checks in
   `api.update-scores.tsx`; tests for re-score, MCP and imports.
2. **TK2 (#844) [backend] Talk store and check.** The four tables (with `list_id`, `source` and the review states);
   `domain/talk.ts` (limits, thresholds, target keys, `HELPFUL_REACTIONS`); `server/talk/check.server.ts` (code steps,
   Jev questions, held retries); `server/talk/store.server.ts` (post, edit, delete, react, hide, reveal, publish,
   keep private) with blocks, gate, handle and limits; `published_at` on reviews; account deletion; the launch check of
   the four existing reviews and `pending` rows for imported ones. No UI.
3. **TK3 (#845) The stream, read side.** `/api/talk`, `/api/talk/reveal`, `talkPreview` in the title loaders, the review
   JSON-LD, the `talk` section, cards, sorts, covers, the episode chips and gate, empty states. Reviews show from here
   on (R3.6).
4. **TK4 (#846) Writing.** The composer for comments, the review field in the score controls, check outcomes, edit and delete,
   the gate popover, the profile's reviews, and the publish prompts for imported reviews (at the end of an import and
   again in each Talk area).
5. **TK5 (#847) Reports.** The menu, `feedback_report` kind `talk`, the Discord thread and staff buttons, Hide for me.
6. **TK6 (#848) Replies, reactions and the replies setting.** Reply under posts, any-emoji reactions with the picker and the
   Helpful mapping, `talk_replies`, and the Inbox lines (`addLine` for `reply` and `reaction`).
7. **TK7 (#849) In members' share lists.** The title index, grouping, the section. Independent of 2–6.
8. **TK8 (#850) Comments on share lists.** The Comments part on list pages, the maker's Who can comment, the `comments`
   column, the `list-comment` Inbox line.
9. **TK9 (#851) [backend] Reviews and comments from imports.** Letterboxd reviews and TV Time comments as `pending`, Trakt
   comments where the export has them, the other sources checked, counts in the import preview.
10. **TK10 (#852) Scores are always visible.** Section 11, independent of the other slices.

The episode discussion is part of slices 3 and 4. The first review chip (#826) needs slice 4; Helpful and the
conversation badges (#827) need slice 6.

## 16. Owner answers (2026-12-13)

| # | Question | Answer |
|---|---|---|
| Q95 (TQ1) | Does posting need a handle? | Yes (T16). |
| Q96 (TQ2) | Do imported reviews publish in Talk? | Only when the member confirms. A missed prompt comes back in every discussion area until they confirm or decline explicitly. The imports are extended to bring in reviews and comments (T17, sections 1 and 12, TK9). |
| Q97 (TQ3) | With Scores hidden, does a review show on title pages? | Reviews show on title pages, and Scores are no longer hidable: the switch goes and a saved "Only me" stops applying (T18, section 11, TK10). |
| Q98 (TQ4) | Should several reports hide a post before staff look? | No; staff decide (T19). |
| Q99 (TQ5) | Do reviews need 5 words? | Yes, like comments (T20). |
| Q100 (TQ6) | Do reactions and reports need the 10-score gate? | No, sign-in only (T21). |
| Q101 (TQ7) | Which reactions count as Helpful? | Members can react with any emoji; a mapping says which count as Helpful, starting with Agree and Love this (T22). |
| Q102 (TQ8) | schema.org Review markup? | Yes, now (T23). |
| Q103 (TQ9) | Comments on share lists in this build? | Yes (T24, section 10, TK8). |
