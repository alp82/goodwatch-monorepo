// The start page's facts store (taste-facts.ts) against a mocked `fetch`.
import assert from "node:assert/strict"
import { afterEach, beforeEach, mock, test } from "node:test"
import {
	TASTE_FACTS,
	ensureTasteFacts,
	resetTasteFacts,
	subscribeTasteFacts,
	tasteFactsFailed,
	tasteFactsKnown,
	tasteFactsVersion,
} from "./taste-facts.ts"

const fact = (value: number) => ({ raw: [value], z: [0], tags: [] })
const realFetch = globalThis.fetch
let calls: string[] = []

/** Answers with facts for every asked title the catalog knows; the first `fail` requests answer 500, the next
    `loading` ones as a server whose catalog is still loading. */
function mockFetch({
	known = () => true,
	fail = 0,
	loading = 0,
}: { known?: (ref: string) => boolean; fail?: number; loading?: number } = {}) {
	let failures = fail
	let stillLoading = loading
	globalThis.fetch = (async (input: string | URL | Request) => {
		const url = String(input)
		calls.push(url)
		if (failures-- > 0) return new Response("no", { status: 500 })
		const ids = decodeURIComponent(url.split("ids=")[1] ?? "").split(",")
		// The server's catalog is still loading: it knows no title, and nothing may keep the answer.
		if (stillLoading-- > 0)
			return Response.json(
				{ traits: ["dark"], titles: {} },
				{ headers: { "Cache-Control": "private, no-store" } },
			)
		return Response.json({
			traits: ["dark"],
			titles: Object.fromEntries(ids.filter(known).map((id) => [id, fact(id.length)])),
		})
	}) as typeof fetch
}

beforeEach(() => {
	calls = []
	resetTasteFacts()
	mock.timers.enable({ apis: ["setTimeout"] })
})
afterEach(() => {
	mock.timers.reset()
	globalThis.fetch = realFetch
})

test("a title is asked for once, however many ask", async () => {
	mockFetch()
	await Promise.all([
		ensureTasteFacts(["movie:1", "movie:2"]),
		ensureTasteFacts(["movie:2", "movie:1"]),
	])
	await ensureTasteFacts(["movie:1"])
	assert.equal(calls.length, 1)
	assert.match(calls[0], /\/api\/start\/taste-facts\?ids=movie:1,movie:2$/)
	assert.deepEqual(TASTE_FACTS.traits, ["dark"])
	assert.ok(TASTE_FACTS.titles["movie:1"])
	assert.equal(tasteFactsKnown(["movie:1", "movie:2"]), true)
})

test("a title the catalog doesn't know counts as read and is not asked again", async () => {
	mockFetch({ known: (ref) => ref !== "show:9" })
	await ensureTasteFacts(["movie:1", "show:9"])
	assert.equal(TASTE_FACTS.titles["show:9"], undefined)
	assert.equal(tasteFactsKnown(["show:9"]), true)
	await ensureTasteFacts(["show:9"])
	assert.equal(calls.length, 1)
})

test("many titles are asked for in requests of a hundred", async () => {
	mockFetch()
	const refs = Array.from({ length: 230 }, (_, i) => `movie:${i + 1}`)
	await ensureTasteFacts(refs)
	assert.equal(calls.length, 3)
	assert.equal(tasteFactsKnown(refs), true)
})

test("a failed read is tried once more", async () => {
	mockFetch({ fail: 1 })
	const done = ensureTasteFacts(["movie:1"])
	await new Promise((resolve) => setImmediate(resolve))
	mock.timers.tick(500)
	await done
	assert.equal(calls.length, 2)
	assert.equal(tasteFactsFailed(["movie:1"]), false)
	assert.ok(TASTE_FACTS.titles["movie:1"])
})

test("a second failure rejects, says so, and the next call asks again", async () => {
	mockFetch({ fail: 2 })
	let version = 0
	const stop = subscribeTasteFacts(() => {
		version = tasteFactsVersion()
	})
	const done = ensureTasteFacts(["movie:1"])
	await new Promise((resolve) => setImmediate(resolve))
	mock.timers.tick(500)
	await assert.rejects(done)
	stop()
	assert.equal(tasteFactsFailed(["movie:1"]), true)
	assert.equal(tasteFactsKnown(["movie:1"]), false)
	assert.ok(version > 0)
	await ensureTasteFacts(["movie:1"])
	assert.equal(calls.length, 3)
	assert.equal(tasteFactsFailed(["movie:1"]), false)
})

test("while the server's catalog loads, a missing title is asked for again, not taken for unknown", async () => {
	mockFetch({ loading: 1 })
	const done = ensureTasteFacts(["movie:1"])
	await new Promise((resolve) => setImmediate(resolve))
	mock.timers.tick(500)
	await done
	assert.equal(calls.length, 2)
	assert.ok(TASTE_FACTS.titles["movie:1"])
})
