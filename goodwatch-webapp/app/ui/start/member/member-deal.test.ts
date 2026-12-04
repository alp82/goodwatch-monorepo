// The Wishlist's and For you's deals (member-data.ts `dealOrder`): every title once, any order equally likely, the
// titles on screen last, and the same order for the same random numbers.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"

const { MEMBER_DEAL_SIZE, dealOrder, interleave } = await import("./member-data.ts")
const { seeded } = await import("./member-fixtures.test-support.ts")

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const deal = (pool: number[], shown: number[] = [], random = seeded(1)) =>
	dealOrder(pool, new Set(shown), random).slice(0, MEMBER_DEAL_SIZE)

test("a deal is sixteen different titles of the list, all of them when it has fewer", () => {
	const pool = range(269)
	const dealt = deal(pool)
	assert.equal(dealt.length, MEMBER_DEAL_SIZE)
	assert.equal(new Set(dealt).size, MEMBER_DEAL_SIZE)
	for (const key of dealt) assert.ok(pool.includes(key))
	// The whole order is the list itself, each title once (a duplicate in the list counts once).
	assert.deepEqual(
		dealOrder([...pool, 3, 7], new Set(), seeded(2)).sort((a, b) => a - b),
		pool,
	)
	assert.deepEqual(
		deal(range(5)).sort((a, b) => a - b),
		range(5),
	)
	assert.deepEqual(deal([]), [])
})

test("the same random numbers deal the same; others deal otherwise", () => {
	const pool = range(100)
	assert.deepEqual(deal(pool, [], seeded(7)), deal(pool, [], seeded(7)))
	assert.notDeepEqual(deal(pool, [], seeded(7)), deal(pool, [], seeded(8)))
})

test("the next deal leaves out the titles on screen while the list has others", () => {
	const pool = range(40)
	const first = deal(pool, [], seeded(3))
	const next = deal(pool, first, seeded(4))
	assert.equal(next.length, MEMBER_DEAL_SIZE)
	assert.ok(!next.some((key) => first.includes(key)))
	// Twenty titles: the four not on screen all come up, the rest from the screen, so the deal is never the same.
	const twenty = range(20)
	const shown = deal(twenty, [], seeded(5))
	const again = deal(twenty, shown, seeded(6))
	const fresh = twenty.filter((key) => !shown.includes(key))
	assert.equal(fresh.length, 4)
	for (const key of fresh) assert.ok(again.includes(key))
	assert.notDeepEqual(new Set(again), new Set(shown))
	// Sixteen or fewer: the same titles, in a new order.
	const small = range(9)
	assert.deepEqual(
		deal(small, small, seeded(9)).sort((a, b) => a - b),
		small,
	)
})

test("every title is as likely to come up", () => {
	const pool = range(48)
	const counts = new Map(pool.map((key) => [key, 0]))
	const random = seeded(11)
	const rounds = 6000
	for (let i = 0; i < rounds; i++)
		for (const key of deal(pool, [], random)) counts.set(key, (counts.get(key) ?? 0) + 1)
	// Each is dealt in a third of the rounds (16 of 48): 2000, give or take a few standard deviations (~37).
	const expected = (rounds * MEMBER_DEAL_SIZE) / pool.length
	for (const [key, count] of counts)
		assert.ok(Math.abs(count - expected) < 200, `${key}: ${count} of ${expected}`)
	// And the first place too: each about 1/48 of the rounds.
	const firsts = new Map<number, number>()
	for (let i = 0; i < rounds; i++) {
		const [top] = deal(pool, [], random)
		firsts.set(top, (firsts.get(top) ?? 0) + 1)
	}
	assert.equal(firsts.size, pool.length)
	for (const [key, count] of firsts) assert.ok(count > 60 && count < 200, `${key}: ${count}`)
})

test("For you's movies and shows take turns, each once", () => {
	assert.deepEqual(interleave([1, 3, 5, 7], [2, 4]), [1, 2, 3, 4, 5, 7])
	assert.deepEqual(interleave([1, 2], [2, 3]), [1, 2, 3])
})
