// The Community cards: the week's score columns, the newest ratings, and Find's pair (faces only), each with the thin
// week's fallback to the page's pitch.
import "react"
import "../title-filter/test-alias.ts"
import assert from "node:assert/strict"
import { test } from "node:test"
import type { ActivityItem } from "../../domain/activity.ts"
import type { Face, RainCard } from "../community/overview.ts"
import type { CommunityCardDeps, CommunityRow } from "./community-content.server.ts"

const { communityCardContent, sameScorePair, MIN_COLUMNS, MIN_SAME } =
	await import("./community-content.server.ts")

// Saturday, December 19, 2026; the last seven days start on Sunday, December 13.
const NOW = Date.UTC(2026, 11, 19, 12)
const WEEK = Date.UTC(2026, 11, 13)

const face = (handle: string, photo = false): Face => ({
	handle,
	avatar: { url: photo ? `/api/avatar/${handle}?v=1` : null, color: "violet" },
})
const card = (score: number, n: number): RainCard => ({
	title: `Title ${score}-${n}`,
	href: `/movie/${score * 100 + n}`,
	poster: `/p${score}-${n}.jpg`,
	score,
	...face(`m${n}`),
})
/** The week with `posters` posters in each of the given score columns. */
const week = (columns: number[], posters = 4) => ({
	scores: Array.from({ length: 10 }, (_, i) => (i + 1) * 11),
	rain: Array.from({ length: 10 }, (_, i) =>
		columns.includes(i + 1) ? Array.from({ length: posters }, (_, n) => card(i + 1, n)) : [],
	),
})
const item = (href: string, score: number | null, title = href): ActivityItem => ({
	title,
	href,
	poster: null,
	score,
})
const rated = (who: Face, items: ActivityItem[], at = NOW): CommunityRow => ({
	...who,
	kind: "rated",
	at,
	items,
})
const deps = (over: Partial<CommunityCardDeps> = {}): CommunityCardDeps => ({
	now: NOW,
	week: async () => week([10, 9, 8, 7, 6, 5]),
	feed: async () => [],
	publicWeek: async () => [],
	picture: async (f) => ({ avatar: f.avatar?.url ? "data:photo" : null, colors: ["a", "b", "c"] }),
	...over,
})

test("/community draws the scores 10 down to 5, each with its count and its first three posters", async () => {
	const content = await communityCardContent("overview", deps())
	assert.equal(content.page, "overview")
	if (content.page !== "overview") return
	assert.deepEqual(
		content.columns.map((c) => [c.score, c.count]),
		[
			[10, 110],
			[9, 99],
			[8, 88],
			[7, 77],
			[6, 66],
			[5, 55],
		],
	)
	assert.deepEqual(
		content.columns[0].posters.map((p) => p.src),
		[
			"https://image.tmdb.org/t/p/w185/p10-0.jpg",
			"https://image.tmdb.org/t/p/w185/p10-1.jpg",
			"https://image.tmdb.org/t/p/w185/p10-2.jpg",
		],
	)
})

test("a thin week (early Monday) gives no columns, so the card shows the page's pitch instead", async () => {
	const enough = Array.from({ length: MIN_COLUMNS }, (_, i) => 10 - i)
	const full = await communityCardContent("overview", deps({ week: async () => week(enough, 1) }))
	assert.ok(full.page === "overview" && full.columns.length === 6)
	const thin = await communityCardContent(
		"overview",
		deps({ week: async () => week(enough.slice(1), 1) }),
	)
	assert.deepEqual(thin, { kind: "community", page: "overview", columns: [] })
	// Low scores don't count toward the columns the card shows.
	const low = await communityCardContent("overview", deps({ week: async () => week([1, 2, 3, 4]) }))
	assert.ok(low.page === "overview" && low.columns.length === 0)
})

test("Activity lists the five newest scored ratings, one per member", async () => {
	const feed = [
		rated(face("ana", true), [item("/movie/1", 9, "Se7en")]),
		rated(face("ana"), [item("/movie/2", 4)]),
		{ ...rated(face("bo"), [item("/movie/3", null)]), kind: "finished" as const },
		rated(face("bo"), [item("/movie/4", null), item("/movie/5", 7, "Dune")]),
		rated(face("cy"), [item("/movie/6", 10)]),
		rated(face("di"), [item("/movie/7", 5)]),
		rated(face("ed"), [item("/movie/8", 8)]),
		rated(face("fy"), [item("/movie/9", 6)]),
	]
	const content = await communityCardContent("activity", deps({ feed: async () => feed }))
	assert.ok(content.page === "activity")
	assert.deepEqual(
		content.lines.map((l) => [l.handle, l.score, l.title]),
		[
			["ana", 9, "Se7en"],
			["bo", 7, "Dune"],
			["cy", 10, "/movie/6"],
			["di", 5, "/movie/7"],
			["ed", 8, "/movie/8"],
		],
	)
	assert.deepEqual(content.lines[0].face, {
		initial: "A",
		avatar: "data:photo",
		colors: ["a", "b", "c"],
	})
	assert.equal(content.lines[1].face.avatar, null)
})

test("Activity with fewer than three ratings shows the pitch", async () => {
	const feed = [rated(face("ana"), [item("/movie/1", 9)]), rated(face("bo"), [item("/movie/2", 8)])]
	const content = await communityCardContent("activity", deps({ feed: async () => feed }))
	assert.deepEqual(content, { kind: "community", page: "activity", lines: [] })
})

const titles = (n: number, score = 8, from = 0) =>
	Array.from({ length: n }, (_, i) => item(`/movie/${from + i}`, score))

test("Find's pair is the two members with the same score on the most titles this week, faces only", async () => {
	const rows = [
		rated(face("zoe", true), titles(5)),
		rated(face("amy"), titles(5)),
		rated(face("bob"), [...titles(3), item("/movie/3", 2), item("/movie/4", 2)]),
		// Agreement from before the last seven days doesn't count.
		rated(face("bob"), titles(5, 8, 10), WEEK - 1),
		rated(face("amy"), titles(5, 8, 10), WEEK - 1),
	]
	const content = await communityCardContent("find", deps({ publicWeek: async () => rows }))
	assert.ok(content.page === "find" && content.pair)
	assert.equal(content.pair.same, 5)
	assert.deepEqual(
		content.pair.faces.map((f) => f.initial),
		["A", "Z"],
	)
	assert.deepEqual(
		content.pair.faces.map((f) => f.avatar),
		[null, "data:photo"],
	)
	// No handle reaches the Find card.
	const text = JSON.stringify(content)
	for (const handle of ["zoe", "amy", "bob"]) assert.ok(!text.includes(handle), handle)
})

test("a tie goes to the pair with more photos, then to handle order", () => {
	const rows = [
		rated(face("amy"), titles(4)),
		rated(face("bob"), titles(4)),
		rated(face("cat", true), titles(4)),
	]
	const best = sameScorePair(rows, WEEK)
	assert.deepEqual([best?.a.handle, best?.b.handle], ["amy", "cat"])
	const plain = sameScorePair(
		rows.map((r) => ({ ...r, avatar: null })),
		WEEK,
	)
	assert.deepEqual([plain?.a.handle, plain?.b.handle], ["amy", "bob"])
})

test("without a pair that agrees on enough titles, Find shows its pitch alone", async () => {
	const rows = [rated(face("amy"), titles(MIN_SAME - 1)), rated(face("bob"), titles(MIN_SAME - 1))]
	const content = await communityCardContent("find", deps({ publicWeek: async () => rows }))
	assert.deepEqual(content, { kind: "community", page: "find", pair: null })
})

test("data that can't be loaded throws, so no card is stored in its place", async () => {
	const fail = async () => {
		throw new Error("down")
	}
	await assert.rejects(communityCardContent("overview", deps({ week: fail })))
	await assert.rejects(communityCardContent("activity", deps({ feed: fail })))
	await assert.rejects(communityCardContent("find", deps({ publicWeek: fail })))
})
