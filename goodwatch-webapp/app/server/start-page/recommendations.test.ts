// What one loved title brings (recommendations.ts), against fake reads: the recommender first under its budget, the
// stand-in when it fails or is slow, what is left out, and what is kept.
import assert from "node:assert/strict"
import { test } from "node:test"
import type { RollTitle, TitleRef } from "../../domain/start-roll/roll.ts"
import type { LovedTitle, RecommendationReads } from "./recommendations.ts"

const { DEFAULT_RECOMMENDATIONS, MAX_RECOMMENDATIONS, createRecommendations } =
	await import("./recommendations.ts")

const movie = (tmdb_id: number): LovedTitle => ({ media_type: "movie", tmdb_id })
const NAMES: Record<number, string> = {
	11: "Star Wars",
	1891: "Star Wars: The Empire Strikes Back",
	1892: "Return of the Jedi",
	603: "The Matrix",
	604: "The Matrix Reloaded",
	605: "The Matrix: Revolutions",
	700: "The Matrimony",
}
const shownTitle = (title: LovedTitle): RollTitle => ({
	...title,
	title: NAMES[title.tmdb_id] ?? `Title ${title.tmdb_id}`,
	release_year: 2000,
	// 13 stands for a title without a poster.
	poster_path: title.tmdb_id === 13 ? "" : `/p${title.tmdb_id}.jpg`,
	score: 80,
	href: `/movie/${title.tmdb_id}`,
})
const stem = (title: string) => title.toLowerCase().split(":")[0]

function setup(
	over: Partial<RecommendationReads> = {},
	options: Parameters<typeof createRecommendations>[1] = {},
) {
	const asked = { recommend: 0, standIn: 0, titles: 0 }
	let clock = 1_000_000
	const reads: RecommendationReads = {
		recommend: async () => {
			asked.recommend++
			return [100, 101, 102, 103, 104].map(movie)
		},
		standIn: () => {
			asked.standIn++
			return [200, 201, 202].map(movie)
		},
		titles: async (refs: readonly TitleRef[]) => {
			asked.titles++
			return new Map(
				refs.flatMap((ref) => {
					const id = Number(ref.split(":")[1])
					// 404 stands for a title the catalog doesn't know.
					return id === 404 ? [] : [[ref, shownTitle(movie(id))] as const]
				}),
			)
		},
		franchiseOf: stem,
		movieSeries: async () => ({}),
		...over,
	}
	const recommendations = createRecommendations(reads, {
		now: () => clock,
		budgetMs: 20,
		...options,
	})
	return {
		asked,
		load: recommendations.load,
		advance(ms: number) {
			clock += ms
		},
	}
}
const ids = (titles: RollTitle[]) => titles.map((title) => title.tmdb_id)
const failing = async (): Promise<LovedTitle[]> => {
	throw new Error("connect ECONNREFUSED")
}

test("the recommender's titles, the closest first", async () => {
	const { load, asked } = setup()
	const answer = await load({ loved: "movie:603" })
	assert.equal(answer.source, "recommender")
	assert.deepEqual(ids(answer.titles), [100, 101, 102, 103, 104])
	assert.deepEqual(answer.titles[0], shownTitle(movie(100)))
	assert.deepEqual(asked, { recommend: 1, standIn: 0, titles: 1 })
})

test("never the loved title, a title without a poster, an unknown one, or two of a franchise", async () => {
	const { load } = setup({
		recommend: async () => [603, 11, 13, 404, 1891, 100, 100, 101].map(movie),
	})
	assert.deepEqual(ids((await load({ loved: "movie:603" })).titles), [11, 100, 101])
})

test("the loved title's own franchise says nothing about a taste: left out", async () => {
	const { load } = setup({ recommend: async () => [604, 100, 605, 700, 101].map(movie) })
	assert.deepEqual(ids((await load({ loved: "movie:603" })).titles), [100, 700, 101])
	// A show of the same name is another thing.
	const show = setup({ recommend: async () => [604, 100, 101].map(movie) })
	assert.deepEqual(ids((await show.load({ loved: "show:603" })).titles), [604, 100, 101])
})

test("the catalog's movie series applies to the recommender and its fallback", async (t) => {
	t.mock.method(console, "error", () => {})
	const candidates = [1892, 100, 101, 102].map(movie)
	for (const source of ["recommender", "snapshot"]) {
		const { load } = setup({
			recommend: source === "recommender" ? async () => candidates : failing,
			standIn: () => candidates,
			movieSeries: async () => ({ "movie:11": 10, "movie:1892": 10, "movie:100": 5 }),
		})
		const answer = await load({ loved: "movie:11" })
		assert.equal(answer.source, source)
		assert.deepEqual(ids(answer.titles), [100, 101, 102])
		assert.deepEqual(answer.movieSeries, { "movie:11": 10, "movie:100": 5 })
	}
})

test("no match percentage on the wire: a title is what a roll's title is", async () => {
	const { load } = setup()
	const [first] = (await load({ loved: "movie:603" })).titles
	assert.deepEqual(Object.keys(first).sort(), [
		"href",
		"media_type",
		"poster_path",
		"release_year",
		"score",
		"title",
		"tmdb_id",
	])
})

test("count is bounded; without one the default", async () => {
	const many = Array.from({ length: 80 }, (_, i) => movie(1000 + i))
	const { load } = setup({ recommend: async () => many })
	assert.equal((await load({ loved: "movie:603" })).titles.length, DEFAULT_RECOMMENDATIONS)
	assert.equal((await load({ loved: "movie:603", count: 5 })).titles.length, 5)
	assert.equal((await load({ loved: "movie:603", count: 999 })).titles.length, MAX_RECOMMENDATIONS)
	assert.equal((await load({ loved: "movie:603", count: -3 })).titles.length, 1)
	assert.equal(
		(await load({ loved: "movie:603", count: Number.NaN })).titles.length,
		DEFAULT_RECOMMENDATIONS,
	)
})

test("what names no title answers nothing and asks nothing", async () => {
	const { load, asked } = setup()
	for (const loved of ["", "movie:0", "film:603", "movie:603,movie:604", "603"])
		assert.deepEqual(await load({ loved }), { titles: [], source: "none" })
	assert.deepEqual(asked, { recommend: 0, standIn: 0, titles: 0 })
})

test("one answer per loved title is kept: asked once, whoever asks, with any count", async () => {
	const { load, asked } = setup()
	const [a, b] = await Promise.all([
		load({ loved: "movie:603" }),
		load({ loved: "movie:603", count: 2 }),
	])
	await load({ loved: "movie:603", count: 4 })
	assert.equal(asked.recommend, 1)
	assert.equal(a.titles.length, 5)
	assert.equal(b.titles.length, 2)
	await load({ loved: "show:1396" })
	assert.equal(asked.recommend, 2)
})

test("a kept answer is read again after a while", async () => {
	const { load, asked, advance } = setup({}, { keepMs: 1000 })
	await load({ loved: "movie:603" })
	advance(999)
	await load({ loved: "movie:603" })
	assert.equal(asked.recommend, 1)
	advance(2)
	await load({ loved: "movie:603" })
	assert.equal(asked.recommend, 2)
})

test("the answers kept are bounded: the oldest goes", async () => {
	const { load, asked } = setup({}, { kept: 2 })
	await load({ loved: "movie:1" })
	await load({ loved: "movie:2" })
	await load({ loved: "movie:3" })
	await load({ loved: "movie:2" })
	await load({ loved: "movie:3" })
	assert.equal(asked.recommend, 3)
	await load({ loved: "movie:1" })
	assert.equal(asked.recommend, 4)
})

test("the recommender fails: the stand-in answers, and the recommender rests", async (t) => {
	t.mock.method(console, "error", () => {})
	let calls = 0
	const { load, asked, advance } = setup(
		{
			recommend: async () => {
				calls++
				return failing()
			},
		},
		{ restMs: 60_000, standInKeepMs: 1000 },
	)
	const answer = await load({ loved: "movie:603" })
	assert.equal(answer.source, "snapshot")
	assert.deepEqual(ids(answer.titles), [200, 201, 202])
	// Another loved title while it rests: the stand-in at once, the recommender isn't asked.
	assert.equal((await load({ loved: "movie:9604" })).source, "snapshot")
	assert.equal(calls, 1)
	assert.equal(asked.standIn, 2)
	// After the rest (and the stand-in's short keep) it is asked again.
	advance(60_001)
	await load({ loved: "movie:603" })
	assert.equal(calls, 2)
})

test("the recommender is slow: the stand-in answers within the budget, and the late answer is kept for the next ask", async (t) => {
	t.mock.method(console, "error", () => {})
	let release: (found: LovedTitle[]) => void = () => {}
	const slow = new Promise<LovedTitle[]>((resolve) => {
		release = resolve
	})
	const { load, asked } = setup({ recommend: () => slow }, { budgetMs: 10 })
	const started = performance.now()
	const answer = await load({ loved: "movie:603" })
	assert.ok(performance.now() - started < 500)
	assert.equal(answer.source, "snapshot")
	release([100, 101, 102].map(movie))
	await slow
	await new Promise((resolve) => setTimeout(resolve, 5))
	const next = await load({ loved: "movie:603" })
	assert.equal(next.source, "recommender")
	assert.deepEqual(ids(next.titles), [100, 101, 102])
	assert.equal(asked.standIn, 1)
})

test("too few from the recommender for one title: the stand-in answers, nothing rests", async () => {
	let calls = 0
	const { load } = setup({
		recommend: async (loved) => {
			calls++
			return loved.tmdb_id === 603 ? [100].map(movie) : [100, 101, 102].map(movie)
		},
	})
	assert.equal((await load({ loved: "movie:603" })).source, "snapshot")
	assert.equal((await load({ loved: "movie:9604" })).source, "recommender")
	assert.equal(calls, 2)
})

test("nothing answers: an empty list, quietly, and it isn't kept", async (t) => {
	t.mock.method(console, "error", () => {})
	const { load, asked } = setup({
		recommend: failing,
		standIn: () => {
			asked.standIn++
			return []
		},
	})
	assert.deepEqual(await load({ loved: "movie:603" }), { titles: [], source: "none" })
	assert.deepEqual(await load({ loved: "movie:603" }), { titles: [], source: "none" })
	assert.equal(asked.standIn, 2)
})

test("a stand-in that throws, or cards that can't be read, never fail the answer", async (t) => {
	t.mock.method(console, "error", () => {})
	const broken = setup({
		recommend: failing,
		standIn: () => {
			throw new Error("no snapshot")
		},
	})
	assert.deepEqual(await broken.load({ loved: "movie:603" }), { titles: [], source: "none" })
	const noCards = setup({
		titles: async () => {
			throw new Error("crate down")
		},
	})
	assert.deepEqual(await noCards.load({ loved: "movie:603" }), { titles: [], source: "none" })
})
