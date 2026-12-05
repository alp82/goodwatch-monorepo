// Your shows' and Popular now's parts (member-data.ts): which show goes in which part, the line each part says, how
// Your shows takes its sixteen from a deal, and how Popular now fills its ranking with the week's trending titles.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"
import type { MyShowsRow } from "~/server/my-shows.server"

const {
	MEMBER_DEAL_SIZE,
	newSinceLastWatch,
	newsLine,
	popularTitles,
	showPicks,
	showPool,
	trendingFill,
	trendingLine,
	yourShows,
} = await import("./member-data.ts")
const { card, seeded } = await import("./member-fixtures.test-support.ts")

const at = (day: string) => Date.parse(`${day}T20:00:00Z`)
const show = (id: number) => 2e12 + id
const movie = (id: number) => 1e12 + id

/** A show row: its group's kind, its last watch, and its Next episode (season, number, air date). */
const row = (
	id: number,
	kind: MyShowsRow["kind"],
	lastWatch: string | null,
	next: [number, number, string | null] | null,
	left = 1,
) =>
	({
		id,
		kind,
		left,
		lastActivityAt: lastWatch ? at(lastWatch) : null,
		activeAt: lastWatch ? at(lastWatch) : null,
		next: next
			? { season: next[0], number: next[1], name: null, airDate: next[2], runtime: null }
			: null,
	}) as unknown as MyShowsRow

test("a show's news: a new season, a new episode, or how many are new without the episode", () => {
	assert.equal(newsLine(row(1, "seenNew", null, [3, 1, "2026-12-01"])), "New season · S3 E1")
	assert.equal(newsLine(row(1, "seenNew", null, [3, 5, "2026-12-01"])), "New · S3 E5")
	// The first season's first episode isn't a new season.
	assert.equal(newsLine(row(1, "next", null, [1, 1, "2026-12-01"])), "New · S1 E1")
	assert.equal(newsLine(row(1, "seenNew", null, null, 1)), "1 new episode")
	assert.equal(newsLine(row(1, "seenNew", null, null, 4)), "4 new episodes")
	// Display numbers win, as everywhere a code is shown.
	const shown = row(1, "seenNew", null, [7, 1, "2026-12-01"])
	shown.next = { ...shown.next!, displaySeason: 2, displayNumber: 4 }
	assert.equal(newsLine(shown), "New · S2 E4")
})

test("new since the last watch: the Next episode aired after the day of the last watch", () => {
	assert.ok(newSinceLastWatch(row(1, "next", "2026-06-01", [2, 1, "2026-11-20"])))
	// The same day (UTC) the member watched isn't after it; nor is an episode they left behind.
	assert.ok(!newSinceLastWatch(row(1, "next", "2026-11-20", [2, 1, "2026-11-20"])))
	assert.ok(!newSinceLastWatch(row(1, "next", "2026-06-01", [1, 4, "2025-03-01"])))
	// Without a date for the watch or the episode, nothing is said to be new.
	assert.ok(!newSinceLastWatch(row(1, "next", null, [2, 1, "2026-11-20"])))
	assert.ok(!newSinceLastWatch(row(1, "next", "2026-06-01", null)))
	assert.ok(!newSinceLastWatch(row(1, "next", "2026-06-01", [2, 1, null])))
})

test("Your shows' parts: in progress (the one watched most recently first), the news freshest first, the rest of Pick up", () => {
	const picks = showPicks({
		continue: [
			// Continue puts the freshest Next episode first; the show watched most recently leads Your shows.
			row(8, "next", "2026-11-02", [3, 2, "2026-11-25"]),
			row(1, "next", "2026-12-03", [1, 3, "2026-11-01"]),
			row(2, "seenNew", "2026-01-01", [4, 1, "2026-11-28"]),
			row(3, "next", "2026-11-30", null),
			row(4, "seenNew", "2026-01-01", [2, 6, "2026-12-02"]),
		],
		pickUp: [
			// Left in June; a new episode since.
			row(5, "next", "2026-06-01", [2, 3, "2026-10-10"]),
			// Left in June with episodes from before.
			row(6, "next", "2026-06-01", [1, 2, "2025-01-01"]),
			// No Next episode read.
			row(7, "next", "2026-05-01", null),
			// Listed twice: once.
			row(1, "next", "2026-12-03", [1, 3, "2026-11-01"]),
		],
	})
	assert.deepEqual(
		picks.map((pick) => [pick.id, pick.part, pick.line, !!pick.latest]),
		[
			[1, "watching", "S1 E3", true],
			[8, "watching", "S3 E2", false],
			[3, "watching", null, false],
			[4, "new", "New · S2 E6", false],
			[2, "new", "New season · S4 E1", false],
			[5, "new", "New · S2 E3", false],
			[6, "pickUp", "S1 E2", false],
			[7, "pickUp", null, false],
		],
	)
})

test("Your shows' pool: every part, then the Wishlist shows not started, each show once", () => {
	const picks = [
		{ id: 1, part: "watching" as const, line: "S1 E3", latest: true as const },
		{ id: 2, part: "new" as const, line: "New season · S2 E1" },
		{ id: 3, part: "pickUp" as const, line: null },
	]
	assert.deepEqual(
		showPool(picks, [3, 10, 11]).map((pick) => [pick.id, pick.part, pick.line]),
		[
			[1, "watching", "S1 E3"],
			[2, "new", "New season · S2 E1"],
			[3, "pickUp", null],
			// 3 again is left out.
			[10, "wishlist", "On your Wishlist"],
			[11, "wishlist", "On your Wishlist"],
		],
	)
	assert.deepEqual(showPool([], []), [])
})

test("Your shows takes sixteen of a deal's order with a card, the latest first and the rest in a new order", () => {
	const order = [
		{ id: 1, part: "watching" as const, line: "S1 E3", latest: true as const },
		{ id: 2, part: "new" as const, line: "New season · S2 E1" },
		{ id: 11, part: "wishlist" as const, line: "On your Wishlist" },
		...Array.from({ length: 30 }, (_, i) => ({
			id: 100 + i,
			part: "wishlist" as const,
			line: "On your Wishlist",
		})),
	]
	const cards = new Map(
		[1, 2, ...Array.from({ length: 30 }, (_, i) => 100 + i)].map((id) => [
			show(id),
			card("show", id),
		]),
	)
	const shows = yourShows(order, cards, seeded(3))
	assert.equal(shows.length, MEMBER_DEAL_SIZE)
	assert.deepEqual(
		[shows[0].card.tmdb_id, shows[0].part, shows[0].line, shows[0].latest],
		[1, "watching", "S1 E3", true],
	)
	// 11 has no card: the next one takes its place. The sixteen are the order's first fifteen with a card after the latest.
	const ids = shows.map((s) => s.card.tmdb_id)
	assert.deepEqual(
		[...ids].sort((a, b) => a - b),
		[1, 2, ...Array.from({ length: 14 }, (_, i) => 100 + i)],
	)
	assert.notDeepEqual(ids.slice(1), [2, ...Array.from({ length: 14 }, (_, i) => 100 + i)])
	assert.equal(shows.find((s) => s.card.tmdb_id === 2)?.line, "New season · S2 E1")
	assert.ok(shows.slice(1).every((s) => !s.latest))
	// Without a card for the latest, no show is kept first.
	const without = new Map([...cards].filter(([key]) => key !== show(1)))
	assert.ok(yourShows(order, without, seeded(4)).every((s) => !s.latest))
})

test("Popular now: the ranking with its places, then trending titles not in it that fit, with where they trend", () => {
	const ranking = [
		{ mediaType: "movie" as const, tmdbId: 1, rank: 1, why: "New trailer · today" },
		{ mediaType: "show" as const, tmdbId: 2, rank: 2, why: "Season 2 · 3 Dec" },
	]
	const trending = [show(2), movie(3), movie(4), show(5), movie(3)]
	const fill = trendingFill(ranking, trending, (key) => key !== movie(4))
	assert.deepEqual(fill, [movie(3), show(5)])
	const netflix = { id: 8, name: "Netflix", logo_path: "/n.jpg" }
	const other = { id: 337, name: "Disney Plus", logo_path: "/d.jpg" }
	const cards = new Map([
		[movie(1), card("movie", 1)],
		[show(2), card("show", 2)],
		[movie(3), card("movie", 3, { services: [netflix] })],
		[show(5), card("show", 5, { services: [other] })],
	])
	assert.deepEqual(
		popularTitles(ranking, fill, cards, new Set([8, 9])).map((t) => [t.card.key, t.rank, t.line]),
		[
			[movie(1), 1, "New trailer · today"],
			[show(2), 2, "Season 2 · 3 Dec"],
			[movie(3), null, "Trending this week on Netflix"],
			// Carried only by a service the member doesn't have (or availability still loading): no service named.
			[show(5), null, "Trending this week"],
		],
	)
	assert.equal(trendingLine({ services: null }, new Set([8])), "Trending this week")
	// Sixteen at most, the ranking first.
	const many = Array.from({ length: 30 }, (_, i) => movie(100 + i))
	const all = new Map([...cards, ...many.map((key) => [key, card("movie", key - 1e12)] as const)])
	const titles = popularTitles(ranking, many, all, new Set())
	assert.equal(titles.length, MEMBER_DEAL_SIZE)
	assert.deepEqual(
		titles.slice(0, 3).map((t) => t.rank),
		[1, 2, null],
	)
})
