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

---

# Round 4 (added 2026-12-03; nothing above changed, variants a to n get what they got)

Owner on round 3: "The tag popup should be more concise without too much scrolling and include a search; tropes are
missing. When quizzing, the love action should be the whole poster. […] Ideally we find a better way for showing off
the recommendations, try different things!"

Two additions: **one shared tag picker** (`<TagPicker>`, every round 4 variant uses it) and **a recommendations read
for demos** (`useRecs`, `useMatches`, `<LovePoster>`, `<MatchBadge>`, `DEMO_TASTES`). Both work on
`/prototype/start-kit-check?seed=abc` (its first two sections; browser check: `node ~/.cache/gw-start-proto-harness/shot-kit4.mjs [desk|phone]`).

```tsx
import { DEMO_TASTES, LovePoster, SparkPoster, TagPicker, recKey, useRecs, useMatches, useSparkResults, useSparks,
	type Spark, type SparkTitle, type StartVariantProps } from "~/prototype/start/kit"

function Guest({ sparks, seed }: StartVariantProps) {
	const deal = useSparks(sparks, seed, { parts: "2-3" })
	const [spark, setSpark] = useState<Spark>(deal.sparks[0])
	const [slot, setSlot] = useState<number | "add" | null>(null)
	const anchor = useRef<HTMLElement | null>(null)
	const results = useSparkResults(spark.id, spark.titles, { lines: true })
	const [loved, setLoved] = useState<SparkTitle[]>([])           // or DEMO_TASTES[0].loved
	const recs = useRecs({ loved, count: 12 })                       // { titles, loved, loading, stale, failed }
	const matches = useMatches(results.titles, loved)                // matches.of(title) → 50..99 | null
	return (
		<>
			{spark.parts.map((part, i) => (
				<button key={part.key} onClick={(e) => { anchor.current = e.currentTarget; setSlot(i) }}>{part.name}</button>
			))}
			{spark.parts.length < 3 ? (
				<button onClick={(e) => { anchor.current = e.currentTarget; setSlot("add") }}>+</button>
			) : null}
			{/* Rendered once, always; `open` shows it. It closes itself after a choice (calls onClose). */}
			<TagPicker spark={spark} slot={slot ?? 0} anchorRef={anchor} open={slot !== null} onClose={() => setSlot(null)}
				onChoose={(choice, next) => setSpark(next)}
				kept={false} onToggleKeep={() => {}} onRemove={(next) => setSpark(next)} />
			{results.titles.slice(0, 12).map((title) => (
				<LovePoster key={recKey(title)} title={title} loved={loved.some((t) => recKey(t) === recKey(title))}
					match={matches.of(title)}
					onToggle={() => setLoved((was) => was.some((t) => recKey(t) === recKey(title))
						? was.filter((t) => recKey(t) !== recKey(title)) : [...was, title])} />
			))}
			{recs.titles.map((title) => (
				<div key={recKey(title)}>
					<SparkPoster title={title} match={title.match} matchReasons={title.reasons} />
					<small>{title.because}</small>
				</div>
			))}
		</>
	)
}
```

## 1. `<TagPicker>`: one picker for every variant

```ts
<TagPicker
	spark: Spark                    // the spark on show
	slot: number | "add"            // the tag's place in spark.parts, or "add" (a third tag for a spark of two)
	anchorRef: RefObject<HTMLElement | null>   // the tag's button: the popover hangs from it and it gets the focus back
	open: boolean
	onClose: () => void             // a press outside, Escape, the sheet dragged away, and after every choice
	onChoose: (choice: PickerChoice, spark: Spark, byKey: boolean) => void   // spark = sparkOfChoice(choice)
	kept?: boolean                  // "Keep while rolling" for this tag: yours to hold (variant k's roll.hold)
	canKeep?: boolean               // false: the switch shows, inert ("No other roll has …")
	onToggleKeep?: () => void       // without it, no switch
	onRemove?: (spark: Spark) => void   // "Remove" (only shown for a spark of three whose other two tags are a spark)
	phoneMedia?: string             // where the sheet starts; "(max-width: 767.98px)"
/>
```

What it is: on desktop a popover under the tag (432 × 353 px with the foot, 312 without; the site's menu surface;
above the tag when there is no room below), on phones the site's bottom sheet (`SnapSheet`). Inside, top to bottom:

- a **search field** (focused on opening on desktop; on phones only when tapped, and the sheet then rises);
- **tabs**: `Top` (the first view: 12 words that go best with the tags that stay, the tag's own kind first, **always
  with tropes**: at least 4 where there are any), then `Mood · Trope · Genre · Era · Place · Theme · Style` (only
  kinds that have a choice; a spark with a genre has no Genre tab, two genres aren't combined);
- **six rows of hued words** (two columns for Top and Trope, three for the other kinds, one for a search with the
  site's one-liner about the tag beside it). Nothing scrolls except the Trope tab (36 listed) and a long search;
- one line that says what the word under the pointer or the keys makes ("Funny movies with an unreliable narrator");
  at rest "Good with Comedy";
- **Keep while rolling** and **Remove** (a tag of a three-tag spark). `slot="add"` shows neither.

Keys (desktop): type to search at once; ↓ ↑ ← → walk the words while the focus stays in the field; ← → with an empty
field and no word marked change the tab; Enter chooses the marked word (or a search's first); Escape empties the
search, then closes and gives the focus back to `anchorRef`. The picker calls `preventDefault` on its arrows, so the
prototype's switcher never cycles under it. After a choice by Enter (`byKey`) the old tag button is usually gone:
focus the new tag yourself (the check page does).

CSS: `kit/tag-picker.css` (classes `sk-…`), loaded by importing the component. Test hooks: `[data-sk-picker]`,
`[data-sk-search]`, `[data-sk-tab="trope"]`, `[data-sk-choice="<sparkId>"]` (+ `data-sk-kind`), `[data-sk-keep]`,
`[data-sk-remove]`, `[data-sk-peek]`.

### The read behind it

`GET /prototype/start-tag-choices?view=picker&id=<spark id>&slot=<index | add>[&q=<text>]` → `TagPickerResponse`
(404 with `spark: null` for an id that names no blend). Round 3's answer (no `view`) is unchanged.

```json
{ "spark": { "id": "movies.mood-dark.genre-comedy", "parts": [ "…" ] }, "slot": 0, "q": "narr",
  "kinds": ["trope"],
  "choices": [ { "sparkId": "movies.genre-comedy.trope-unreliable-narrator", "media": "movie",
      "part": { "kind": "trope", "key": "unreliable-narrator", "name": "Unreliable Narrator", "hue": "#38bdf8" },
      "label": "Comedies with an unreliable narrator",
      "line": "The one telling the story can't be trusted. The comedy version.", "hue": "#38bdf8",
      "href": "/movies/genres/comedy?with=trope%3Aunreliable-narrator", "parts": [ "…" ], "written": false,
      "about": "The one telling the story can't be trusted." } ],
  "best": [], "remove": null, "deep": true }
```

- Without `q`: `choices` is **every kind's whole list** (about 60 to 130 choices, kind after kind in tab order) and
  `best` the 12 `sparkId`s of the first view. One request serves all tabs.
- With `q`: only the matches (24 at most), best first, across all kinds: names (start of the name, then a word in it),
  a few everyday words ("sci fi", "nineties", "french", "uk", "twist", "romcom"), and **every trope with a page**
  (the tropes hub's index, about 23,000, typos not forgiven here): "heist" → Heist Clash, Heist Episode; "narrator"
  → Unreliable Narrator, Narrator, Character Narrator, Lemony Narrator… A match is only listed when its blend with
  the tags that stay has real titles. `deep: false` means the tropes index was still loading (first search of a
  process); the hook asks once more.
- `PickerChoice` is a `TagChoice` plus `about` (the site's one-liner about the tag itself, or null).
- `useTagPicker(sparkId, slot | null, q)` → `{ data, results, loading, searching, failed }` if you ever need the data
  without the component (`choicesOfTab(data, "best" | kind)`, `PICKER_TAB_NAME`). Typing shows the names found in
  the loaded lists at once, the server's answer 110 ms after the last key.

### Why tropes were missing in round 3, and what changed

1. **The cap.** Round 3's answer was 24 choices (30 in k), two thirds for the tag's own kind, the rest shared by six
   kinds: a mood's list ended with 2 to 4 tropes below the fold. Now nothing is capped: a tab per kind, and tropes
   hold 4 of the first view's 12 places.
2. **A spark with a trope got no tropes** in its other tags and none to add (two tropes were never combined). Now two
   tropes combine, said as one phrase: "Movies with an anti-hero and an unreliable narrator".
   `/prototype/start-spark?…&lines=1` says the label the same way.
3. **The vocabulary** was the 43 catalog tropes the first pool deals. Now the Trope tab lists the catalog (without
   endings, spoilers and crude names; the insider ones like Shout-Out last, 36 shown), and the search reaches every
   trope with a page. A found trope's titles are read on demand (`ensureSparkTropes`, also called by the spark and
   tag choices routes), so its sparks answer `/prototype/start-spark` like any other.

### Picker timings (dev server)

- The whole picker for a tag: 35 to 110 ms the first time for a spark and slot, 5 ms after; instant on the same page.
- A search, warm: **3 to 6 ms** per keystroke. The first time a word finds tropes outside the catalog their titles are
  read from Crate (one statement each, up to 14 at once): 200 to 500 ms once, kept for six hours.

### Picker limits and pitfalls

- Render one `<TagPicker>` per page, always mounted (`open` shows it); pass any valid `slot` while closed. Set
  `anchorRef.current` in the tag's click handler (as above) or give each tag its own ref.
- A choice can change the kind (`media`: movies → shows → both), most often for searched tropes: a rare trope's blend
  often only has enough titles as "movies and shows" (`all.…` ids). Labels say so.
- A searched trope's spark can be thin: the floor is the spark floor (12 titles, 6 most people know), not the lists'
  20. Your two rows may not fill.
- Sparks made by a search aren't in the pool, so "keep while rolling" may find no other roll for that tag: pass
  `canKeep={false}` then (k's `roll.canKeep(part)` already answers that).
- Trope membership stays loose (round 1 limit); "Genre Mashup" answers "heist" because its one-liner says heist.
- The popover is `position: absolute` in the page at z-index 80 (under the site header): it scrolls with the tag.
- If the server fails mid-read the spark of a found trope can stay 404 until the next pool rebuild: show
  `results.failed` as you already do.

## 2. Recommendations for demos

Round 3's `/prototype/start-quiz-picks` answers exactly the quiz. This is the general read: any 1 to 10 loved titles.

`GET /prototype/start-recs?loved=movie:157336,movie:329865[&disliked=…][&within=<spark id>][&media=movie|show|all][&count=12][&exclude=…]`
(or POST the same fields as JSON) → `RecsResponse`:

```json
{ "titles": [ { "media_type": "movie", "tmdb_id": 419704, "title": "Ad Astra", "release_year": 2019,
      "poster_path": "/xBHvZcjRiWyobQ9kxBhO6B2dtRI.jpg", "backdrop_path": "/duengnNbJdTdjR329SmAAJO4stC.jpg",
      "score": 71, "href": "/movie/419704-ad-astra",
      "match": 85, "because": "Because you loved Interstellar", "becauseKey": "movie:157336",
      "reasons": ["futuristic", "technology_and_humanity", "philosophical"] }, "…" ],
  "loved": [ "…the loved titles as SparkTitles…" ], "within": null, "source": "snapshot" }
```

- Without `within`: the best picks of the whole catalog, of the kinds loved (three movies bring movies; `media=all`
  for both), among titles with an audience and a GoodWatch score of 58 or more, one per franchise.
- With `within`: that spark's titles ranked for this taste (any spark id; the better known a little ahead). Matches
  are naturally lower there (a space taste inside "Cozy comedies" tops out around 73).
- `titles` are best match first. `because` names the loved title whose fingerprint is closest to the pick's.
  `reasons` are fingerprint keys; `reasonLabel(key)` from `~/ui/title-card/ReasonChips` gives "Philosophical".
- `/prototype/start-recs?loved=…&match=movie:603,show:1396[&reasons=1]` → `{ match: { "movie:603": 77 }, reasons }`:
  the match of titles already on screen (up to 300).

**What `match` is: the site's real number.** It comes from `taste.match(keys)` (`server/taste/taste.server.ts` →
`domain/taste-match.ts`), the function behind a member's match pills: where the title falls among well-known titles
for this taste (top half 65, top 10 % 80, top 1 % 90), scaled by how few titles the taste is built from. The taste
itself is `inlineTaste` (the mean of the loved titles' fingerprints; with dislikes 2P − N), the formula a search's
loved titles use. A taste of 1 to 5 loved titles counts as 5, so **matches end at 85** here (about 87 with 10
loved); the pill turns gray under 60. Qdrant is not involved (`source` is always "snapshot"), so picks can differ
from production's guest recommendations, the numbers' meaning doesn't.

```ts
useRecs({ loved, disliked?, within?, media?, count?, exclude?, debounce? })   // loved: SparkTitle[] | "movie:603"[]
	→ { titles: RecTitle[], loved: SparkTitle[], loading, stale, failed }
	// debounced 150 ms, the earlier request aborted, the previous titles stay while loading (stale: true);
	// loved: [] asks nothing and answers [].
fetchRecs(input, signal?)                // the same read outside React (hover preview, prefetch); shares the cache
useMatches(titles, loved, { disliked?, reasons? }) → { match, reasons, of(title), loading }
matchFor(titles, loved, { disliked?, reasons?, signal? }) → Promise<{ match, reasons }>   // keys: recKey(title)
recKey(title)                            // "movie:603"
<MatchBadge match reasons? at? />        // the site's TasteMatchPill placed on a poster (parent: position relative)
<SparkPoster title match? matchReasons? matchAt? />   // the same pill on the kit's poster card
<LovePoster title loved onToggle inert? priority? match? matchReasons? matchAt? />
DEMO_TASTES                              // readonly DemoTaste[]: { key, name, line, loved: SparkTitle[3] }
```

- **The match pill** is the site's own (`ui/title-card/TasteMatchPill`): amber with a fingerprint, the qualities
  behind it as chips on hover. `MovieTvCard` has no match prop, so the kit lays it over the card. `at`:
  `"under-score"` (default: under the GoodWatch score at the top right, where a member's cards carry it),
  `"top-left"`, `"bottom-left"`, `"bottom-right"`.
- **`<LovePoster>`: the whole poster is the love toggle.** It is today's real `LovedToggle` (tap anywhere: amber
  ring, heart badge, the poster lifts; tap again to undo; the small "i" at the top left opens the title, on hover
  with a mouse, always on touch) for any `SparkTitle`. It fills its box's width. It stores nothing: you hold `loved`.
  `inert` fades it and takes the tap away (your cap is reached).
- **`DEMO_TASTES`** (browser-safe, posters included, usable in server HTML): Big ideas in space (Interstellar,
  Arrival, Blade Runner 2049) · Warm and a little odd (Paddington 2, Amélie, Little Miss Sunshine) · Crime, done
  properly (The Godfather, GoodFellas, Heat) · Scares that stay (Hereditary, The Shining, Get Out) · Friends being
  idiots (Superbad, The Hangover, Bridesmaids) · Love, the hard way (Before Sunrise, Eternal Sunshine, La La Land) ·
  Nothing is what it seems (Fight Club, Gone Girl, The Prestige) · Hand-drawn wonder (Spirited Away, Princess
  Mononoke, Howl's Moving Castle) · One more episode (Breaking Bad, The Sopranos, The Wire). Checked: each brings
  twelve plausible picks, and of the 108 only one title turns up for two tastes ("Obsession", scares and twists) (space → Ad Astra, Moon, Contact, 2001; crime → Carlito's Way,
  Léon, The Departed; ghibli → Castle in the Sky, The Boy and the Heron, Suzume; prestige → Better Call Saul,
  Justified, Ozark).

### Recs timings (dev server)

- Picks: 100 to 430 ms the first time (most of it the cards' display fields), 20 to 60 ms for a new taste whose
  cards are known, 3 ms for the same request again. In the page add the hook's 150 ms debounce.
- Matches for 12 to 40 titles: 15 ms.

### Recs limits and pitfalls

- Free and read-only: only `/prototype/start-recs` (and the cards' own reads) are asked; never the typed search, and
  nothing is written to the guest's stores. Unlike today's page a loved title is not kept as the guest's score.
- Two very different loved titles average out (Arrival + Superbad bring gentle dramedies): fine for a demo of "it
  listens", poor for "it knows me". Three of one kind are sharp. One title alone works well (Arrival → Interstellar,
  Contact, Solaris).
- Movies loved bring movies only, unless `media: "all"`. A show among them brings shows too.
- Numbers of one answer sit close together (79 to 85): rank and "because" tell more than the digits.
- Recent or little-known titles appear ("Hokum", "Voicemails for Isabelle"): the floor is an audience, not fame.
- `<LovePoster>` and the pill need the start page's sheet (the `.loved-*` classes): on `/` it is there; on another
  route link `START_SHEETS`. The ring reaches 4 px outside the poster and the heart 7 px: don't clip the row
  (`overflow: hidden`) without that much padding.
- English only, the same in every country, no streaming filter (as the sparks).
- Saving a kit route file reloads every open page of the dev server (the owner's too): batch such edits.

---

# Round 7 (added 2026-12-04; nothing above changed)

## The taste read: always two or three diverse traits

The owner on y1's read: "At first it showed 3 traits, then after selecting more only one. Every selection should lead
to a diverse selection of 2-3 attributes." It was y1's rule, not the data: a trait had to be shared by all (or nearly
all) loved titles, so the more titles, the fewer traits. The kit's read replaces it. **Use it and delete the
variant's own `taste.ts`, `facts.ts`, `useTaste.ts`, `hues.ts`** (and rewire `ties.ts`, `ranked.ts`, `useRanked.ts`
as below).

Files: `kit/taste-read.ts` (pure: the rules, the words, the colors), `kit/useTasteRead.ts` (the hook and the shared
facts store). No new route: the facts are read from `/prototype/start-y-taste` as it stands (GET, free, nothing
stored). All of it is exported from `~/prototype/start/kit`.

```ts
type TasteTrait = {
	key: string      // "wit_wordplay", "political", "animated", "from_japan" ...
	word: string     // phrase form: "witty", "about politics", "with something to say about society", "from Japan"
	label: string    // standalone: "Witty", "Politics", "Society", "Japan"
	hue: string      // "hsl(50 92% 66%)": ink for the dark panel; never within 30 degrees of another trait of the read
	family: string   // one trait per family: humour, tone, fear, grit, pace, adventure, feeling, love, mind, strange,
	                 // world, form, place, subject, life, society, style, genre
	reach: number    // how many of the loved titles have it
	of: number       // how many loved titles the facts know
	titles: string[] // their keys ("movie:603"), for threads from the loved posters to the word
	said: "all" | "mostly" | "often" | "sometimes" | "one" // how the sentence qualifies it
}
type TasteRead = {
	traits: TasteTrait[] // ALWAYS 2 or 3 once a title is loved and its facts are in; in the sentence's order
	sentence: { text: string; parts: Array<{ text: string; trait?: string }> } // a part with `trait` is that trait's words
	state: "empty" | "loading" | "ready"
}

// Pure (kit/taste-read.ts). `facts`: { traits, titles } as the route answers (y1's FACTS have the same shape).
readTaste(facts, lovedKeys, prev?): TasteRead            // prev: the read before, so what was said stays while it holds
hasTrait(facts, titleKey, traitKey): boolean             // `has` in taste-read.ts: the title has the trait at its bar
traitsOf(read, facts, titleKey): string[]                // the read's traits a title has itself, in the read's order
strengthOf(facts, titleKey, traitKey): number            // how far it stands above the average title (for "two at most")
rankFor(read, candidateFacts, candidateKeys?): { order: string[]; traits: Record<string, string[]> }
allTraitsOf(facts, titleKey): string[]                   // every trait of the table a title has (a debug readout)

// The hook (kit/useTasteRead.ts)
useTasteRead(loved: SparkTitle[] /* oldest first */): TasteRead & {
	reading: boolean; failed: boolean; retry(): void
	facts: TasteFacts; version: number                     // the shared store (changed in place) and its counter
	ensure(keys): Promise<void>                            // read the facts of recommendation candidates
	has(titleKey, traitKey): boolean; traitsOf(titleKey): string[]; strengthOf(titleKey, traitKey): number
	rankFor(candidateKeys): { order; traits }
}
// Outside React (a module like y1's useRanked.ts): TASTE_FACTS, ensureTasteFacts(keys), tasteFactsKnown(keys),
// useTasteFactsVersion(). They replace y1's FACTS, ensureFacts, factsKnown, useFactsVersion one for one.
```

### The rule, in five lines

1. A title **has** a trait at y1's bars (its own score 7 of 10, or 8 or 9 where most well-known titles score high
   anyway; or it belongs to the site's mood, style or country). Nothing is said that no loved title has at its bar.
2. The read is a **cover** of the loved titles, not their intersection: a trait counts by how many loved titles have
   it (strongly), how far those stand above the average well-known title, and whether they have it more often than
   well-known titles do anyway.
3. Two or three are picked for **diversity**: one per family, never two near-synonyms, a bonus for touching a loved
   title no picked trait touches yet; from four loved titles on a trait had by only one is hardly ever said.
4. **Stability**: a trait of the read before stays while it still qualifies and is within reach of the best
   candidate, and at least one always stays (or gives way to one of its own family). Kept traits keep their color.
5. **Honest wording by reach**: "You go for …" (all), "You mostly go for …" (all but one, or two in three), "You
   often go for …" (half or more), then ", mostly / often / just as often / sometimes / one of them …" per trait;
   "A mix so far: two dark, two about war, one with big spectacle." when less than half share anything; "Two sides
   so far: a … story and a … story." for two with nothing in common; "So far: a … story." for one.

### Sample output (real titles, `taste-read-check.mjs`; reach in brackets)

```
+ True Blood          So far: a steamy, tongue-in-cheek, fantastical story.                           [1/1 1/1 1/1]
+ Spartacus           You go for macabre, steamy stories about politics.                              [2/2 2/2 2/2]
+ The Lord of the R.  You mostly go for macabre, steamy stories, often fantastical.                   [2/3 2/3 2/3]
+ Troy                You mostly go for stories about war, with big spectacle, often steamy.          [3/4 3/4 2/4]
+ Deadwood            You mostly go for violent stories, often about war, often with big spectacle.   [4/5 3/5 3/5]
                      (y1 at this point: "You mostly go for violent stories.")
Troy, Deadwood, Gladiator, Braveheart, Rome:
                      You go for violent stories set in the past, mostly about war.                   [5/5 5/5 4/5]
The Matrix, Breaking Bad, Spirited Away, The Office, Parasite:
                      You often go for witty stories, just as often layered, sometimes with a strong visual style. [3/5 3/5 2/5]
Nine unrelated:       A mix so far: four dark, four fantastical, four about growing up.               [4/9 4/9 4/9]
Two unrelated:        Two sides so far: a witty, fantastical story and a macabre story.               [1/2 1/2 1/2]
```

### Usage (the sentence with hued spans, recommendations tied to the traits they have)

```tsx
const taste = useTasteRead(loved) // SparkTitle[], oldest first
const recKeys = useMemo(() => recs.map(recKey), [recs])
useEffect(() => void taste.ensure(recKeys).catch(() => {}), [taste.ensure, recKeys]) // the candidates' facts
const ranked = taste.rankFor(recKeys) // most of the read's traits first, then your order; none last
const hue = (key: string) => taste.traits.find((t) => t.key === key)?.hue
return (
	<>
		<p aria-live="polite" data-state={taste.state}>
			{taste.sentence.parts.map((part, i) =>
				part.trait ? <b key={i} data-trait={part.trait} style={{ color: hue(part.trait) }}>{part.text}</b> : part.text,
			)}
		</p>
		{ranked.order.map((key) => (
			<RecCard key={key} title={byKey.get(key)} threads={ranked.traits[key].map((t) => ({ trait: t, color: hue(t) }))} />
		))}
	</>
)
// A thread from a loved poster to a word: taste.traits.find((t) => t.key === key).titles has the loved keys.
// "empty": nothing loved (traits [], sentence ""): show your own first line. "loading": the read before stays.
```

The kit's check page has exactly this running: `/prototype/start-kit-check?seed=abc`, section "Round 7".

### Moving a y1 copy onto it

| y1 | kit |
| --- | --- |
| `useTaste(loved)` → `{ learned, read, reading }` | `useTasteRead(loved)` → `{ traits, sentence, state, reading, … }` |
| `taste.read` (pieces `{ text, key? }`), `textOf(read)` | `taste.sentence.parts` (`{ text, trait? }`), `taste.sentence.text` |
| `learned.keys`, `inOrder(keys)` | `taste.traits.map((t) => t.key)` (already in the sentence's order) |
| `inkOf(key, words)` | `trait.hue` |
| `shortOf(key)` | `trait.label` (or `trait.word` with its preposition) |
| `sharedBy(FACTS, key, learned)` (ranked.ts `sharedOf`) | `taste.traitsOf(key)` / `traitsOf(read, TASTE_FACTS, key)` |
| `scoreOf(facts, fact, key).z` (ties.ts) | `strengthOf(TASTE_FACTS, titleKey, key)` |
| `withinRead(...)` (which loved posters a read of "some" lights) | `trait.titles` per trait |
| `learned.reach === "none"` ("all quite different") | gone: there are always two or three traits |
| `FACTS`, `ensureFacts`, `factsKnown`, `useFactsVersion` | `TASTE_FACTS`, `ensureTasteFacts`, `tasteFactsKnown`, `useTasteFactsVersion` |
| useRanked's `learnedIs` (rank once per read) | `taste.sentence.text` (it changes exactly when the read does) |

`rankFor` is the plain order (most traits first, then yours). y1's own `rank` (loved titles take turns, what is on
show stays) still works: hand it `(key) => taste.traitsOf(key)` as `sharedOf`.

### Check scripts

- `node ~/.cache/gw-start-proto-harness/taste-read-check.mjs [--quiet] [--rolls=24] [--orders=3]`: real rolls from
  the dev server; loves 1 to 6 titles of every roll in random orders, mixed sets of up to ten titles from different
  rolls, two tastes blended, the owner's cases before (y1) and after, every rolled title alone. Prints every
  sentence with its reach and asserts: 2 or 3 traits always, no family twice, no two colors alike, every trait had
  by a loved title at its bar, reach right, nothing shrinking to one trait, at least one trait kept between
  consecutive loves (or one giving way to one of its own family: 4 of 3,213 steps). 2026-12-04: 24 rolls, 1,073
  reads, all hold; `--rolls=150 --orders=4`, 5,513 reads, all hold.
- `node ~/.cache/gw-start-proto-harness/shot-kit7.mjs [seed]`: the hook in a browser on the kit's check page.

### Taste read timings (dev server)

- `readTaste`: 0.06 ms on average, 0.2 ms at the 95th percentile, 1 to 3.5 ms at most (the first calls).
- The facts of one loved title: 10 to 15 ms; of 200 titles: 10 to 15 ms. From tap to new sentence in a browser:
  100 to 150 ms for the first title, 40 to 80 ms after.

### Taste read limits and pitfalls

- A trait is only as good as the title's scores: "about the big questions" is said of many titles (the score is 7 or
  more for 18 in 100), and now and then a word is debatable for one title (Scrubs is "dreamlike"). The bars are
  y1's; "about games" now needs 8 (The Matrix was "about games" at 7).
- About 5 of 100 rolled titles have only two things to say (they get two traits); about 1 in 100 has so little that
  its genre is said ("So far: a high-adrenaline thriller.", "a scary horror story"). 3,185 rolled titles alone: all
  give two or three (3,039 three, 146 two). A title the snapshot doesn't know is left out of the read (`of` counts the known ones); if
  none is known the read is empty.
- A place ("from Japan", "from Britain") is only said of two loved titles or more: one title's country can be a
  co-producer's (Paddington 2 is "from France" in the snapshot).
- "Documentary" goes by TMDB's genre, so a concert film or a panel show can be "a documentary about show business".
- The second loved title changes two of the three words in about one case in three (217 of 631 steps measured),
  the third in one in nine, later ones in 1 to 4 in 100: the second title shows what is really shared, and a word
  only one of two has is not kept ahead of what both have. All three words stay in 61 of 100 steps, two in 29.
  Reads are not order-free: `readTaste(facts, keys, prev)` leans on `prev`.
- With many unrelated titles three traits cannot touch every one: 99.1% of loved titles are touched by a trait
  across 150 rolls, 96.4% in the default run, where sixteen sets grow to ten unrelated titles.
- Colors are each trait's own fingerprint color as y1 lifts it for ink; when two of a read are within 32 degrees
  the newer one moves 40 degrees aside (a kept trait keeps its color), so "dark" is slate beside "witty" and
  periwinkle beside "darkly funny".
- `hasTrait` / `traitsOf` answer false / [] until a title's facts are read: `ensure(keys)` first, and rank again
  when `taste.version` moves.
- English only. The words are a fixed table (`TRAITS` in taste-read.ts): a score without a natural phrase is left
  out (Pop Culture, Music Centrality, Nostalgia), as in y1.
- Saving `kit/taste-read.ts`, `kit/useTasteRead.ts`, `kit/index.ts` or even this README reloads every open page
  of the dev server (the owner's too; Vite logs "page reload … kit/README.md"): batch edits.
