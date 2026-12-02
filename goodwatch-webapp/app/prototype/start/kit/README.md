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
