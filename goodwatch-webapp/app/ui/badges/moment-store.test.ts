// The earned banners' store (badge spec, The earned moment): when the page asks for a score's badge steps, and where
// the answer shows.
import test from "node:test"
import assert from "node:assert/strict"

const timers: { run: () => void; ms: number }[] = []
const asked: string[] = []
let answer: { steps: { key: string }[]; pending: boolean } = { steps: [], pending: false }
const location = { pathname: "/discover" }
Object.assign(globalThis, {
	window: {
		location,
		setTimeout: (run: () => void, ms: number) => timers.push({ run, ms }),
	},
	fetch: async (url: string) => {
		asked.push(url)
		return { ok: true, json: async () => answer }
	},
})
const store = await import("./moment-store.ts")
const banners = () => store.currentBanners()

async function runTimers() {
	for (const timer of timers.splice(0)) timer.run()
	await new Promise((resolve) => setImmediate(resolve))
}

test("several scores in one minute ask once, from the earliest score", async () => {
	const minute = Date.UTC(2026, 11, 13, 12, 0)
	store.expectMoment(minute + 5_000, 57_000)
	store.expectMoment(minute + 20_000, 42_000)
	store.expectMoment(minute + 59_000, 3_000)
	assert.equal(timers.length, 1)
	await runTimers()
	assert.deepEqual(asked.splice(0), [`/api/badges/moment?since=${minute + 5_000}`])
	// The next minute asks again.
	store.expectMoment(minute + 61_000, 61_000)
	assert.equal(timers.length, 1)
	await runTimers()
	assert.deepEqual(asked.splice(0), [`/api/badges/moment?since=${minute + 61_000}`])
})

test("a step answered after the member moved on shows on the page they are on now", async () => {
	location.pathname = "/movie/603-the-matrix"
	store.expectMoment(Date.UTC(2026, 11, 13, 13, 0, 10), 52_000)
	location.pathname = "/discover"
	answer = { steps: [{ key: "took-a-chance:2" }], pending: false }
	await runTimers()
	assert.deepEqual(
		banners().map((b) => [b.key, b.path]),
		[["took-a-chance:2", "/discover"]],
	)
	store.leavePage("/taste")
	assert.deepEqual(banners(), [])
})
