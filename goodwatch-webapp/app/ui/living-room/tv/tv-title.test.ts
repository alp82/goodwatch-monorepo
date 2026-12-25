// What the TV says about one title, and the rules behind its keys.
import assert from "node:assert/strict"
import { test } from "node:test"
import type { CardService, TitleCard } from "~/server/title-cards.server"
import type { TvTonightPick } from "./tv-home.ts"
import {
	parseTvTitleKey,
	pickFacts,
	ratedToast,
	recordsWatch,
	seenLabel,
	titleKicker,
	tonightWords,
	wantLabel,
	watchKey,
	whereLine,
} from "./tv-title.ts"

const service = (id: number, name: string): CardService => ({
	id,
	name,
	logo_path: `/${id}.jpg`,
})
const netflix = service(8, "Netflix")
const prime = service(9, "Amazon Prime Video")
const disney = service(337, "Disney Plus")

const card = (rest: Partial<TitleCard> = {}) =>
	({
		media_type: "movie",
		tmdb_id: 603,
		title: "The Matrix",
		tagline: "Free your mind.",
		...rest,
	}) as TitleCard

test("a title's key on the TV names a movie or a show by its TMDB id", () => {
	assert.deepEqual(parseTvTitleKey("movie-603"), {
		mediaType: "movie",
		tmdbId: 603,
	})
	assert.deepEqual(parseTvTitleKey("show-1399"), {
		mediaType: "show",
		tmdbId: 1399,
	})
	for (const key of ["", "movie", "movie-0", "film-603", "movie-603x", "603"])
		assert.equal(parseTvTitleKey(key), null, key)
})

test("the kicker says the year, the kind and the length", () => {
	const kicker = (rest: Partial<TitleCard>) => titleKicker(card(rest))
	assert.equal(kicker({ release_year: 2019, runtime: 130 }), "2019 · Movie · 2h 10m")
	assert.equal(kicker({ release_year: 1999, runtime: 45 }), "1999 · Movie · 45 min")
	assert.equal(
		kicker({ media_type: "show", release_year: 2021, runtime: 48 }),
		"2021 · Show · 48 min episodes",
	)
	// What nobody knows is left out.
	assert.equal(kicker({ release_year: null, runtime: null }), "Movie")
	assert.equal(kicker({ media_type: "show", release_year: 2021 }), "2021 · Show")
})

test("the Watch key says Watch on a service of the person's, On for another", () => {
	const title = card({ services: [netflix, disney] })
	assert.deepEqual(watchKey(title, [netflix]), {
		label: "Watch on Netflix",
		goes: true,
	})
	assert.deepEqual(watchKey(title, []), { label: "On Netflix", goes: true })
	assert.deepEqual(watchKey(title, [prime]), {
		label: "On Netflix",
		goes: true,
	})
})

test("the person's own service leads wherever it stands, under the name the title page shows", () => {
	const title = card({ services: [netflix, disney, prime] })
	assert.equal(watchKey(title, [disney]).label, "Watch on Disney+")
	assert.equal(watchKey(title, [prime]).label, "Watch on Prime")
	// A plan of the same brand is the same service.
	assert.equal(watchKey(title, [service(1796, "Netflix basic with Ads")]).label, "Watch on Netflix")
	assert.equal(whereLine(title, [disney]), "On Disney+")
})

test("a title that streams nowhere has a key that does nothing", () => {
	assert.deepEqual(watchKey(card({ services: [] }), [netflix]), {
		label: "Not streaming",
		goes: false,
	})
	assert.equal(whereLine(card({ services: [] }), []), "Not streaming")
})

test("a streaming hint says where a title streams while no service has it", () => {
	const streaming_hint = {
		service: { id: 1899, ids: [1899], name: "HBO Max", logo: "/h", site: null },
		type: "flatrate" as const,
		from: Date.UTC(2099, 11, 25),
	}
	assert.equal(whereLine(card({ services: [], streaming_hint }), []), "On HBO Max from December 25")
	assert.equal(whereLine(card({ services: [netflix], streaming_hint }), []), "On Netflix")
	assert.equal(whereLine(card({ services: null, streaming_hint }), []), null)
})

test("while nobody knows where a title streams, the key says where it leads", () => {
	// Its card is on its way, or the country's availability is still loading.
	for (const title of [null, card(), card({ services: null })]) {
		assert.deepEqual(watchKey(title, [netflix]), {
			label: "Where to watch",
			goes: true,
		})
		assert.equal(whereLine(title, [netflix]), null)
	}
})

test("Want to See and Seen it say what is", () => {
	assert.equal(wantLabel(false), "Want to See")
	assert.equal(wantLabel(true), "On Want to See ✓")
	assert.equal(seenLabel(null, false), "Seen it")
	assert.equal(seenLabel(null, true), "Seen ✓")
	assert.equal(seenLabel(8, true), "8 · Great")
	assert.equal(seenLabel(10, true), "10 · Masterpiece")
	assert.equal(ratedToast(7), "Rated 7 · Good")
})

test("the Seen it key reads every score the strip can give with its name", () => {
	const names = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((score) => seenLabel(score, true))
	assert.deepEqual(names, [
		"1 · Unwatchable",
		"2 · Terrible",
		"3 · Bad",
		"4 · Weak",
		"5 · Mediocre",
		"6 · Decent",
		"7 · Good",
		"8 · Great",
		"9 · Excellent",
		"10 · Masterpiece",
	])
})

test("Seen it records a member's watch of a movie, and the Seen press of a show not started", () => {
	const press = { signedIn: true, seen: false, started: false }
	assert.equal(recordsWatch({ ...press, mediaType: "movie" }), true)
	assert.equal(recordsWatch({ ...press, mediaType: "show" }), true)
	// A movie the member is tracking without having seen it (a watch taken back) gets its watch.
	assert.equal(recordsWatch({ ...press, mediaType: "movie", started: true }), true)
})

test("Seen it never records a guest's watch, a second one, or a show the member is in the middle of", () => {
	const press = { signedIn: true, seen: false, started: false }
	for (const mediaType of ["movie", "show"] as const) {
		assert.equal(recordsWatch({ ...press, mediaType, signedIn: false }), false)
		assert.equal(recordsWatch({ ...press, mediaType, seen: true }), false)
	}
	assert.equal(recordsWatch({ ...press, mediaType: "show", started: true }), false)
})

test("Tonight says where a pick comes from and which one it is", () => {
	const pick = (rest: Partial<TvTonightPick> = {}): TvTonightPick => ({
		card: card(),
		href: null,
		...rest,
	})
	assert.deepEqual(tonightWords(pick(), 0, 3), {
		crumb: "Best rated right now",
		kicker: "Pick 1 of 3",
		line: "Free your mind.",
	})
	assert.equal(tonightWords(pick({ href: "/watch/movies" }), 1, 3).crumb, "From Want to See")
	assert.equal(tonightWords(pick({ href: "/watch/movies" }), 1, 3).kicker, "Pick 2 of 3")
	// A guest's own pick is the last title on the Wishlist in their browser.
	assert.equal(tonightWords(pick({ wished: true }), 0, 3).crumb, "From Want to See")
	assert.equal(tonightWords(pick({ card: card({ tagline: null }) }), 0, 1).line, null)
})

test("a member's next episode is named, with its own name in the title's line", () => {
	const episode = (name: string | null): TvTonightPick => ({
		card: card({ media_type: "show", title: "Slow Horses" }),
		href: "/watch/shows",
		episode: { code: "S2 E4", name },
	})
	assert.deepEqual(tonightWords(episode("Cicada"), 0, 3), {
		crumb: "Next episode: S2 E4",
		kicker: "Pick 1 of 3",
		line: "Cicada",
	})
	// An episode without a name leaves the show's own line.
	assert.equal(tonightWords(episode(null), 0, 3).line, "Free your mind.")
})

test("a Next episode's facts give its own runtime, never the show's usual one", () => {
	const show = card({ media_type: "show", release_year: 2008, runtime: 99 })
	const episode = { code: "S2 E4", name: "Down", runtime: 48 }
	assert.equal(pickFacts({ card: show, episode }), "2008 · Show · 48 min")
	assert.ok(!pickFacts({ card: show, episode }).includes("99"))
	// Where nothing else names the episode, its code too.
	assert.equal(pickFacts({ card: show, episode }, { code: true }), "2008 · Show · S2 E4 · 48 min")
	// An episode without a known runtime has none, not the show's.
	assert.equal(pickFacts({ card: show, episode: { ...episode, runtime: null } }), "2008 · Show")
})

test("a show to start gives its usual episode length; a movie its runtime", () => {
	assert.equal(
		pickFacts({ card: card({ media_type: "show", release_year: 2022, runtime: 30 }) }),
		"2022 · Show · 30 min episodes",
	)
	assert.equal(
		pickFacts({ card: card({ release_year: 2014, runtime: 169 }) }),
		"2014 · Movie · 2 h 49 min",
	)
	assert.equal(
		pickFacts({ card: card({ release_year: 2019, runtime: 45 }) }),
		"2019 · Movie · 45 min",
	)
	assert.equal(pickFacts({ card: card({ release_year: 1999 }) }), "1999 · Movie")
})
