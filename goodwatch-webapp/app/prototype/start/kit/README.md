# Start page prototype kit (round 1)

Throwaway. Read `~/.cache/gw-start-proto-harness/BRIEF.md` first; this is the contract on top of it.

Your variant is one folder: `app/prototype/start/variants/<key>/index.tsx` (+ its own css). You never edit a shared
file: the registry finds the folder. Copy `variants/z/` (the kit's check) for the plumbing; it uses every piece below.

```tsx
// variants/a/index.tsx
import { type StartVariant, type StartVariantProps, type MemberVariantProps, useSparks } from "~/prototype/start/kit"
import "./a.css"

function Guest({ sparks, seed, titles, browse }: StartVariantProps) { … }
function Member({ sparks, seed, titles, browse, start, later }: MemberVariantProps) { … }

const variant: StartVariant = { key: "a", name: "Short name", notes: "The idea. Keeps the room / leaves it.", Guest, Member }
export default variant
```

- `/?variant=a` shows it (guest); with the cookie `gw_preview=1`, or the switcher's Member button, the member page.
- `/?variant=live` is today's page. No `variant`: the first registered variant (a, once it exists).
- `&seed=abc` deals the same sparks again: use it for screenshots, and to compare variants on the same deal (the
  switcher keeps the seed while switching).
- The route renders your component inside the site's real header and footer, then the switcher. You render the
  whole page body, including exactly one `<h1>` (`<PageTitle>`).

## What a spark is

One enticing thing to watch by: a mood, theme, style, trope, genre, era, place, or a mix of two or three. Every spark
is a real Browse place or blend, so `href` is a real page listing the same titles.

```ts
type Spark = {
  id: string            // "movies.mood-cozy.genre-comedy": stable, URL-safe
  kind: "mix" | "trope" | "mood" | "theme" | "style" | "genre" | "era" | "place"
  media: "movie" | "show" | "all"
  label: string         // "Cozy comedies", "Enemies to lovers, but funny", "Chekhov's Gun"
  line: string | null   // "Low stakes, warm hearts, a few good laughs." (null only on a member's own sparks)
  parts: { kind; key; name; hue: string | null; description: string | null }[]   // "Cozy" #fb923c, "Comedy" null
  hue: string | null    // the first part's color that has one (moods, themes, styles, tropes); genres/eras/places have none
  href: string          // "/movies/moods/cozy/comedy"
  titles: SparkTitle[]  // 18 (sometimes 10 to 17): its most typical well-known titles, one per franchise
  personal?: true; because?: string   // member only: "Because you love warm, hopeful stories"
}
type SparkTitle = { media_type; tmdb_id; title; release_year; poster_path; backdrop_path: string | null; score: number | null; href }
```

The pool holds about 225 sparks: ~85 mixes (Browse's own curated blends with their pitches, plus hand-written ones in
`kit/mixes.ts`, half of them built on a trope), ~45 tropes, 32 moods, ~30 genres, 14 places, 9 eras, ~10 themes and
styles. A deal goes mix, trope, mood, mix, genre, trope, theme… so kinds are mixed; no ingredient appears twice in a
deal while there is a choice; **no title appears twice among the first 6 titles of the sparks in one deal**.

## Props

`StartVariantProps` (guest):

| prop | what |
| --- | --- |
| `sparks` | The server's deal: 16 sparks (take `sparks.slice(0, n)` if you want fewer). A member gets up to 3 `personal` sparks in front (so up to 19). Empty only while the server is seconds old. |
| `seed` | The deal's seed. Pass both to `useSparks`. |
| `titles` | `StartTitle[]`, 16 popular titles (today's shelf): `media_type, tmdb_id, title, release_year, poster_path, goodwatch_overall_score_normalized_percent`. |
| `browse` | `StartBrowseData` (`~/ui/start/browse/browse-data`): `top.movie/.show` (Top 10 `StartTitle`s), `arrivals` (New on streaming), `moods` (path + 3 posters), `genres.movie/.show`, `services` (name, href, logo, posters). Rendered today by `~/ui/start/browse/StartBrowse` (`<StartBrowse data={browse} />`), `TopTen`, `Rails`, `GenreCloud`. |

`MemberVariantProps` adds exactly what `_index.tsx` hands `MemberStart` today:

| prop | what |
| --- | --- |
| `start` | `MemberStartData` (`~/ui/start/member/member-data`): `ratings` (count), `services` (ids), `tonight` (`{ card, episode, source }` or null), `continue` (`{ titles: { card, episode }[], total }`), `wishlist` (`{ titles: TitleCard[], total }`), `forYou`, `hotOn`, `hot` (`{ titles: { card, rank, why }[], total }`). A list is `null` when it couldn't be read. Lists hold up to 12 titles. `card` is a `TitleCard` (`~/server/title-cards.server`, type only): pass it straight to `<MovieTvCard details={card} mediaType={card.media_type} />`. |
| `later` | `{ forYou?, hot? }` promises: the two slow lists arrive after the HTML. Call `useMemberData(start, later)` to get `start` with them filled in (`undefined` = on its way, `null` = unread). |

Existing member pieces to reuse or study: `~/ui/start/member/MemberStart` (today's whole member stage),
`Doors` / `DoorSection` / `doors.ts` (`doorsOf(data)` turns the data into the four doors with labels, links and
titles; `MEMBER_HREF` has the links), `MemberResults`, `FirstSteps`, `ThisOrThat`, `deck.ts`. How it works:
`~/ui/start/how/HowItWorksCorner` (`<HowItWorksCorner />`, self-contained). The painted room: `~/ui/start/stage/StartStage`
(props: `shelf`, `night` 0..1, `open`, and slots `search`, `moods`, `card`, `grade`, `opening`; it renders its own
H1 "Find something to watch") over `~/ui/start/room/StartRoom`; `room-steps.ts` has the light levels. The room's CSS is
already on the page (the route's `links`).

## Kit exports (`~/prototype/start/kit`)

| export | use |
| --- | --- |
| `useSparks(sparks, seed, { keepPersonal? })` | The deal on show: `{ sparks, seed, loading, failed, shuffle }`. `shuffle({ count?, kinds?, keep? })` fetches a new deal that excludes everything showing; the old sparks stay until it arrives. A member's `personal` sparks stay in front unless `keepPersonal: false`. |
| `distinctTitles(sparks, n)` | `Map<sparkId, SparkTitle[]>`: each spark's first `n` titles with nothing twice on the screen. Use it whenever you show more than 6 posters per spark (the server only guarantees the first 6). |
| `useSparkResults(sparkId \| null, first?)` | A spark's **full** results: `{ titles, spark, hasMore, loading, failed, loadMore }`. Pages of 36. Pass `spark.titles` as `first`: page 1 starts with exactly those titles, so the posters on screen stay put and the list grows under them. Changing the id aborts and resets. |
| `<EndlessSentinel onReach={results.loadMore} margin="600px" />` | Put it after the list while `hasMore`; it calls `onReach` when near the viewport (and keeps calling while it stays there). |
| `<SparkPoster title sizes? maxWidth? priority? actions? />` | The site's real poster card (`MovieTvCard`): link to the title page, score pill, title band, hover actions / touch quick view, a member's own score. It fills its box's width (2:3), so size it with your grid or a wrapper width. Keep it at 120 px or wider (below 7.5rem the card drops parts). `sizes` is `[media query \| null, "164px"][]` for the image file choice; `priority="high"` for posters on the first screen. |
| `<DiscoverLink>` | The one quiet link to `/discover`: "Search by anything in Discover" (children override the words). Use it once per page. |
| `useProtoState({ open: "…", shown: 36 })` | Shows your variant's state in the switcher's readout (the `i` button). Call it anywhere; values merge. |
| `useMemberData(start, later)` | See above. |
| `titleId(title)`, `newSeed()`, `SPARK_KINDS`, `SPARK_TITLES` (18), `SPARK_PAGE` (36), all types | Small helpers. |

Not for variants (the route owns them): `kit/registry.ts`, `kit/PrototypeSwitcher.tsx`, `kit/proto-state.tsx`'s
provider, `kit/sparks.server.ts`. Don't import `sparks.server.ts` from a variant.

## Endpoints (GET only, `Cache-Control: private, no-store`)

`/prototype/start-sparks?seed=&count=&exclude=id,id&kinds=mix,trope` → `{ sparks: Spark[], seed }`
(`count` 1 to 40, default 12; `personal=1` puts the member's own sparks first; `pool=1` lists the whole pool.)
`useSparks().shuffle()` calls it; call it yourself for anything else (a second row, "more like this kind").

`/prototype/start-spark?id=&page=` → `{ spark, titles, hasMore, page }`, 404 with `spark: null` for an unknown id:

```json
{ "spark": { "id": "movies.mood-cozy.genre-comedy", "kind": "mix", "media": "movie", "label": "Cozy comedies",
    "line": "Low stakes, warm hearts, a few good laughs.",
    "parts": [ { "kind": "mood", "key": "cozy", "name": "Cozy", "hue": "#fb923c", "description": "Warm and hopeful, with nothing grim." },
               { "kind": "genre", "key": "comedy", "name": "Comedy", "hue": null, "description": "Built to make you laugh, one way or another." } ],
    "hue": "#fb923c", "href": "/movies/moods/cozy/comedy", "titles": [ "…18…" ] },
  "titles": [ { "media_type": "movie", "tmdb_id": 346648, "title": "Paddington 2", "release_year": 2017,
      "poster_path": "/1OJ9vkD5xPt3skC6KguyXAgagRZ.jpg", "backdrop_path": "/iJgNOTSBNrC90U2xyYq9ln0b35o.jpg",
      "score": 87, "href": "/movie/346648-paddington-2" }, "…36 per page…" ],
  "hasMore": true, "page": 1 }
```

Any Browse blend's id answers, not only pool sparks: `movies.mood-sad.theme-war`, `shows.genre-comedy`,
`all.trope-chekhovs-gun` (`<movies|shows|all>.<family>-<slug>…`, families `mood genre theme style decade country
trope`, up to three parts). So a variant can let the visitor combine parts and still get real results, and
`/prototype/start-spark` tells you whether the blend exists (404 = too thin or unknown).

Results order: the spark's 18 `titles`, then the rest of its Browse list, best-known first. A big spark has thousands
of titles; a hand mix can have as few as 12 (`hasMore: false` on page 1).

## Shared components to reuse (import paths)

- Poster cards: `SparkPoster` (kit) for spark titles; `MovieTvCard` from `~/ui/MovieTvCard` for `StartTitle` and
  `TitleCard` (`<MovieTvCard details={t} mediaType={t.media_type} discover="none" phoneThumbnail />`; `RailCard` in
  `~/ui/start/browse/Rails` is that for a `StartTitle`). Always pass `discover="none"` to `Link`s and cards on this
  route.
- Posters as decoration inside a link (never alone for a whole category): `Poster`, `Fan` from `~/ui/start/browse/Rails`.
  Raw image URL: `tmdbImageUrl(path, "w342")` from `~/utils/tmdb-image`.
- Rails: `Rail`, `RailHead`, `useRailNav` from `~/ui/start/browse/Rail` (the site's horizontal rail with arrows).
- Buttons: `PrimaryButton` from `~/ui/button/PrimaryButton` (`variant="pill"` is the one amber fill per view;
  `variant="outline"` for a second action; `to` makes it a link). `Button` from `~/ui/button/Button` is the older
  chunky look: avoid it on this page.
- Headings: `PageTitle` (the H1, Gabarito bold) and `SectionHeading` from `~/ui/heading`.
- Eyebrows: `Kicker` (amber) and `Caption` (gray) from `~/ui/eyebrow`.
- Selection: `SELECTED_SOLID`, `SELECTED_QUIET`, `SELECTED_QUIET_CARD`, `NAV_PILL` from `~/ui/selection/selected`;
  `Segmented` from `~/ui/selection/Segmented`. Selected is never solid amber.
- Hues and words: every `SparkPart.hue` is the site's own color for that word. The full vocabulary with hues and
  descriptions: `WORDS`, `WORD_BY_ID` from `~/domain/taste-picker` (ids `m:funny`, `t:crime`, `s:slow`); moods alone:
  `MOODS` from `~/domain/moods`; trope groups and colors: `TROPE_GROUPS`, `TROPES` from `~/domain/tropes/catalog`.
  The "Any mood" picker to borrow from: `~/ui/start/moods/StartMoodPicker`, `StartMoodPanel`; today's mixes:
  `~/ui/start/moods/mixes`. Discover's chip designs: `~/ui/discover-bar/chips.ts`, `~/ui/discover-bar/mood/`.
- Focus ring: `FOCUS` from `~/ui/poster-card/look`. Layers: `~/ui/layers`.
- Read `goodwatch-webapp/DESIGN.md` (Components, Do's and Don'ts) before styling.

## CSS for a variant

`import "./a.css"` at the top of your `index.tsx` works on this route in dev (verified with `variants/z/z.css`): Vite
inlines it into the server's HTML, so it is there at first paint, before the scripts start, and hot-reloads. Tailwind
classes work too (new files are picked up). Rules:

- Prefix every class with your variant's key (`.pa-…`); the sheet is global and every variant's CSS is on the page
  at once (the registry imports all variants).
- The start page's own sheet (`ui/start/start.css`: `.start-*`, `.sb-*`) is loaded for every variant. Don't restyle
  its classes; add your own.
- Animate `transform` and `opacity` only; honor `prefers-reduced-motion`.

## Scripts start after paint

The route keeps `handle = START_AFTER_PAINT`: the server's HTML paints first, scripts start afterwards (up to a few
seconds on a slow phone). So the first screen must be complete and useful as HTML: real links (`spark.href`,
`title.href`, `/discover`), posters as `<img>`, the H1. State that only exists after hydration (an opened spark, a
shuffle) must start from a sensible server state. Don't read `window` or random values during render: use the `seed`.

## The switcher

Fuchsia pill, bottom center (above the phone dock; leave ~60 px of space at the very bottom of your page so it never
covers your last control). ‹ › and the arrow keys cycle `a…e, z, live`. Arrow keys are ignored while typing and when
your handler called `event.preventDefault()`: do that if your variant uses the arrow keys itself. Guest | Member
reloads through `/__preview?to=…` (sets or clears the `gw_preview` cookie) and comes back to the same variant and
seed. `i` opens the readout: your `notes`, the seed, and your `useProtoState` values.

Switching variants re-runs the loader; with the seed in the address the deal stays the same. Your component is keyed
by the variant, so it remounts on a switch.

## Timings (dev server, measured)

- Deal from a warm pool: 3 to 5 ms. `/?variant=z` guest: about 70 to 270 ms warm; member about 400 ms (1.3 s on the
  member's first load, while their taste groups are read).
- Cold process: the first request waits at most 1.5 s for the pool and deals from what is ready (possibly fewer than
  16 sparks, tropes missing); the pool finishes in the background in 10 to 30 s. If your page looks short on sparks
  right after a server restart, reload.
- `/prototype/start-spark`: 4 ms for page 1 of a pool spark, 150 to 200 ms for later pages (card reads).

## Known limits

- Spark titles and the endpoints are in English (the page's first deal is localized for a member like the rest of the
  loader's data; shuffles and result pages are not).
- Sparks are the same in every country; `country` isn't used. No streaming filter, no "on my services".
- A member's own sparks are their taste groups' words as a Browse blend (named as the Taste page names the group).
  Their titles are the blend's, not ranked for the member, and may include titles they've seen (the card shows their
  score). Members with fewer than two taste groups, and guests, get none. They only arrive from the loader
  (`personal=1` on the endpoint for a re-deal); the first load after ten idle minutes may come without them.
- The single-trope sparks are the ~45 catalog tropes with intriguing names; ending and death tropes and crude names
  are left out. Trope results come from TV Tropes membership, so a few titles carry the trope only loosely.
- One film per franchise only among a spark's 18 `titles` (by title stem, so "Despicable Me" and "Minions" both
  show); the full results list everything.
- `score` is the GoodWatch score in whole points; there is no vote count, runtime, or services on a `SparkTitle`.
- The seeded deal is stable while the pool is the same (a snapshot version and a UTC day); a seed from yesterday may
  deal differently.
- The typed search (`/api/search…`, `combinedSearch`) stays off limits (BRIEF). Free reads: these two endpoints,
  `/api/discover/results`, Browse pages.
- The existing console warning about `fetchPriority` comes from the site's poster component, not from your code.

---

# Round 3 (added 2026-12-03; nothing above changed, variants a to j get what they got)

Three additions: a deal of sparks with **two or three tags, always**; **tag choices** (what a tag can become); the
**quiz** ("Tap three you loved", then picks). See them work together, away from the variants, on
`/prototype/start-kit-check?seed=abc` (`routes/prototype.start-kit-check.tsx`: plain boxes, every piece below in ~150
lines; browser check: `node ~/.cache/gw-start-proto-harness/shot-kit3.mjs`).

Minimal use of all three:

```tsx
// variants/<key>/index.tsx
import { QuizCard, sparkOfChoice, useQuiz, useSparkResults, useSparks, useTagChoices,
	type Spark, type StartVariant, type StartVariantProps } from "~/prototype/start/kit"

function Guest({ sparks, seed }: StartVariantProps) {
	const deal = useSparks(sparks, seed, { parts: "2-3" })           // shuffles stay two-or-three-part
	const [spark, setSpark] = useState<Spark>(deal.sparks[0])          // the spark on show
	const [slot, setSlot] = useState<number | "add" | null>(null)      // the tag whose choices are open
	const choices = useTagChoices(spark.id, slot)                      // asked only while a tag is open
	const results = useSparkResults(spark.id, spark.titles, { lines: true })
	const quiz = useQuiz()
	return (
		<>
			{spark.parts.map((part, i) => <button key={part.key} onClick={() => setSlot(i)}>{part.name}</button>)}
			{spark.parts.length < 3 ? <button onClick={() => setSlot("add")}>Add a tag</button> : null}
			{choices.choices.map((choice) => (
				<button key={choice.sparkId} onClick={() => { setSpark(sparkOfChoice(choice)); setSlot(null) }}>
					{choice.part.name}
				</button>
			))}
			{/* results.titles … */}
			<QuizCard quiz={quiz} titles={results.titles.slice(0, 18)} hue={spark.hue ?? undefined} />
		</>
	)
}
const variant: StartVariant = { key: "k", name: "…", notes: "…", Guest, Member, deal: { parts: "2-3" } }
```

## 1. The two-or-three-part deal

Ask for it on your variant's export: **`deal: { parts: "2-3" }`**. The page's loader then deals `props.sparks` from
the two-or-three-part pool (16, a member's own in front). `/?variant=<any>&parts=2-3` does the same for any variant
(handy for comparing). Pass `{ parts: "2-3" }` to `useSparks` too, or its `shuffle()` deals the round 1 mix again.

`GET /prototype/start-sparks?parts=2-3&seed=&count=&exclude=id,id` → `{ sparks, seed }` (`&pool=1&parts=2-3` lists
the pool). Every spark of such a deal has:

- `parts.length` 2 or 3, `kind: "mix"`;
- `line`: never null. Hand-written for the 85 mixes of the round 1 pool; composed for the rest from what the site
  says about the parts (`kit/lines.ts`: the most telling part's own sentence, then one short tail for another part);
- `hue`: never null (the first colored part's; a spark with no colored part, like "Action movies from the 1990s",
  gets the site's amber `#fbbf24`). **A part's own `hue` can still be null** (genres, eras, places): give those tags
  a neutral look;
- 12 to 18 `titles` (18 for nearly all); no title twice among the first 6 of the sparks in one deal; no tag word
  twice in a deal while there is a choice; the same seed deals the same sparks.

The pool holds about 730 sparks (600 of two parts, 130 of three; 530 movies, 200 shows): the 85 written mixes, and
free blends found the way variant g's reels found them (a Browse blend with enough well-known titles: 24 with 10 most
people have heard of for a pair, 20 with 8 for a triple). A deal takes turns: a written mix about every third spark,
between them a mood with a genre, a trope with something, a place, an era, a theme or style, a three-part mix.

```json
{ "id": "movies.mood-sad.country-japan", "kind": "mix", "media": "movie", "label": "Sad Japanese movies",
  "line": "For when you need a good cry. Japanese style.",
  "parts": [ { "kind": "mood", "key": "sad", "name": "Sad", "hue": "#94a3b8", "description": "…" },
             { "kind": "place", "key": "japan", "name": "Japan", "hue": null, "description": "…" } ],
  "hue": "#94a3b8", "href": "/movies/moods/sad?with=country%3Ajapan", "titles": [ "…18…" ] }
```

More labels and lines as dealt: "Otherworldly Australian action movies / Chases, fights, and things blowing up.
Somewhere far from this world." · "80s movies with a last-second rescue / The cavalry arrives at the last second.
Neon included." · "Tense dramas about money / Rich, poor, and the gap between. Good luck breathing." · "Mystery shows
about growing up / One question, a whole season to answer it. And someone comes of age along the way."

A member's own sparks (`personal`, `because`) stay in front when they have two or three parts (one-part ones are
left out), and get a composed `line` here (round 1 leaves it null).

**Any spark by id, dressed the same way:** `/prototype/start-spark?id=…&lines=1`, or
`useSparkResults(id, first, { lines: true })`: the spark comes back with a line and a hue even when it is a free
blend nobody wrote a pitch for (without `lines` a free blend's `line` is null, as in round 1). Use it for every spark
a tag choice leads to.

## 2. Tag choices

`GET /prototype/start-tag-choices?id=<spark id>&slot=<index in spark.parts | add>[&limit=24][&kind=mood]`

What that tag can become so that, with the tags that stay, it is a real spark (a pool spark where there is one, else
a Browse blend with at least 20 well-known titles, 6 of them widely known). `slot=add` is a third tag for a spark of
two. **The answer never leads to one tag or to four**: `add` on a spark of three and any slot of a one-part spark
give `choices: []`. 404 with `spark: null` for an id that names no blend.

```json
{ "spark": { "id": "movies.mood-trippy.trope-unreliable-narrator", "parts": [ "…the two tags, without description…" ] },
  "slot": 0,
  "choices": [
    { "sparkId": "movies.mood-funny.trope-unreliable-narrator", "media": "movie",
      "part": { "kind": "mood", "key": "funny", "name": "Funny", "hue": "#facc15" },
      "label": "Funny movies with an unreliable narrator",
      "line": "The one telling the story can't be trusted. Played for laughs.",
      "hue": "#facc15", "href": "/movies/moods/funny?with=trope%3Aunreliable-narrator",
      "parts": [ { "kind": "mood", "key": "funny", "name": "Funny", "hue": "#facc15" },
                 { "kind": "trope", "key": "unreliable-narrator", "name": "Unreliable Narrator", "hue": "#38bdf8" } ],
      "written": false },
    "…Cozy, Romantic, Thrilling, Scary, Mysterious, Sad, … then Drama, Thriller, The mind, Showbiz, Stylized, Nonlinear, 1970s, 1980s, United Kingdom, France" ],
  "remove": null }
```

- Order: the tag's own kind first (up to two thirds of `limit`: moods in the site's order, decades by year, the rest
  hand-written sparks first, then the fullest shelves), then the other kinds in turn, grouped: mood, trope, genre,
  theme, style, era, place. `choice.part.kind` tells the group; group them or show one list. `&kind=trope&limit=60`
  gives one kind alone (a full "pick a trope" list).
- `written: true`: the resulting spark is a hand-written mix (its label is a phrase like "Sci-fi that bends your
  brain", not a composed name).
- `remove` (only for a spark of three, asked about one tag): the spark the other two make, in a choice's shape
  without `part`. Offer it as "remove this tag" if you like; null when those two alone aren't a spark.
- `media` can differ from the spark's: when the visitor's kind has no such blend, the other one answers ("Dark French
  crime movies" from a shows spark). The label says which.
- Two tropes, two genres or two decades are never combined (the names read badly); two moods are ("Cozy and romantic
  movies"). Pairs that say one thing twice ("Funny comedies") are left out.

Client: `useTagChoices(sparkId, slot, { limit?, kind? })` → `{ choices, remove, loading, failed }`. `slot: null`
asks nothing (no tag open). Answers are kept for the page's life, so reopening a tag is instant.
`sparkOfChoice(choice)` (also takes `remove`) makes a `Spark` with empty `titles` from a choice: set it as the spark
on show at once (label, line, tags, hue, href are final), and `useSparkResults(spark.id, spark.titles, { lines: true })`
brings the titles (page 1 of a free blend takes 150 to 400 ms the first time). A spark from a choice has no
`description` on its parts; show `results.spark ?? spark` and it fills in when the first page arrives.

## 3. The quiz

Today's guest page: tap three titles you loved among the ones shown, a short beat, then "For you" picks. The real
parts are tied to the page's search, so the kit gives the same rules and the same look for any titles you show.

```ts
const quiz = useQuiz({ save?: boolean, source?: "auto" | "free" })
quiz.loved            // SparkTitle[]: the loved titles in tap order (0 to 3)
quiz.needed           // 3
quiz.left             // how many still to tap
quiz.isLoved(title)   // boolean
quiz.toggle(title)    // "loved" | "undone" | "full" (three already) | "refused" (only with save); a SparkTitle or one of props.titles
quiz.reset()          // empties the three, forgets the picks
quiz.done             // three loved and the 450 ms beat is over: show the picks
quiz.picks            // null until done; then { status: "loading" } | { status: "ready", titles, why, pick, source }
quiz.panel            // the same state in the shape the real panels take
```

`picks.titles` are up to 10 `SparkTitle`s, best first (render with `<SparkPoster>`); `picks.why[titleId(title)]` is up
to three `{ label, color }` qualities ("Absurdist Humor", "Camp & Irony"); `titles: []` means nothing was left to
pick (say so, offer `reset`). Tapping a loved title again takes it back; a fourth tap answers "full" and changes
nothing; after `reset()` the same three count as a new choice.

The real look, if you want it (it is the site's own, so it fits):

| component | what it renders |
| --- | --- |
| `<QuizTapThree quiz titles heading? line? hue? seeAllHref? onShuffle? shuffleLabel? className? style? />` | Today's tap-three panel: dark rounded panel, heading "Tap three you loved" (Gabarito), a line under it, three hearts with "Loved none yet" / "2 more", one sideways row of real poster cards that are the toggles (hover lifts; tapped: amber ring and a heart badge, the others dim a little; with three loved the rest go inert), blue edge arrows on desktop, dots and small arrows on phones. `hue` tints the top edge. `onShuffle` adds the die button beside the heading (`shuffleLabel`, "Other titles"); `seeAllHref` adds "See all". The first 24 `titles` show. |
| `<QuizPicks quiz heading? className? style? />` | Today's For you card: heading, "Because you loved A, B and C", "Change my picks" (= `reset`), the three loved posters (tap one to take it back), then the real `ForYouPanel`: its skeleton while loading, then the accordion (one pick open with backdrop, score ring, services, "Picked for you" qualities and Details; the others as slim posters, click to open), and the "Make these recommendations yours / Create an account" bar. "No picks for these three yet…" when empty. |
| `<QuizCard …QuizTapThree's props picksClassName? picksStyle? />` | Both in one place: tap-three until `quiz.done`, then the picks. |

- **Size:** each fills its box; `className` replaces the box's height classes. Defaults are today's:
  tap-three `h-[330px] sm:h-[380px] lg:h-[410px]`, picks `h-[560px] sm:h-[480px]` (the card grows for the picks on
  today's page too; leave room or set both). The tap-three posters fill the panel's height, so the box height sets
  the poster size: about 82 px of head on desktop (66 on phones) plus 28 px (56 on phones) of padding, the rest is
  poster height at 2:3. Don't go under ~300 px, the cards drop parts below 120 px wide. The picks need ~440 px
  (desktop) to show an open pick whole.
- **Width:** they take their container's width. The picks' open card wants 620 px on desktop; under ~700 px of
  container it gets tight.
- **CSS:** nothing to add. The panels' classes (`.tap-*`, `.loved-*`, `.spotlight-*`) are in the start page's sheet
  (`ui/start/start-page.css` → `spotlight/spotlight.css`), which this route links for every variant; the picks'
  accordion (`.fy-*`) comes with the kit's import of `ForYouPanel`. Don't restyle those classes. On another route
  link `START_SHEETS` as `prototype.start-kit-check.tsx` does.
- They are client-rendered state: server HTML shows the tap-three panel with nothing loved. The posters inside are
  real links-with-a-toggle (the small "i" opens the title page).
- Members don't need the quiz (ROUND3.md).

**Do the picks really work here? Not the real ones.** Today's page asks `/api/guest-recommendations`, which reads
Qdrant; this harness has no Qdrant (the port is closed), so that request answers 500 here (checked with curl) and
today's own code (`findPick`) then comes back empty: "No picks for these three yet". The kit therefore asks
`GET /prototype/start-quiz-picks?loved=movie:603,movie:27205,show:1396[&exclude=…][&limit=8][&source=free]`, which
tries the same server function and, when it fails, answers **from the title snapshot in memory** (the three loved
titles as a taste vector, the formula a search's "loved" titles use; then the best-fitting titles with an audience of
each kind loved): `{ recommendations: [{ tmdb_id, media_type, match_percentage, fingerprint_keys }], source:
"fallback" }`. The cards (poster, backdrop, score, services) then come from `/api/intro?cards=…`, the same free read
today's page uses. `picks.source` says which answered ("fallback" here, always). Both are GET, read-only, free; the
typed search is never called (checked in a browser run: requests are `/prototype/start-quiz-picks` and `/api/intro`
only). Picks arrive 100 to 200 ms after the third tap. The fallback's picks are plausible (three comedies bring
comedies) but not identical to production's.

`save` (default off): on today's page a loved title is stored as the guest's score of 9 (their browser's progress,
carried into sign-up). That store takes 20 ratings, then refuses with the site's sign-up prompt, which a prototype
tried over and over runs into within seven quiz rounds; so the kit keeps the three in the hook unless you pass
`save: true`.

## Type check (the whole project no longer fits the gate)

`~/.cache/gw-start-proto-harness/tsc-variant.sh <key>` checks your variant folder (plus `routes/prototype.start-<key>-*.ts`)
and everything it imports, through the gate, in about 5 s and under 1 GB, and prints only errors in the prototype's
files (`tsc-variant.sh kit` checks the kit). It writes `tsconfig.<key>.json` beside itself: the webapp's tsconfig
extended, `include` narrowed to those files.

## Round 3 timings (dev server, measured)

- Two-or-three-part deal: 4 to 6 ms warm. Cold (server seconds old, or right after a kit file was saved): the first
  request waits 1.5 s and deals from what is ready: the written mixes first, so a deal can be short (fewer than 16,
  on a truly cold process even none: guard `sparks[0]`, as in round 1). The pool is whole 3 to 18 s after the round 1
  pool is.
- Tag choices: 15 to 40 ms the first time for a spark and slot, 3 to 5 ms after (server cache), instant on the same
  page (hook cache).
- `/prototype/start-spark?…&lines=1`: 4 ms for a pool spark; 150 to 400 ms for a free blend's page 1.
- Quiz picks: 35 to 45 ms (290 ms the very first), plus `/api/intro?cards=` about 200 ms cold, less warm.

## Round 3 limits and pitfalls

- Trope membership is loose (round 1 limit), and it shows most in free blends with a trope: "2000s movies with jump
  scares" can lead with a title that merely has one. The dealt free blends use only tropes whose name reads in a
  sentence ("with a final girl", "set in a haunted house"); the tag choices offer every trope of the pool.
- Composed lines come from about 16 moods x 2 tails, so the same tail returns across deals ("Played for laughs.");
  within one deal a mood appears once. Three-part sparks mention two of their parts in the line; the label and the
  tags carry all three.
- A choice can change the kind (movies ↔ shows), see `media`. Free-blend labels are Browse's names: correct, sometimes
  long ("Funny movies and shows set in a zombie apocalypse"): let labels wrap to two lines.
- `kinds` on the endpoint and in `shuffle({ kinds })` means nothing with `parts=2-3` (every spark is a mix).
- A server-only kit file (`*.server.ts`) can't be imported from a variant or from a route's component code, not even
  for a side effect: Vite then fails that route's script and every open page shows its error overlay.
- A `403 /api/e` in the browser console now and then is the site's own event endpoint being refused by the read-only
  harness, not the kit and not your variant.
- The harness logs one `ECONNREFUSED 127.0.0.1:16333` with a stack every five minutes of quiz use: that is the real
  recommendations being tried, not an error of yours.
