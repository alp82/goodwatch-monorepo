// The Wishlist's and For you's deals (member-data.ts `dealOrder`): every title once, any order equally likely, the
// titles on screen last, and the same order for the same random numbers. Your shows' weighted deal
// (`showDealOrder`): the show watched most recently first, each part as likely as SHOW_PART_WEIGHTS says.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../../server/title-filter/test-alias.ts"

const { MEMBER_DEAL_SIZE, SHOW_PART_WEIGHTS, dealOrder, interleave, showDealOrder } =
	await import("./member-data.ts")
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

type Part = "watching" | "new" | "pickUp" | "wishlist"
/** Your shows' pool: `n` shows of each part named, ids by part (watching 1.., new 101.., pickUp 201.., wishlist 301..). */
const showsPool = (counts: Partial<Record<Part, number>>, latest = true) =>
	(["watching", "new", "pickUp", "wishlist"] as const).flatMap((part, p) =>
		range(counts[part] ?? 0).map((i) => ({
			id: p * 100 + i,
			part,
			line: null,
			...(latest && part === "watching" && i === 1 ? { latest: true as const } : {}),
		})),
	)
const showDeal = (pool: ReturnType<typeof showsPool>, shown: number[] = [], random = seeded(1)) =>
	showDealOrder(pool, new Set(shown), random)
		.slice(0, MEMBER_DEAL_SIZE)
		.map((pick) => pick.id)

test("Your shows' deal: sixteen different shows of the pool, the latest first, all of them when it has fewer", () => {
	const pool = showsPool({ watching: 4, new: 3, pickUp: 6, wishlist: 30 })
	for (let seed = 1; seed < 50; seed++) {
		const dealt = showDeal(pool, [], seeded(seed))
		assert.equal(dealt.length, MEMBER_DEAL_SIZE)
		assert.equal(new Set(dealt).size, MEMBER_DEAL_SIZE)
		assert.equal(dealt[0], 1)
		for (const id of dealt) assert.ok(pool.some((pick) => pick.id === id))
	}
	// The whole order is the pool, each show once.
	assert.deepEqual(
		showDealOrder(pool, new Set(), seeded(2))
			.map((pick) => pick.id)
			.sort((a, b) => a - b),
		pool.map((pick) => pick.id).sort((a, b) => a - b),
	)
	// Small pools: every show, the latest first; none at all; no show in progress, so none kept first.
	const small = showsPool({ watching: 2, wishlist: 3 })
	const dealt = showDeal(small, [], seeded(3))
	assert.equal(dealt[0], 1)
	assert.deepEqual(
		[...dealt].sort((a, b) => a - b),
		[1, 2, 301, 302, 303],
	)
	assert.deepEqual(showDeal([]), [])
	assert.equal(showDeal(showsPool({ wishlist: 1 })).length, 1)
	const firsts = new Set(
		range(40).map((seed) => showDeal(showsPool({ new: 5, wishlist: 20 }), [], seeded(seed))[0]),
	)
	assert.ok(firsts.size > 5)
	// The same random numbers deal the same.
	assert.deepEqual(showDeal(pool, [], seeded(7)), showDeal(pool, [], seeded(7)))
	assert.notDeepEqual(showDeal(pool, [], seeded(7)), showDeal(pool, [], seeded(8)))
})

test("Your shows' next deal leaves out the shows on screen while the pool has others, the latest still first", () => {
	const pool = showsPool({ watching: 5, new: 5, pickUp: 10, wishlist: 20 })
	const first = showDeal(pool, [], seeded(3))
	const next = showDeal(pool, first, seeded(4))
	assert.equal(next[0], 1)
	assert.ok(!next.slice(1).some((id) => first.includes(id)))
	// Twenty shows: the four not on screen all come up, the rest from the screen.
	const twenty = showsPool({ watching: 2, new: 2, wishlist: 16 })
	const shown = showDeal(twenty, [], seeded(5))
	const again = showDeal(twenty, shown, seeded(6))
	for (const pick of twenty) if (!shown.includes(pick.id)) assert.ok(again.includes(pick.id))
	assert.equal(again[0], 1)
})

test("Your shows' deal favours the shows to watch now as the weights say, and every show can come up", () => {
	assert.deepEqual(SHOW_PART_WEIGHTS, { watching: 3, new: 2, pickUp: 1, wishlist: 1 })
	// Without a latest show, the first drawn is a show of a part as often as its weight's share: 12:8:4:4 of 28.
	const even = showsPool({ watching: 4, new: 4, pickUp: 4, wishlist: 4 }, false)
	const random = seeded(21)
	const rounds = 14000
	const firsts = { watching: 0, new: 0, pickUp: 0, wishlist: 0 }
	for (let i = 0; i < rounds; i++) firsts[showDealOrder(even, new Set(), random)[0].part]++
	for (const [part, weight] of Object.entries(SHOW_PART_WEIGHTS)) {
		const expected = (rounds * 4 * weight) / 28
		const count = firsts[part as Part]
		assert.ok(Math.abs(count - expected) < expected * 0.06, `${part}: ${count} of ${expected}`)
	}
	// Sixteen of 48: a show in progress comes up more often than one with news, which comes up more often than the
	// quiet ones; every show comes up.
	const pool = showsPool({ watching: 12, new: 12, pickUp: 12, wishlist: 12 })
	const counts = new Map(pool.map((pick) => [pick.id, 0]))
	for (let i = 0; i < 3000; i++)
		for (const id of showDeal(pool, [], random)) counts.set(id, (counts.get(id) ?? 0) + 1)
	const share = (part: Part) => {
		const ids = pool.filter((pick) => pick.part === part && !pick.latest).map((pick) => pick.id)
		return ids.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0) / ids.length / 3000
	}
	assert.equal(counts.get(1), 3000)
	assert.ok(share("watching") > share("new") + 0.05, `${share("watching")} ${share("new")}`)
	assert.ok(share("new") > share("pickUp") + 0.05, `${share("new")} ${share("pickUp")}`)
	assert.ok(Math.abs(share("pickUp") - share("wishlist")) < 0.03)
	for (const [id, count] of counts) assert.ok(count > 0, `${id} never came up`)
})
