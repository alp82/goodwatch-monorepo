// The reads of a guest's recommendations (recommendations.ts) against a mocked `fetch`.
import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"
import type { RecommendationsResponse, RollTitle } from "../../../domain/start-roll/roll.ts"
import { createRecommendationReads } from "./recommendations.ts"

const title = (id: number): RollTitle => ({
	media_type: "movie",
	tmdb_id: id,
	title: `Title ${id}`,
	release_year: 2001,
	poster_path: `/p${id}.jpg`,
	score: 77,
	href: `/movie/${id}`,
})

const realFetch = globalThis.fetch
let calls: string[] = []
/** Answers in order: a number is a status, a list the titles. The last answer repeats. */
function mockFetch(
	...answers: (number | RollTitle[] | RecommendationsResponse | { not: "a list" })[]
) {
	globalThis.fetch = (async (input: string | URL | Request) => {
		calls.push(String(input))
		const answer = answers.length > 1 ? answers.shift() : answers[0]
		if (typeof answer === "number") return new Response("{}", { status: answer })
		return Response.json(Array.isArray(answer) ? { titles: answer } : answer)
	}) as typeof fetch
}
const settle = () => new Promise((resolve) => setImmediate(resolve))

beforeEach(() => {
	calls = []
	mock.timers.enable({ apis: ["setTimeout"] })
})
afterEach(() => {
	mock.timers.reset()
	globalThis.fetch = realFetch
})

test("one loved title is read once, from the start page's own endpoint, and kept", async () => {
	mockFetch([title(10), title(11)])
	const prepared: string[] = []
	const reads = createRecommendationReads(async (ref, titles) => {
		prepared.push(`${ref}:${titles.length}`)
	})
	const [a, b] = await Promise.all([reads.read("movie:603"), reads.read("movie:603")])
	assert.equal(a, b)
	assert.deepEqual(
		a.map((t) => t.tmdb_id),
		[10, 11],
	)
	assert.equal(await reads.read("movie:603"), a)
	assert.deepEqual(calls, ["/api/start/recommendations?loved=movie%3A603&count=24"])
	assert.deepEqual(prepared, ["movie:603:2"])
	assert.equal(reads.known().get("movie:603"), a)
})

test("the recommendations show only once what they need is there, and its failure is nobody's", async () => {
	mockFetch([title(10)])
	let ready!: () => void
	const reads = createRecommendationReads(
		() =>
			new Promise<void>((resolve, reject) => {
				ready = () => reject(new Error("no posters"))
				void resolve
			}),
	)
	let done = false
	const read = reads.read("show:1").then((titles) => {
		done = true
		return titles
	})
	await settle()
	assert.equal(done, false)
	ready()
	assert.equal((await read).length, 1)
})

test("series metadata is available even when a loved movie has no suggestions", async () => {
	mockFetch({ titles: [], movieSeries: { "movie:11": 10 } })
	const reads = createRecommendationReads(async () => {})
	assert.deepEqual(await reads.read("movie:11"), [])
	assert.equal(reads.movieSeriesOf("movie:11"), 10)
	assert.equal(reads.movieSeriesOf("show:11"), undefined)
})

test("a failed read is tried once more", async () => {
	mockFetch(503, [title(10)])
	const reads = createRecommendationReads(async () => {})
	const read = reads.read("movie:1")
	await settle()
	mock.timers.tick(500)
	assert.equal((await read).length, 1)
	assert.equal(calls.length, 2)
})

test("a second failure rejects, and the next call asks again", async () => {
	mockFetch(500, 429, [title(10)])
	const reads = createRecommendationReads(async () => {})
	const read = reads.read("movie:1")
	await settle()
	mock.timers.tick(500)
	await assert.rejects(read)
	assert.equal(reads.known().has("movie:1"), false)
	assert.equal((await reads.read("movie:1")).length, 1)
	assert.equal(calls.length, 3)
})

test("a loved title that brings nothing is answered with none, and can be asked again", async () => {
	mockFetch([], [title(10)])
	let prepared = 0
	const reads = createRecommendationReads(async () => {
		prepared++
	})
	assert.deepEqual(await reads.read("movie:1"), [])
	assert.equal(prepared, 0)
	assert.equal(reads.known().has("movie:1"), false)
	assert.equal((await reads.read("movie:1")).length, 1)
})

test("an answer without a list of titles brings nothing", async () => {
	mockFetch({ not: "a list" })
	const reads = createRecommendationReads(async () => {})
	assert.deepEqual(await reads.read("movie:1"), [])
})
