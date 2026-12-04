// The rolls a start page starts with (page-rolls.ts): a guest's deal follows the clock's 30-minute period and
// nothing else, a member's is their own.
import assert from "node:assert/strict"
import { test } from "node:test"
import type { Roll } from "../../domain/start-roll/roll.ts"
import type { DealPageRolls } from "./page-rolls.ts"

const { PAGE_ROLLS, ROLL_PERIOD_MS, pageRolls, periodSeed } = await import("./page-rolls.ts")

const roll = (id: string): Roll => ({
	id,
	media: "movie",
	label: id,
	tags: [],
	hue: "#fbbf24",
	href: `/${id}`,
	titles: [],
})

function recording() {
	const asked: Parameters<DealPageRolls>[0][] = []
	const deal: DealPageRolls = async (options) => {
		asked.push(options)
		return [roll(`dealt-with-${options.seed}`)]
	}
	return { asked, deal }
}

test("the period is thirty minutes, and its seed is the same for every moment of it", () => {
	assert.equal(ROLL_PERIOD_MS, 30 * 60 * 1000)
	const start = Date.UTC(2026, 11, 4, 15, 30)
	assert.equal(periodSeed(start), periodSeed(start + ROLL_PERIOD_MS - 1))
	assert.notEqual(periodSeed(start), periodSeed(start + ROLL_PERIOD_MS))
	assert.notEqual(periodSeed(start), periodSeed(start - 1))
	assert.match(periodSeed(start), /^[A-Za-z0-9_-]{1,40}$/)
})

test("a guest's deal: the period's seed, eight rolls, the first with its titles, nobody's own", async () => {
	const { asked, deal } = recording()
	const now = Date.UTC(2026, 11, 4, 15, 41)
	const rolls = await pageRolls(deal, null, { now: () => now, newSeed: () => "random" })
	assert.deepEqual(asked, [{ seed: periodSeed(now), count: PAGE_ROLLS, userId: null, titled: 1 }])
	assert.equal(PAGE_ROLLS, 8)
	assert.deepEqual(rolls, [roll(`dealt-with-${periodSeed(now)}`)])
})

test("every guest of a period gets the same deal; the next period deals anew", async () => {
	const { asked, deal } = recording()
	const start = Date.UTC(2026, 11, 4, 16, 0)
	for (const at of [start, start + 1, start + 29 * 60_000, start + ROLL_PERIOD_MS])
		await pageRolls(deal, null, { now: () => at })
	const seeds = asked.map((options) => options.seed)
	assert.equal(new Set(seeds.slice(0, 3)).size, 1)
	assert.notEqual(seeds[3], seeds[0])
})

test("a member's deal: a seed of their own each time, and their own rolls in front", async () => {
	const { asked, deal } = recording()
	let n = 0
	const options = { now: () => Date.UTC(2026, 11, 4, 16, 0), newSeed: () => `seed-${++n}` }
	await pageRolls(deal, "member-1", options)
	await pageRolls(deal, "member-1", options)
	assert.deepEqual(asked, [
		{ seed: "seed-1", count: 8, userId: "member-1", titled: 1 },
		{ seed: "seed-2", count: 8, userId: "member-1", titled: 1 },
	])
})

test("without an injected seed a member's is random and fits a deal's request", async () => {
	const { asked, deal } = recording()
	await pageRolls(deal, "member-1")
	await pageRolls(deal, "member-1")
	assert.notEqual(asked[0].seed, asked[1].seed)
	for (const { seed } of asked) assert.match(seed, /^[a-z0-9]{1,40}$/)
})

test("a deal that fails leaves the page without rolls, never without a page", async (t) => {
	t.mock.method(console, "error", () => {})
	const rolls = await pageRolls(async () => {
		throw new Error("pool broke")
	}, null)
	assert.deepEqual(rolls, [])
})
