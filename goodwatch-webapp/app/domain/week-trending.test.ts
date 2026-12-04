// The week's trending titles (week-trending.ts): points per day by rank, movies and shows together, a steady order.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../server/title-filter/test-alias.ts"

const { TRENDING_DAYS, trendingSince, weekTrending } = await import("./week-trending.ts")

test("a title high all week leads one that was first for a day; shows are TMDB's tv", () => {
	const rows = [
		// Second every day of the week.
		...Array.from({ length: TRENDING_DAYS }, () => ({ kind: "tv", tmdb_id: 1, rank: 2 })),
		// First on one day.
		{ kind: "movie", tmdb_id: 2, rank: 1 },
		// Tenth on three days.
		...Array.from({ length: 3 }, () => ({ kind: "movie", tmdb_id: 3, rank: 10 })),
	]
	assert.deepEqual(weekTrending(rows), [2e12 + 1, 1e12 + 3, 1e12 + 2])
})

test("equal points: the lower key first; a rank past the depth still counts a little; bad rows are left out", () => {
	assert.deepEqual(
		weekTrending([
			{ kind: "tv", tmdb_id: 5, rank: 4 },
			{ kind: "movie", tmdb_id: 9, rank: 4 },
			{ kind: "movie", tmdb_id: 8, rank: 250 },
			{ kind: "movie", tmdb_id: Number.NaN, rank: 1 },
		]),
		[1e12 + 9, 2e12 + 5, 1e12 + 8],
	)
	assert.deepEqual(weekTrending([]), [])
})

test("the week starts six days before today (UTC)", () => {
	assert.equal(trendingSince(Date.parse("2026-12-05T10:00:00Z")), "2026-11-29")
	assert.equal(trendingSince(Date.parse("2026-12-05T23:59:00Z")), "2026-11-29")
})
