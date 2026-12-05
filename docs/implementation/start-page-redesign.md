# Start page

**Status:** built on branch `start-page-roll` for issue #798 (December 4, 2026). It replaces the search-first start
page (spotlight, mood picker, ledge, "this or that") that this file described until then; that version is in git
history.

The page is the design the owner approved over ten prototype rounds (branch `prototype/start-page`, variant `t1` with
`t4`'s trailer button; the round briefs live with the prototype). The prototype was throwaway code: production is a
rewrite under the names below, and nothing imports the prototype.

## What the page is

One **roll** in the painted room. A roll is one thing to watch by, said as two or three **tags** ("Dark" + "Comedy",
"Sports" + "1980s"), and every roll is a real Browse page or blend, so it has a page that lists the same titles.

- **Guests.** An eyebrow ("How about"), the roll's tags as the headline (each a button that opens what it can become),
  "Add" for a third tag, and the amber dice ("Roll again"). Under the dice, on the sofa's backrest, a small round
  play button "How it works" opens the intro film. Under the sofa, "Tap the ones you loved" and the roll's titles: one
  row on a wide screen, a two-row grid of eight on a phone, paged by the quiet "Back" / "More" pills. A poster is a
  love toggle (ring, heart, lift); its small "i" opens the title page. From the first loved title the page reads the
  guest's taste in two or three words ("You go for romantic, witty stories, often about growing up") and recommends
  from it, in the **taste section** under the stage and in the **taste dock** at the foot of the screen (a sheet on a
  phone). "Save your taste · It's free" with the amber "Create account" leads into sign-up with the loved titles kept.
  Under that: How GoodWatch works and Where to start.
- **Members.** The same room and roll without the taste quiz, and the member's lists as tabs over the title card:
  Something new (the roll, from the member's own taste first), Your shows, Wishlist, For you, Popular now. A list tab
  fills the results with that list (two rows of the site's cards, its page as the last card where the titles leave a
  place); its headline is the list's name with "See all N in My shows" under it. Every list shows **sixteen titles**:
  the Wishlist and For you dealt at random from the whole list, Your shows and Popular now filled in parts (see
  [Member lists](#member-lists)). **The dice acts on the open tab:** on Something new it rolls a new roll; on the
  Wishlist, For you and Your shows it deals a new sixteen ("Shuffle"; Your shows keeps the show watched most recently
  first); on Popular now it shuffles the titles the page has; always with the roll's motion. Under the stage:
  first steps for a member with nothing on any list, then Where to start.
- **Both.** No search field on the page (the site header has search), no Discover pill, no match percentages, one
  server-rendered H1 ("Find something to watch", visually hidden), and every title, roll and list a real link in the
  server HTML. Hearts mean "loved".

## Owner decisions

| Decision | Source |
|---|---|
| Guest page = prototype `t1` as approved | Round 10 verdict, then "ship it and cleanup" |
| Trailer button: `t4`'s round play button with the breathing ring and "How it works", lower, at the center of the sofa's backrest, at every width | "use the trailer button from t4 but further below to the center of the couch back" |
| Phone: `t1`'s layouts (results as a two-row grid of eight with Back / More pills; dock sheet and in-page recommendations as a 4 × 2 grid; compact sheet head) | "mobile: t1" |
| Members: the dice randomizes the order of the selected tab's list | "we need to update the members page so that the dice is randomizing the order for the current tab selected above" |
| Members: the Wishlist and For you show 16 titles, a random sample of the whole list | Owner, 2026-12-04: "for users, the Wishlist and For you items need to display 16 titles. And by random order, so that any of the xxx can be shown." |
| Members: Continue watching becomes Your shows (in progress, then new episodes or a new season, then Wishlist shows not started, filled to 16); Hot becomes Popular now (Hot on socials' ranking, then filled to 16 with what is trending this week on the member's services, each part with its own line) | Owner, 2026-12-04: "do both as suggested" |
| Members: Your shows is a weighted random 16 of all its parts on every load and every Shuffle, the show watched most recently first | Owner, 2026-12-05: "good but Your shows order is always very similar" |
| No "Show all" link and no round blue arrows over posters; paging pills instead | Round 10 |
| The tapped posters are "loved", the suggested ones "Recommended for you"; never "picks" for recommendations | Round 6 |
| One hidden H1 "Find something to watch" | Round 9 |
| A loved title saves score 9 | Owner, 2026-10-29 (kept) |

## Where the code lives

| Area | Files |
|---|---|
| Route | `app/routes/_index.tsx` (`START_AFTER_PAINT`, meta, JSON-LD, links `START_SHEETS`) |
| Loader | `app/server/start-page/loader.server.ts`, `page-rolls.ts` (the page's first rolls), `member.server.ts`, `week-trending.server.ts` (+ `app/domain/week-trending.ts`), `browse.server.ts` |
| The roll's rules (pure, browser-safe) | `app/domain/start-roll/`: `roll.ts` (the contract), `roll-id.ts`, `deal.ts`, `blends.ts`, `labels.ts`, `tag-menu.ts` |
| Roll pool and reads | `app/server/start-page/roll-pool.server.ts`, `roll-blends.server.ts`, `tag-choices.server.ts` |
| Taste read | `app/domain/taste-read.ts` (+ `taste-read.fixture.json`), `app/domain/taste-facts.ts`, `app/server/start-page/taste-facts.server.ts` |
| Recommendations | `app/server/start-page/recommendations.ts` (rules), `recommendations.server.ts` (reads) |
| Endpoints | `app/routes/api.start.rolls.ts`, `api.start.roll.ts`, `api.start.tag-choices.ts`, `api.start.taste-facts.ts`, `api.start.recommendations.ts`, `api.start.member-list.ts` (a member's next deal); shared checks in `app/server/start-page/start-api.server.ts` |
| Page | `app/ui/start/guest/GuestStart.tsx`, `app/ui/start/member/MemberStart.tsx` (+ `tabs.ts`, `member-data.ts`, `list-deal.ts`, `FirstSteps.tsx`) |
| Roll UI | `app/ui/start/roll/`: `RollStage`, `RollHero`, `RollTags`, `TagReel`, `Dice`, `IntroButton`, `RollResults`, `RollPoster`, `PagePills`, `RollTrail`, `StickyRoll`, `TagMenu` (loaded on first press), `useRoll`, `useRollPage`, `roll-model.ts`, `roll-return.ts`, `roll.css`, `tag-menu.css` |
| Taste UI | `app/ui/start/taste/`: `TasteSection`, `TasteDock`, `TrayTaste`, `LovedFan`, `TinyFan`, `TraitBar`, `SmallRecommendations`, `SaveTaste`, `loved-titles.ts`, `taste-facts.ts`, `segments.ts`, `ranked.ts`, `recommendations.ts`, `dock-sight.ts`, `taste.css` |
| Room, lighting, How it works, Where to start | `app/ui/start/room/`, `lighting/`, `how/`, `browse/`, `stage/placement.ts` (kept from the previous page) |
| Style sheets | `app/ui/start/start-page.css` imports `start.css`, `roll/roll.css`, `taste/taste.css`, `how/how-it-works.css`: one render-blocking file, listed in `START_SHEETS` and the 103 Early Hints |

`app/ui/living-room/` stays: the intro film (`IntroTheater` plays it) and its "Your turn" end card live there, and
the old TV home may come back as an easter egg.

## The roll

- **Tags.** Moods, genres, themes, styles, tropes, eras and places (`roll.ts` `TAG_KINDS`). A roll always has two or
  three tags: the tag menu never offers a choice that leaves one or makes four (`tag-menu.ts`).
- **Labels.** Browse's own blend name, with small fixes where it doesn't read as one phrase (`labels.ts`).
- **The deal.** A seeded sample of the pool (`deal.ts`): the same seed over the same pool deals the same rolls in every
  process. Rolls take turns by kind (a hand-named blend about every third roll), no tag word twice while another roll
  is left, no title leading two rolls.
- **The dice.** The page rolls through the deal in order, reading each coming roll's titles and first posters ahead,
  and asks for a new deal (leaving out what was seen) when fewer than four are waiting. "Keep while rolling" in a
  tag's menu rolls only rolls that share that tag.
- **Coming back.** The roll on show (and a member's open tab) belongs to its history entry (`history.state`), so
  opening a title and going back shows the same roll.

## The roll pool

`roll-pool.server.ts` holds every roll the dice can land on, with its first 18 titles, in memory:

- **What is in it.** Browse's curated blends, the hand-named ones (`blends.ts` `WRITTEN_BLENDS`), and blends nobody
  named, found by trying every combination of the tag families' patterns and keeping those whose Browse page has
  enough well-known titles (12; 10 for a hand-named one). Counting runs on the single tags' row lists and bit sets
  (`roll-blends.server.ts`), never through Browse's blend cache.
- **Bounded.** One pool per title snapshot version and UTC day. Rolls a visitor makes in the tag menu and later pages
  of a roll's list are read on demand into bounded caches (300 entries each); a member's own rolls likewise (300).
- **No work on the request path** beyond sampling: the pool is built in the background when a page process starts
  (`entry.server.tsx`) and when a request finds it out of date; the pool before keeps dealing while a new one builds.
- **Warm-up fallback.** Only a process's very first build has nothing to deal from. A request waits at most 600 ms and
  deals from what is ready (the named blends come within seconds), or gets no rolls. The page is never empty: popular
  titles stand in the results as "Popular right now" with the dice waiting, the browser asks for a deal every 2.5 s,
  and the HTML is marked incomplete so no cache keeps it.
- **Server roles.** A search role never builds it (it serves no page).

## Page cache and the first roll

A guest's start page HTML is stored and shared per country (`docs/page-cache.md`: fresh for 30 minutes). A roll drawn
per request would be whichever the storing request drew, so the guest's deal is **seeded by the clock's 30-minute
period alone** (`page-rolls.ts`): every process renders the same first roll for the same period, and the stored page is
simply that period's page. The server HTML has the first roll whole (tags, titles, links); the other seven rolls carry
their tags only.

After hydration the browser moves a guest on only when this browser already arrived on that roll (the arrivals it
remembers, 40 at most, in `localStorage`), and only while the visitor is at the top of the page (under 40 px scrolled):
it reads the first roll of the deal it hasn't arrived on, with its posters, and shows it in place. The stage's boxes
are the same for every roll, so nothing moves. A first visit keeps the server's roll. A member's page is never
stored: their deal has a seed of its own and their own rolls (from their taste) in front.

`START_AFTER_PAINT` stays on the route, and the 103 Early Hints still name the start sheets; the room pictures preload
from the HTML head as before.

## Member lists

A member's lists are read per request (`server/start-page/member.server.ts`); the page is never stored.

- **Every tab** shows up to 16 titles (`MEMBER_DEAL_SIZE`: two full rows of the widest grid, eight across).
- **Your shows** (was Continue watching; the label says whose and what, beside the Wishlist tab that holds movies)
  is drawn from My shows' groups in four parts, each show once (`showPicks`, `showPool` in `member-data.ts`):
  1. **In progress**: Continue's Watching shows (active in the last 90 days). Line: the Next episode ("S2 E1 · Name"),
     amber. The one the member watched most recently (latest `activeAt`: the last watch, or the move to Watching) is
     the **latest** show.
  2. **Something new**: a Seen show with new episodes (My shows' `seenNew`, in Continue today), and a Pick up show
     whose Next episode aired after the day of the member's last watch of it (`newSinceLastWatch`). Line from the Next
     episode: "New season · S3 E1" when it opens a season after the first, else "New · S3 E5"; without an episode
     list, "N new episodes".
  3. **Pick up, nothing new**: the rest of Pick up (Watching, no watch in 90 days), with the Next episode line.
  4. **On the Wishlist, not started**: My shows' Start group (Want to See shows not started). Line: "On your
     Wishlist", in the quieter two-line style.

  **The deal.** Like the other list tabs, Your shows is a random 16 of its whole pool on every page load, so any of
  the member's shows can come up (`showDealOrder`, `yourShows`):
  - The **latest** show is always first, so "what was I just watching" is one glance away. Without a show in
    progress, none is kept first.
  - The other 15 are a weighted draw without replacement from all four parts (Efraimidis and Spirakis' keys:
    `random ^ (1 / weight)`, highest first), `SHOW_PART_WEIGHTS` **in progress 3, something new 2, Pick up 1,
    Wishlist 1**: a show with something to watch now is three (or two) times as likely to be drawn first as a quiet
    or Wishlist one, and every show of the pool can come up. With a pool of 16 or fewer, every show is there.
  - The 15 are then shown in a plain random order: the weights choose which shows, not their places, so the shows in
    progress don't always lead.
  - Each card keeps its part's line.

  The reads are the ones Continue used: `getTonightParts` (member data and the catalog by key), with the Next episode
  of up to 16 shows (`episodeLists`; My shows itself reads 30), each from the show's episode list (kept 10 minutes in
  Valkey), plus one log read for the shows with a gap. That is what lets a Pick up show carry its line and be told
  apart as new; no new query. One card read for the 16 (plus 4 spare). The page still waits for Your shows, as it
  waited for Continue. "See all N in My shows" counts all four parts. The tab's link stays My shows. The empty state
  ("No shows yet") shows only when all four parts are empty.

  **The dice on Your shows** deals a new 16 the same way from the whole pool (`dealYourShows`, `list=shows` on the
  read below): the latest show stays first and the shows on screen go to the back of the draw, so with more than 16
  shows the next 15 are other shows while there are any. With 16 or fewer, the page reorders what it has in place,
  the latest show kept first.
- **Popular now** (was Hot) is two parts, each title once, up to 16 (`popularTitles`):
  1. **Hot on socials' ranking**: its titles with a poster (the daily snapshot keeps its top 20), up to 16, each with
     its place and why it is talked about, as before. The ranking is shown as it is, seen titles too, as the Hot on
     socials page shows it.
  2. **Trending this week** fills the places left: TMDB's daily trending as the buzz flow keeps it
     (`doc.buzz_trending`, up to 100 movies and 100 shows a day), summed over the last 7 days (a title earns 101 −
     its rank each day it trended; `domain/week-trending.ts`), one read of about 1,300 rows kept an hour in Valkey for
     everyone (`getWeekTrending`). Only titles on the member's services in their country (the availability index in
     memory; every title for a member without saved services, and while the country's index loads), not in the
     ranking, and not seen (scored or tracked) or hidden (Not interested, Dropped), as Not seen yet leaves them out on
     Discover and For you. Line, in the quieter two-line style: "Trending this week on Netflix" (the first of the
     member's services on the title's card), or "Trending this week" when none can be named.

  It comes later in the response, as Hot did, and either part alone still makes the list (a failed or empty ranking
  leaves the trending titles, and the other way round). The tab is there while the member sees Hot on socials
  (`TALKED_ABOUT_NOW_ROW`), as Hot was. Its headline link and end tile say "The ranking on Hot on socials" and go to
  `/hot`: the trending part has no page of its own. The dice reorders the 16 on screen, as it did Hot's 12. With
  today's snapshot (20 titles, 16 with a poster and a card) the ranking alone fills the 16; the trending part shows
  on a day the ranking has fewer.
- **The Wishlist and For you** show 16 titles (`MEMBER_DEAL_SIZE`: two full rows of the widest grid, eight across),
  dealt at random from the list's whole **pool** (`dealOrder` in `member-data.ts`: a Fisher-Yates shuffle, every
  order equally likely). The server deals per request and sends the deal in the loader's data, so the browser
  hydrates the same titles.
  - The Wishlist's pool is every movie of the Wishlist that My movies counts (Watch next's plan: movies with catalog
    facts), so its "See all N in My movies" counts the same pool the titles come from.
  - For you's pool is the first 80 movies and the first 80 shows of For you's ranking under its own defaults (on the
    member's services, not seen; `FOR_YOU_POOL_PER_KIND`), taking turns: 160 titles. The ranking covers the whole
    catalog, so "any title" means any of its strong matches. 80 is Discover's first two pages per kind (40 each): read
    side by side they share one filter run, so the pool costs one more page of cards per kind than the 12 titles did;
    it is ten deals of 16 before one repeats, and further down the ranking the matches thin out. Without a single
    rating the pool is empty, as before.
- **Shuffle** on Your shows, the Wishlist or For you deals a new 16 from the whole pool through
  `GET /api/start/member-list?list=shows|wishlist|forYou&shown=<keys on screen>` (`routes/api.start.member-list.ts`): signed-in members only (401 otherwise),
  the start reads' checks (GET/HEAD only, no cross-site requests, a limit per client of 60 a minute and 600 an hour),
  `private, no-store`, the page's display language, no writes (no list exposure, no history). The titles on screen go
  to the back of the deal, so the new 16 never repeat the 16 on screen while the list has more than 16 (with 17 to
  31, every title not on screen comes up and the rest is filled from the screen). A list the page has whole (16 or
  fewer) is reordered in place without asking. If the deal can't be read, the dice reorders what is on screen.
- **Pools kept.** The loader reads the three pools fresh (the lists as they are now) and keeps them in process memory
  per member for 10 minutes (`POOL_KEEP_MS`, at most 3000 pools; Your shows' pool holds all four parts with their
  lines); a shuffle deals from the kept pool and only reads the 16 cards (plus 4 spare for a title the
  catalog lacks). After 10 minutes, or on another process, the shuffle reads the
  pool again.
- **On a phone** the grid is three across, so the two rows show 6 of the 16 (the rest behind More); on the
  widest grid the 16 fill both rows and the list's page stays as the headline's link. The places a list waits in
  while it is on its way are two full rows, so nothing moves when it arrives.

## Loved titles

A guest's loved titles go through the guest's stored progress (`updateGuestInteraction`, `onboarding_ratings`), the
same path the previous "Tap three you loved" used, so signing up carries them into the account (`AccountTransfer`).
Rules (`loved-titles.ts`, tested):

- Loving saves score 9. Taking it back puts the title's progress back as it was before the tap.
- The fan holds the last five loved titles; one more lets the oldest leave the fan, its saved score stays.
- A title the store refuses (the guest's 20 ratings; the store shows its own prompt) is not loved: nothing changes.
- The fan is kept for the browser session with each title's earlier progress, so a reload keeps it and an undo still
  restores the right thing.

"Save your taste · It's free" with "Create account" links to `/sign-up`; from three loved titles it is the dock's main
action.

## Taste read and recommendations

- **Taste read** (`domain/taste-read.ts`, pure, tested on real titles' facts): two or three diverse traits that cover
  the loved titles, said at their reach ("You go for …", "mostly", "often"). It grows with every loved title instead
  of reshuffling. The facts come from `/api/start/taste-facts`: a lookup in the title snapshot in memory, up to 200
  titles a request, cached like other catalog data (never cached while the snapshot loads: the page asks again).
- **Recommendations** (`/api/start/recommendations`, one call per loved title): the guest recommender today's guest
  picks use (`server/guest-recommendations.server.ts`, the loved title as one item scored 10), under a 1.5 s budget.
  When it fails or is slow the answer comes quietly from the title snapshot (the loved title's fingerprint as a taste,
  the closest well-known, fairly scored titles of its kind), and the recommender rests for a minute. Never the loved
  title or its franchise, one title per franchise, no match numbers on the wire. One answer per loved title is kept for
  everyone (30 minutes; two for a stand-in). The page merges the answers (`ranked.ts`) and shows up to 16. The typed
  search is never used: it costs money and writes history.

## Endpoints

All `GET` (and `HEAD`) only, read only, input validated (`start-api.server.ts`), refused for another site's page
(`Sec-Fetch-Site: cross-site`), rate limited per client address in Valkey for all processes:

| Route | Answers | Limit | Cache |
|---|---|---|---|
| `/api/start/rolls` | A deal (seed, count up to 40, ids to leave out), or the pool's tag index | 30 / min | Deal: `no-store`; index: shared 10 min |
| `/api/start/roll` | One roll's titles, by page | 120 / min | Shared 10 min (`no-store` for an unknown id) |
| `/api/start/tag-choices` | What one tag can become, or a search across kinds and every trope with a page | 240 / min | Shared 10 min; a search still loading the trope index: `no-store` |
| `/api/start/taste-facts` | The taste read's facts | 120 / min | Catalog data cache; `no-store` while the snapshot loads |
| `/api/start/recommendations` | One loved title's recommendations | 60 / min and 600 / h | Recommender: shared 10 min; stand-in: 1 min |

Past a limit: 429 with how long to wait, never stored.

## The room, the button on the sofa, lighting

- **The room** is the previous page's painted nook (`room/`, both pictures in the HTML, the phone version on upright
  phones, `fetchpriority="high"`, `elementtiming="hero"`), with the shelf covers in Blu-ray cases. On a member's page
  the shelf shows their own lists.
- **Placement** is CSS from the first paint (`roll.css`): stacked below 1024 px (eyebrow, tags on one line, dice,
  a strip of room that shows the sofa, then the results; the strip is what the screen can spare so the first row of
  posters stays whole over the dock), a title card from 1024 px (the painting as tall as it takes for the sofa to stand
  between the dice and the results).
- **"How it works"** (`IntroButton.tsx`) is placed in the painting's own coordinates (`room/scene.ts` `sofaBack`), so it
  stays on the middle of the backrest at every width. Stacked, it is clamped between the dice's foot and the results'
  prompt, and a short phone's strip always holds it (words beside the disc there). It is quiet beside the dice: a dark
  disc, a thin amber ring at 42 %, and a faint glow that breathes between 15 % and 60 % opacity. It loads the intro
  film on press; without scripts it is a link to `/how-it-works`.
- **Lighting**: the roll's tags pick the room's color grade (`lighting/grades.ts`); a list tab leaves the room plain.

## Accessibility and motion

- Keyboard order: header, the shelf's covers, the tags (each "Comedy, Genre. Change it"), "Add a third tag", the
  dice, "How it works", the paging pills, then each poster (love toggle with `aria-pressed`, then its title link).
- The tag menu is a dialog (a sheet on a phone) with a search field; Escape closes it and focus returns to the tag.
  Closing the intro film returns focus to the button.
- Touch targets are at least 44 px (the intro button's hit area reaches past its disc).
- Only `transform` and `opacity` animate. Under `prefers-reduced-motion` the reel, the breathing ring and the
  lifts stop.

## Today's member page: what happened to each piece

| Piece of the previous member start | Now |
|---|---|
| Continue watching, Wishlist, For you, Hot on socials ("Go deeper" doors) | **Moved** to the tabs over the title card, same order rule (lists with titles first) |
| Empty, sparse and unread states with their links ("Bring your ratings", "Rate a few titles", "Find a show"), ratings toward 10 | **Kept**, as the note in the results (`ListNote`, `tabs.ts`) |
| Each list's link to its page and the "See all N" tile | **Kept**: under the tab's headline, and as the last card where the two rows leave it a place |
| Next episode under a show, Hot's place and why | **Kept**, in Your shows and Popular now |
| For you and Hot loading later (Remix `defer`) | **Kept**: For you and Popular now have their tabs from the start with reserved cards, nothing moves when they arrive |
| First steps for a member with nothing on any list | **Kept**, under the stage |
| The room's shelf from the member's lists | **Kept** (a list on show leaves the shelf to the others) |
| Where to start | **Kept** |
| "Choose what to watch next" button, My movies and My shows links on the ledge | **Removed**; the tabs and their page links replace them |
| "This or that" from the member's own lists (and tonight's pick that led it) | **Removed**; the dice on a list tab shuffles it instead, and the loader no longer reads tonight's pick |
| The search bar and the mood picker | **Removed**; the site header's search and Discover stay |
| A door's kind filter (For you's Movies / Shows, the other doors' chips) | **Removed**; the list pages have their filters |
| "Couldn't load your lists" box | **Moved** to each list's own unread note |
| How it works under a member's start | **Removed** (the approved member page has none) |

## Removed

The start page's search bar and its search code (`ui/start/search/`), the mood picker and its pictures endpoint
(`ui/start/moods/`, `api.start-picker-pictures`, `server/start-page/picker-pictures.server.ts`), the ledge, the
spotlight with tap-three and For you panel, "this or that", the doors, the guest's opening boot (`ui/start/opening/`),
`stage/StartStage.tsx` with its query state, their CSS, tests, test supports and lint baseline entries. Pieces other
pages use stayed (Discover's search, My movies' picker, the intro film, How it works).

## Tests

- Pure rules: `domain/start-roll/*.test.ts` (deal, blends, labels, the two-or-three-tag rule, tag menu, roll ids),
  `domain/taste-read.test.ts`, `domain/taste-facts.test.ts`, `ui/start/roll/roll-model.test.ts` (order, arrivals,
  shuffles, paging), `ui/start/taste/*.test.ts` (loved titles, ranking, recommendations, segments, dock), and
  `ui/start/member/tabs.test.ts` (tab order, states, lines, the list shuffle, which lists deal anew, Your shows'
  fixed places), `ui/start/member/member-deal.test.ts` (a deal's size, no duplicates, even odds, the titles on screen
  last), `ui/start/member/member-parts.test.ts` (Your shows' parts and lines, news since the last watch, Popular
  now's fill), `domain/week-trending.test.ts` (the week's points and order).
- Server: `server/start-page/page-rolls.test.ts` (the loader's deal: period seed, member seed, failure),
  `start-api.test.ts` (origin, methods, limits, input, the member list's query), `recommendations.test.ts`,
  `member.test.ts` (the reads, Your shows and Popular now as the loader builds them, the page's deals, the dice's
  deals and the kept pools).
- Render: `ui/start/start-render.test.ts` (one H1, no search, no Discover, no match numbers, the guest's roll and
  results, the stand-in while the pool warms, a member's tabs, first steps), `taste/taste-render.test.ts`,
  `start-sheets.test.ts` (one sheet bundle, nothing of the TV in the first load, the tag menu and film on demand).

## Performance

Measured on local production builds of `origin/main` and this branch behind TLS and HTTP/2 with 103 hints, the same
read-only data, Lighthouse 13.5 mobile in a CPU-capped scope (memory notes `start-page-mobile-speed`, `home-lcp-236`).
See [Shipped state](#shipped-state) for the numbers.

## Shipped state

Guest page, local production builds of `origin/main` (993859fee) and this branch, same read-only data, alternating
runs (mobile 9 each, desktop 5 each), medians:

| | main | this page |
|---|---|---|
| HTML (brotli on the wire / raw) | 29.9 KB / 235 KB | 33.2 KB / 320 KB (the first roll's 18 posters as real links) |
| Render-blocking style sheets (brotli) | 2: start 11.1 KB + site 45.7 KB | 2: start 14.5 KB + site 45.2 KB |
| Route JavaScript (brotli, entry + root + route) | 242.0 KB, 26 scripts | 231.1 KB, 17 scripts |
| Mobile score / FCP / LCP / TBT / CLS | 67 / 1.17 s / 2.73 s / 2.70 s / 0.003 | 67 / 1.23 s / 2.72 s / 2.44 s / 0 |
| Desktop score / FCP / LCP / CLS | 74 / 0.36 s / 0.67 s / 0 | 76 / 0.41 s / 0.65 s / 0 |
| Images before scrolling (mobile) | 22, 516 KB | 39, 738 KB |

The LCP element is the room's painting on both. The first posters ask with the page at low priority (`quiet` in
`utils/tmdb-image.ts`): at high priority they stood on Lighthouse's LCP path (2.87 s). Every line stays inside the
home budget in `goodwatch-benchmark/urls/budget.json`. Local TBT is far above the generator's on both pages (this
machine, CPU-capped).

## Follow-ups

- The guest HTML is larger (all 18 of the first roll's posters are in it): watch `html_bytes` against the home budget
  after deploy, and run the generator budget (`./bench.sh budget`) to calibrate home's timing caps.
- The room's shelf covers come before the tags in the keyboard order (they are first in the DOM).
- OG image for `/` still shows the old room.

## Issue #798

What shipped: the start page is now one roll in the painted room. A guest gets two or three tags as the headline
(each opens a menu with search), the amber dice, "How it works" on the sofa's back, and the roll's titles as love
toggles; loving titles reads their taste and recommends from it in the section under the stage and in the dock (a
sheet on a phone), and "Save your taste" leads into sign-up with the loved titles kept. A member gets the same roll
plus their lists as tabs (Continue watching, Wishlist, For you, Hot); the dice rolls on Something new and shuffles the
open list elsewhere. The search stage, mood picker, ledge, spotlight, "this or that" and the opening are gone. The
approved prototype (rounds 1 to 10, variant `t1` with `t4`'s trailer button) stays on branch `prototype/start-page`.
