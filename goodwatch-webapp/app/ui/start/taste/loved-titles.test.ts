// The titles a guest loved on the start page (loved-titles.ts), with a progress store in memory.
import assert from "node:assert/strict"
import { test } from "node:test"
import type { RollTitle } from "../../../domain/start-roll/roll.ts"
import {
	LOVED_MAX,
	LOVED_SCORE,
	type LovedEntry,
	type LovedStore,
	createLovedTitles,
	parseLovedEntries,
} from "./loved-titles.ts"

const title = (id: number, media_type: "movie" | "show" = "movie"): RollTitle => ({
	media_type,
	tmdb_id: id,
	title: `Title ${id}`,
	release_year: 2000,
	poster_path: `/poster-${id}.jpg`,
	score: 80,
	href: `/${media_type}/${id}-title-${id}`,
})

type Score = number | undefined
const name = (t: { media_type: string; tmdb_id: number }) => `${t.media_type}:${t.tmdb_id}`

/** A progress store as a map of scores, refusing past `limit` scores (the guest's 20). */
function memoryStore(limit = 20, start: Record<string, number> = {}) {
	const scores = new Map(Object.entries(start))
	const store: LovedStore<Score> = {
		snapshot: (t) => scores.get(name(t)),
		love: (t) => {
			if (!scores.has(name(t)) && scores.size >= limit) return false
			scores.set(name(t), LOVED_SCORE)
			return true
		},
		restore: (t, before) => {
			if (before === undefined) scores.delete(name(t))
			else scores.set(name(t), before)
		},
		holds: (t) => scores.get(name(t)) === LOVED_SCORE,
	}
	return { store, scores }
}

const setup = (limit?: number, start?: Record<string, number>) => {
	const { store, scores } = memoryStore(limit, start)
	const changes: string[][] = []
	const loved = createLovedTitles<Score>({
		store,
		onChange: (titles) => changes.push(titles.map(name)),
	})
	const fan = () => loved.titles().map(name)
	return { loved, scores, changes, fan }
}

test("a loved title is saved as a 9, and tapping it again removes the score", () => {
	const { loved, scores, fan } = setup()
	assert.equal(loved.toggle(title(1)), "loved")
	assert.equal(scores.get("movie:1"), 9)
	assert.deepEqual(fan(), ["movie:1"])
	assert.equal(loved.isLoved(title(1)), true)
	assert.equal(loved.toggle(title(1)), "undone")
	assert.equal(scores.has("movie:1"), false)
	assert.deepEqual(fan(), [])
})

test("taking a title back puts back the score the guest had before", () => {
	const { loved, scores } = setup(20, { "show:5": 6 })
	loved.toggle(title(5, "show"))
	assert.equal(scores.get("show:5"), 9)
	loved.remove(title(5, "show"))
	assert.equal(scores.get("show:5"), 6)
})

test("removing a title that is not loved changes nothing", () => {
	const { loved, scores, changes } = setup(20, { "movie:7": 4 })
	loved.remove(title(7))
	assert.equal(scores.get("movie:7"), 4)
	assert.deepEqual(changes, [])
})

test("the fan holds five: a sixth lets the oldest leave it, and the oldest stays saved", () => {
	const { loved, scores, fan } = setup()
	for (let id = 1; id <= LOVED_MAX + 1; id++) assert.equal(loved.toggle(title(id)), "loved")
	assert.deepEqual(fan(), ["movie:2", "movie:3", "movie:4", "movie:5", "movie:6"])
	assert.equal(scores.get("movie:1"), 9)
	assert.equal(loved.isLoved(title(1)), false)
})

test("a title that left the fan can be loved again, and taking it back keeps its saved score", () => {
	const { loved, scores, fan } = setup()
	for (let id = 1; id <= LOVED_MAX + 1; id++) loved.toggle(title(id))
	assert.equal(loved.toggle(title(1)), "loved")
	assert.equal(fan()[LOVED_MAX - 1], "movie:1")
	loved.toggle(title(1))
	// What was there before this tap was its own 9.
	assert.equal(scores.get("movie:1"), 9)
})

test("a title the store refuses is not loved, and nothing changes", () => {
	const { loved, scores, fan, changes } = setup(2)
	loved.toggle(title(1))
	loved.toggle(title(2))
	const before = changes.length
	assert.equal(loved.toggle(title(3)), "refused")
	assert.equal(scores.has("movie:3"), false)
	assert.deepEqual(fan(), ["movie:1", "movie:2"])
	assert.equal(changes.length, before)
})

test("at the store's limit a title that already has a score can still be loved", () => {
	const { loved, scores } = setup(1, { "movie:1": 5 })
	assert.equal(loved.toggle(title(1)), "loved")
	assert.equal(scores.get("movie:1"), 9)
})

test("every change is told, with the fan as it stands", () => {
	const { loved, changes } = setup()
	loved.toggle(title(1))
	loved.toggle(title(2, "show"))
	loved.toggle(title(1))
	assert.deepEqual(changes, [["movie:1"], ["movie:1", "show:2"], ["show:2"]])
})

test("the session's entries bring the fan back, with what to put back on undo", () => {
	const first = setup(20, { "movie:1": 7 })
	first.loved.toggle(title(1))
	first.loved.toggle(title(2))
	const kept = JSON.parse(JSON.stringify(first.loved.entries())) as LovedEntry<Score>[]

	// A reload: the store has the scores, the page starts empty.
	const { store, scores } = memoryStore(20, Object.fromEntries(first.scores))
	const again = createLovedTitles<Score>({ store, onChange: () => {} })
	again.restore(kept)
	assert.deepEqual(again.titles().map(name), ["movie:1", "movie:2"])
	again.remove(title(1))
	assert.equal(scores.get("movie:1"), 7)
	again.remove(title(2))
	assert.equal(scores.has("movie:2"), false)
})

test("a title the store no longer holds as loved is not restored", () => {
	const { store } = memoryStore(20, { "movie:1": 9, "movie:2": 3 })
	const loved = createLovedTitles<Score>({ store, onChange: () => {} })
	loved.restore([
		{ title: title(1), before: undefined },
		{ title: title(2), before: undefined },
		{ title: title(3), before: undefined },
		{ title: title(1), before: undefined },
	])
	assert.deepEqual(loved.titles().map(name), ["movie:1"])
})

test("stored text that is not a list of entries gives none, and never throws", () => {
	const isScore = (value: unknown): value is Score =>
		value === undefined || typeof value === "number"
	assert.deepEqual(parseLovedEntries(null, isScore), [])
	assert.deepEqual(parseLovedEntries("", isScore), [])
	assert.deepEqual(parseLovedEntries("{", isScore), [])
	assert.deepEqual(parseLovedEntries('{"a":1}', isScore), [])
	const good = { title: title(1), before: 4 }
	const parsed = parseLovedEntries(
		JSON.stringify([
			good,
			null,
			{ title: { ...title(2), media_type: "person" }, before: 1 },
			{ title: { ...title(3), tmdb_id: 0 }, before: 1 },
			{ title: { ...title(4), poster_path: null }, before: 1 },
			{ title: title(5), before: "x" },
		]),
		isScore,
	)
	assert.deepEqual(parsed, [good])
})
