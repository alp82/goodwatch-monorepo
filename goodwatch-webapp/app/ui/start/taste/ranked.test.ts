// Which recommendations stand in the row (ranked.ts).
import assert from "node:assert/strict"
import { test } from "node:test"
import type { RollTitle, TitleRef } from "../../../domain/start-roll/roll.ts"
import { NO_RECOMMENDATIONS, type Ranked, rank } from "./ranked.ts"

const titles = new Map<number, RollTitle>()
/** The same object for the same id, as one read of a loved title's recommendations hands them out. */
const title = (id: number): RollTitle => {
	let made = titles.get(id)
	if (!made) {
		made = {
			media_type: "movie",
			tmdb_id: id,
			title: `Title ${id}`,
			release_year: 2000,
			poster_path: `/p${id}.jpg`,
			score: 70,
			href: `/movie/${id}`,
		}
		titles.set(id, made)
	}
	return made
}
const ref = (id: number): TitleRef => `movie:${id}`
const lists = (entries: Record<number, number[]>) =>
	new Map(Object.entries(entries).map(([loved, ids]) => [ref(Number(loved)), ids.map(title)]))
const ids = (ranked: Ranked) => ranked.map((rec) => rec.title.tmdb_id)
const none = () => [] as string[]
const NOTHING: ReadonlySet<TitleRef> = new Set()

test("nothing loved: no recommendations", () => {
	const before = rank(NO_RECOMMENDATIONS, 4, [ref(1)], lists({ 1: [10, 11] }), NOTHING, none)
	assert.deepEqual(ids(before), [10, 11])
	assert.equal(rank(before, 4, [], lists({ 1: [10, 11] }), NOTHING, none), NO_RECOMMENDATIONS)
})

test("loved, but nothing read yet: what is on show stays", () => {
	const before = rank(NO_RECOMMENDATIONS, 4, [ref(1)], lists({ 1: [10, 11] }), NOTHING, none)
	assert.equal(rank(before, 4, [ref(2)], lists({}), NOTHING, none), before)
})

test("the loved titles take turns, the newest first, each in its list's own order", () => {
	const ranked = rank(
		NO_RECOMMENDATIONS,
		5,
		[ref(1), ref(2)],
		lists({ 1: [10, 11, 12], 2: [20, 21, 22] }),
		NOTHING,
		none,
	)
	assert.deepEqual(ids(ranked), [20, 10, 21, 11, 22])
	assert.deepEqual(
		ranked.map((rec) => rec.from),
		[ref(2), ref(1), ref(2), ref(1), ref(2)],
	)
})

test("never a title of the results, a loved one, or one twice", () => {
	const ranked = rank(
		NO_RECOMMENDATIONS,
		6,
		[ref(1), ref(2)],
		lists({ 1: [2, 10, 30, 11], 2: [1, 10, 20, 30] }),
		new Set([ref(30)]),
		none,
	)
	assert.deepEqual(ids(ranked).sort(), [10, 11, 20])
})

test("a loved movie's series is excluded even from another title's suggestions", () => {
	const all = lists({ 1: [10, 11], 2: [20] })
	const series = new Map([
		[ref(2), 5],
		[ref(10), 5],
	])
	const movieSeriesOf = (ref: TitleRef) => series.get(ref)
	const before = rank(NO_RECOMMENDATIONS, 3, [ref(1)], all, NOTHING, none, movieSeriesOf)
	assert.deepEqual(ids(before), [10, 11])
	const withBoth = rank(before, 3, [ref(1), ref(2)], all, NOTHING, none, movieSeriesOf)
	assert.deepEqual(ids(withBoth), [11, 20])
	assert.deepEqual(ids(rank(withBoth, 3, [ref(1)], all, NOTHING, none, movieSeriesOf)), [11, 10])
})

test("a loved title's recommendations that share the most traits go first, and lead the row", () => {
	const shared: Record<string, string[]> = { [ref(12)]: ["dark", "witty"], [ref(11)]: ["dark"] }
	const ranked = rank(
		NO_RECOMMENDATIONS,
		2,
		[ref(1)],
		lists({ 1: [10, 11, 12] }),
		NOTHING,
		(r) => shared[r] ?? [],
	)
	assert.deepEqual(ids(ranked), [12, 11])
	assert.deepEqual(ranked[0].shared, ["dark", "witty"])
})

test("one extra shared trait beats a previous place in the row", () => {
	const before = rank(
		NO_RECOMMENDATIONS,
		2,
		[ref(1)],
		lists({ 1: [10, 11, 12, 13] }),
		NOTHING,
		none,
	)
	assert.deepEqual(ids(before), [10, 11])
	// A single trait is enough to displace an unrelated suggestion.
	const one: Record<string, string[]> = { [ref(12)]: ["dark"] }
	const closer = rank(
		before,
		2,
		[ref(1)],
		lists({ 1: [10, 11, 12, 13] }),
		NOTHING,
		(r) => one[r] ?? [],
	)
	assert.deepEqual(ids(closer), [12, 10])
	// 13 shares two: it takes a place, and leads.
	const two: Record<string, string[]> = { [ref(13)]: ["dark", "witty"] }
	const moved = rank(
		before,
		2,
		[ref(1)],
		lists({ 1: [10, 11, 12, 13] }),
		NOTHING,
		(r) => two[r] ?? [],
	)
	assert.deepEqual(ids(moved), [13, 10])
})

test("with equal shares, what stood further left before stays further left", () => {
	const before = rank(NO_RECOMMENDATIONS, 3, [ref(1)], lists({ 1: [10, 11, 12] }), NOTHING, none)
	const after = rank(
		before,
		4,
		[ref(1), ref(2)],
		lists({ 1: [10, 11, 12], 2: [20, 21] }),
		NOTHING,
		none,
	)
	// 10 and 11 keep their places; the newly loved title's first comes after what stood before.
	assert.deepEqual(ids(after).slice(0, 2), [10, 11])
	assert.ok(ids(after).includes(20))
})

test("new titles with equal shares stand in their list's order", () => {
	const ranked = rank(NO_RECOMMENDATIONS, 3, [ref(1)], lists({ 1: [12, 10, 11] }), NOTHING, none)
	assert.deepEqual(ids(ranked), [12, 10, 11])
})

test("the row holds `count` at most, and fewer when the lists run out", () => {
	const all = lists({ 1: [10, 11, 12], 2: [20] })
	assert.equal(rank(NO_RECOMMENDATIONS, 2, [ref(1), ref(2)], all, NOTHING, none).length, 2)
	assert.deepEqual(
		ids(rank(NO_RECOMMENDATIONS, 9, [ref(1), ref(2)], all, NOTHING, none)),
		[20, 10, 11, 12],
	)
})

test("a roll that puts a recommendation among the results takes it out of the row", () => {
	const all = lists({ 1: [10, 11, 12] })
	const before = rank(NO_RECOMMENDATIONS, 2, [ref(1)], all, NOTHING, none)
	const after = rank(before, 2, [ref(1)], all, new Set([ref(10)]), none)
	assert.deepEqual(ids(after), [11, 12])
})

test("nothing changed: the same row comes back, itself", () => {
	const all = lists({ 1: [10, 11, 12] })
	const before = rank(NO_RECOMMENDATIONS, 3, [ref(1)], all, NOTHING, none)
	assert.equal(rank(before, 3, [ref(1)], all, NOTHING, none), before)
})

test("swapping the third favorite changes the first three even with identical taste traits", () => {
	const common = Array.from({ length: 16 }, (_, i) => 10 + i)
	const all = lists({
		1: common,
		2: common,
		3: [10, 30, ...common.slice(1)],
		4: [10, 40, ...common.slice(1)],
	})
	const shared = (r: TitleRef) => (r === ref(30) || r === ref(40) ? [] : ["funny"])
	const before = rank([], 16, [ref(1), ref(2)], all, NOTHING, shared)
	for (const id of [3, 4]) {
		const loved = [ref(1), ref(2), ref(id)]
		const after = rank(before, 16, loved, all, NOTHING, shared)
		assert.deepEqual(ids(after).slice(0, 3), [...ids(before).slice(0, 2), id * 10])
		assert.equal(after[2].from, ref(id))
		assert.equal(new Set(ids(after)).size, 16)
		assert.equal(rank(after, 16, loved, all, NOTHING, shared), after)
	}
})

test("prefer a distinctive close match with more shared traits and respect exclusions", () => {
	const all = lists({ 1: [10, 11, 12], 2: [10, 20, 21, 22, 23, 24] })
	const shared = (r: TitleRef) => (r === ref(23) ? [] : ["funny"])
	const ranked = rank([], 2, [ref(1), ref(2)], all, new Set([ref(20), ref(21)]), shared, (r) =>
		r === ref(1) || r === ref(22) ? 5 : undefined,
	)
	assert.deepEqual(ids(ranked), [10, 24])
})

test("no forced change for overlapping top matches, missing reads, or a distant unique result", () => {
	const common = [10, 11, 12, 13, 14, 15, 16, 17]
	const all = lists({ 1: common, 2: [...common, 18], 3: [20] })
	const before = rank([], 3, [ref(1)], all, NOTHING, none)
	assert.deepEqual(ids(rank(before, 3, [ref(1), ref(2)], all, NOTHING, none)), ids(before))
	assert.deepEqual(ids(rank(before, 3, [ref(1), ref(2), ref(4)], all, NOTHING, none)), ids(before))
	assert.deepEqual(ids(rank(before, 0, [ref(1), ref(3)], all, NOTHING, none)), [])
})
