// A member's start (member.server.ts) against fake reads: what it reads, that the reads run side by side, what a
// failed read leaves, and the dealt lists' deals (the page's and the dice's).
import assert from "node:assert/strict"
import { test } from "node:test"
import "../title-filter/test-alias.ts"
import type { TonightParts } from "~/server/home-doors.server"
import type { MyShowsRow } from "~/server/my-shows.server"
import type { Taste } from "~/server/taste/index.server"
import type { ViewerContext } from "~/server/viewer.server"
import type { MemberStart, MemberStartReads } from "./member.server.ts"

const { POOL_KEEP_MS, dealMemberList, dealYourShows, loadMemberStart } =
	await import("./member.server.ts")
const { card, seeded } = await import("../../ui/start/member/member-fixtures.test-support.ts")
const { MEMBER_DEAL_SIZE } = await import("../../ui/start/member/member-data.ts")

const movie = (id: number) => 1e12 + id
const show = (id: number) => 2e12 + id
const movies = (from: number, n: number) => Array.from({ length: n }, (_, i) => movie(from + i))
const sorted = (keys: readonly number[]) => [...keys].sort((a, b) => a - b)
/** A member id of its own per test: the dealt lists' pools are kept per member. */
let members = 0
const member = () => `member-${++members}`

const ctx = {
	services: [8, 9],
	country: "DE",
	// Seen: a trending movie; hidden: a trending show.
	seen: new Set([1e12 + 403]),
	hidden: new Set([2e12 + 404]),
	notInterested: new Set([2e12 + 404]),
} as unknown as ViewerContext
const taste = (ratings: number) => ({ ratings }) as unknown as Taste

const row = (id: number, activeAt: number, next = true) =>
	({
		id,
		kind: "next",
		activeAt,
		next: next
			? {
					season: 2,
					number: id,
					name: `Episode name ${id}`,
					airDate: null,
					runtime: 30,
				}
			: null,
	}) as unknown as MyShowsRow

const parts = (over: Partial<TonightParts> = {}): TonightParts =>
	({
		shows: {
			continue: [row(1, 10), row(2, 20)],
			pickUp: [row(3, 1, false)],
			start: [{ id: 50 }],
		},
		movies: [card("movie", 101)],
		movieCount: 5,
		movieFits: true,
		movieByMatch: true,
		newOn: { movie: null, start: null },
		...over,
	}) as unknown as TonightParts

/** Reads that answer at once and record what was asked. */
function fakeReads(over: Partial<MemberStartReads> = {}, ratings = 40) {
	const asked: string[] = []
	const note = <T>(name: string, value: T) => {
		asked.push(name)
		return value
	}
	const reads: MemberStartReads = {
		viewer: async () => note("viewer", ctx),
		taste: async () => note("taste", taste(ratings)),
		tonightParts: async () => note("tonightParts", parts()),
		wishlist: async () => note("wishlist", [movie(101), movie(102)]),
		forYou: async (_ctx, kind) =>
			note(`forYou:${kind}`, kind === "movie" ? [movie(201), movie(203)] : [show(202)]),
		hotEnabled: () => true,
		// The week's trending, best first: one in the ranking, one seen, one hidden.
		trending: async () =>
			note("trending", [show(302), movie(401), movie(403), show(404), show(405)]),
		hot: async () =>
			note("hot", [
				{
					mediaType: "movie" as const,
					tmdbId: 301,
					rank: 1,
					why: "New trailer · today",
				},
				{
					mediaType: "show" as const,
					tmdbId: 302,
					rank: 2,
					why: "New season · yesterday",
				},
			]),
		cards: async (keys) =>
			note(
				`cards:${keys.length}`,
				keys.map((key) => (key >= 2e12 ? card("show", key - 2e12) : card("movie", key - 1e12))),
			),
		...over,
	}
	return { reads, asked }
}

const request = new Request("https://goodwatch.app/")

/** The start once the lists that come later have arrived. */
async function settled({ data, later }: MemberStart) {
	return {
		...data,
		...(later.forYou ? { forYou: await later.forYou } : {}),
		...(later.popular ? { popular: await later.popular } : {}),
	}
}

/** A read that waits until its gate opens (every call to it). */
function gated<T>(value: () => T) {
	const waiting: (() => void)[] = []
	const read = () =>
		new Promise<T>((resolve) => {
			waiting.push(() => resolve(value()))
		})
	return {
		read,
		open: () => {
			for (const resolve of waiting) resolve()
		},
		get asked() {
			return waiting.length > 0
		},
	}
}

test("reads every list and shapes it for the start", async () => {
	const { reads } = fakeReads()
	const start = await settled(await loadMemberStart(request, member(), reads))
	assert.equal(start.ratings, 40)
	// Every part, each show with its line (a show without a next episode has none), in a dealt order.
	const shows = start.shows?.titles.map((s) => [s.card.tmdb_id, s.part, s.line]) ?? []
	assert.deepEqual(
		[...shows].sort((a, b) => Number(a[0]) - Number(b[0])),
		[
			[1, "watching", "S2 E1 · Episode name 1"],
			[2, "watching", "S2 E2 · Episode name 2"],
			[3, "pickUp", null],
			[50, "wishlist", "On your Wishlist"],
		],
	)
	assert.equal(start.shows?.total, 4)
	// The Wishlist and For you: their whole (short) lists, in a dealt order.
	assert.deepEqual(sorted(start.wishlist?.titles.map((c) => c.key) ?? []), [movie(101), movie(102)])
	assert.equal(start.wishlist?.total, 2)
	assert.deepEqual(sorted(start.forYou?.titles.map((c) => c.key) ?? []), [
		movie(201),
		movie(203),
		show(202),
	])
	assert.equal(start.forYou?.total, 3)
	assert.equal(start.hotOn, true)
	// The ranking, then the week's trending: not twice, not seen, not hidden.
	assert.deepEqual(
		start.popular?.titles.map((t) => [t.card.key, t.rank, t.line]),
		[
			[1e12 + 301, 1, "New trailer · today"],
			[2e12 + 302, 2, "New season · yesterday"],
			[1e12 + 401, null, "Trending this week"],
			[2e12 + 405, null, "Trending this week"],
		],
	)
	assert.equal(start.popular?.total, 4)
})

test("the reads start side by side: none waits for another list", async () => {
	const gates: Record<string, () => void> = {}
	const started: string[] = []
	const held =
		<T>(name: string, value: () => T) =>
		() => {
			started.push(name)
			return new Promise<T>((resolve) => {
				gates[name] = () => resolve(value())
			})
		}
	const { reads } = fakeReads({
		tonightParts: held("tonightParts", () => parts()),
		wishlist: held("wishlist", () => [] as number[]),
		forYou: (_ctx, kind) => held(`forYou:${kind}`, () => [] as number[])(),
		hot: held("hot", () => []),
		trending: held("trending", () => []),
	})
	const pending = loadMemberStart(request, member(), reads)
	await new Promise((resolve) => setTimeout(resolve, 0))
	assert.deepEqual(started.sort(), [
		"forYou:movie",
		"forYou:show",
		"hot",
		"tonightParts",
		"trending",
		"wishlist",
	])
	for (const open of Object.values(gates)) open()
	await pending
})

test("For you isn't read without a single rating", async () => {
	const { reads, asked } = fakeReads({}, 0)
	const start = await settled(await loadMemberStart(request, member(), reads))
	assert.ok(!asked.some((name) => name.startsWith("forYou")))
	assert.deepEqual(start.forYou, { titles: [], total: 0 })
})

test("Popular now isn't read while the member doesn't see Hot on socials", async () => {
	const { reads, asked } = fakeReads({ hotEnabled: () => false })
	const start = await settled(await loadMemberStart(request, member(), reads))
	assert.ok(!asked.includes("hot"))
	assert.ok(!asked.includes("trending"))
	assert.equal(start.hotOn, false)
	assert.equal(start.popular, null)
})

test("a failed read leaves its list null and the rest of the start", async () => {
	const fail = async () => {
		throw new Error("down")
	}
	const error = console.error
	console.error = () => {}
	try {
		const { reads } = fakeReads({
			wishlist: fail,
			hot: fail,
			trending: fail,
			tonightParts: fail,
		})
		const start = await settled(await loadMemberStart(request, member(), reads))
		assert.equal(start.wishlist, null)
		assert.equal(start.popular, null)
		assert.equal(start.hotOn, true)
		assert.equal(start.shows, null)
		assert.equal(start.forYou?.titles.length, 3)
	} finally {
		console.error = error
	}
})

test("Your shows deals sixteen of all its parts, no show kept first; one card read for them", async () => {
	// Thirteen in progress, three with a new season, four left in Pick up, ten Wishlist shows.
	const inProgress = Array.from({ length: 13 }, (_, i) => row(i + 1, 100 + i))
	const news = [21, 22, 23].map((id) => ({ ...row(id, 5), kind: "seenNew" }) as MyShowsRow)
	const quiet = [31, 32, 33, 34].map((id) => row(id, 1))
	const { reads, asked } = fakeReads({
		tonightParts: async () =>
			parts({
				shows: {
					continue: [...inProgress, ...news],
					pickUp: quiet,
					start: Array.from({ length: 10 }, (_, i) => ({ id: 60 + i })),
				} as unknown as TonightParts["shows"],
			}),
	})
	const deals: number[][] = []
	for (let seed = 1; seed <= 30; seed++) {
		const { data: start } = await loadMemberStart(request, member(), reads, 0, seeded(seed))
		const ids = start.shows?.titles.map((s) => s.card.tmdb_id) ?? []
		assert.equal(ids.length, MEMBER_DEAL_SIZE)
		assert.equal(new Set(ids).size, MEMBER_DEAL_SIZE)
		assert.equal(start.shows?.total, 30)
		deals.push(ids)
	}
	// The deals differ, open with different shows, and every part comes up: a quiet Pick up show and a Wishlist show too.
	assert.ok(new Set(deals.map((ids) => ids.join())).size > 25)
	assert.ok(new Set(deals.map((ids) => ids[0])).size > 5)
	const all = new Set(deals.flat())
	for (const id of [1, 21, 31, 60, 69]) assert.ok(all.has(id), `${id}`)
	// Sixteen and a few spare.
	assert.ok(asked.includes("cards:20"))
})

test("the dice on Your shows deals a new sixteen from the whole pool", async () => {
	const userId = member()
	const toStart = Array.from({ length: 40 }, (_, i) => ({ id: 600 + i }))
	let partsReads = 0
	const { reads } = fakeReads({
		tonightParts: async () => {
			partsReads++
			return parts({
				shows: {
					continue: [row(1, 10), row(2, 20)],
					pickUp: [],
					start: toStart,
				} as unknown as TonightParts["shows"],
			})
		},
	})
	const { data } = await loadMemberStart(request, userId, reads, 0, seeded(1))
	const first = data.shows?.titles ?? []
	assert.equal(first.length, MEMBER_DEAL_SIZE)
	// The page sends every show on screen.
	const shown = first.map((s) => s.card.key)
	const next = await dealYourShows(request, userId, shown, reads, seeded(2), 1000)
	assert.equal(next.titles.length, MEMBER_DEAL_SIZE)
	assert.ok(!next.titles.some((s) => shown.includes(s.card.key)))
	const lines: Record<number, string> = { 1: "S2 E1 · Episode name 1", 2: "S2 E2 · Episode name 2" }
	assert.ok(
		next.titles.every((s) =>
			s.part === "wishlist" ? s.line === "On your Wishlist" : s.line === lines[s.card.tmdb_id],
		),
	)
	assert.equal(next.total, 42)
	// The kept pool served the dice.
	assert.equal(partsReads, 1)
})

test("Popular now: the ranking first, filled to sixteen with the week's trending; either part alone still makes it", async () => {
	const ranking = Array.from({ length: 6 }, (_, i) => ({
		mediaType: "movie" as const,
		tmdbId: 300 + i,
		rank: i + 1,
		why: "Talked about",
	}))
	const week = Array.from({ length: 30 }, (_, i) => show(700 + i))
	const { reads, asked } = fakeReads({ hot: async () => ranking, trending: async () => week })
	const start = await settled(await loadMemberStart(request, member(), reads))
	assert.equal(start.popular?.titles.length, MEMBER_DEAL_SIZE)
	assert.deepEqual(
		start.popular?.titles.map((t) => t.rank),
		[1, 2, 3, 4, 5, 6, ...Array(10).fill(null)],
	)
	assert.deepEqual(
		start.popular?.titles.slice(6).map((t) => t.card.tmdb_id),
		Array.from({ length: 10 }, (_, i) => 700 + i),
	)
	// One card read: the six, the ten to fill and a few spare.
	assert.ok(asked.includes("cards:20"))

	const error = console.error
	console.error = () => {}
	try {
		const fail = async () => {
			throw new Error("down")
		}
		const noRanking = await settled(
			await loadMemberStart(
				request,
				member(),
				fakeReads({ hot: fail, trending: async () => week }).reads,
			),
		)
		assert.equal(noRanking.popular?.titles.length, MEMBER_DEAL_SIZE)
		assert.ok(noRanking.popular?.titles.every((t) => t.rank === null))
		const noTrending = await settled(
			await loadMemberStart(
				request,
				member(),
				fakeReads({ hot: async () => ranking, trending: fail }).reads,
			),
		)
		assert.equal(noTrending.popular?.titles.length, 6)
	} finally {
		console.error = error
	}
})

test("the page doesn't wait for For you and Popular now", async () => {
	const forYou = gated(() => [movie(201)])
	const hot = gated(() => [
		{ mediaType: "movie" as const, tmdbId: 301, rank: 1, why: "New trailer" },
	])
	const { reads } = fakeReads({ forYou: forYou.read, hot: hot.read })
	const { data, later } = await loadMemberStart(request, member(), reads)
	// Both were asked for at once, and the page came without them.
	assert.ok(forYou.asked && hot.asked)
	assert.equal(data.forYou, undefined)
	assert.equal(data.popular, undefined)
	assert.ok(data.shows?.titles.length)
	assert.ok(later.forYou && later.popular)
	forYou.open()
	hot.open()
	assert.deepEqual(
		(await later.forYou)?.titles.map((c) => c.key),
		[1e12 + 201],
	)
	assert.deepEqual(
		(await later.popular)?.titles.map((t) => t.card.key),
		[1e12 + 301, 2e12 + 302, 1e12 + 401, 2e12 + 405],
	)
})

test("a member with nothing on their own lists still doesn't wait: the page opens on the roll", async () => {
	const forYou = gated(() => [movie(201)])
	const hot = gated(() => [])
	const { reads } = fakeReads({
		tonightParts: async () =>
			parts({
				shows: {
					continue: [],
					pickUp: [],
					start: [],
				} as unknown as TonightParts["shows"],
				movies: [],
			}),
		wishlist: async () => [],
		forYou: forYou.read,
		hot: hot.read,
	})
	const { data, later } = await loadMemberStart(request, member(), reads)
	assert.deepEqual(data.shows, { titles: [], total: 0 })
	assert.equal(data.forYou, undefined)
	assert.equal(data.popular, undefined)
	assert.ok(later.forYou && later.popular)
	forYou.open()
	hot.open()
})

test("For you without ratings is known to be empty: nothing to wait for", async () => {
	const { reads } = fakeReads({ hotEnabled: () => false }, 0)
	const { data, later } = await loadMemberStart(request, member(), reads)
	assert.deepEqual(data.forYou, { titles: [], total: 0 })
	assert.equal(data.popular, null)
	assert.deepEqual(later, {})
})

test("the Wishlist and For you deal sixteen of their whole lists, the same for the same random numbers", async () => {
	const wishlist = movies(1000, 269)
	const forYouMovies = movies(5000, 80)
	const forYouShows = Array.from({ length: 80 }, (_, i) => show(6000 + i))
	const { reads, asked } = fakeReads({
		wishlist: async () => wishlist,
		forYou: async (_ctx, kind) => (kind === "movie" ? forYouMovies : forYouShows),
	})
	const load = async (seed: number) =>
		settled(await loadMemberStart(request, member(), reads, 0, seeded(seed)))
	const start = await load(1)
	const dealt = start.wishlist?.titles.map((c) => c.key) ?? []
	assert.equal(dealt.length, MEMBER_DEAL_SIZE)
	assert.equal(new Set(dealt).size, MEMBER_DEAL_SIZE)
	assert.ok(dealt.every((key) => wishlist.includes(key)))
	// My movies' count: every movie of the Wishlist.
	assert.equal(start.wishlist?.total, 269)
	const picks = start.forYou?.titles.map((c) => c.key) ?? []
	assert.equal(picks.length, MEMBER_DEAL_SIZE)
	assert.ok(picks.every((key) => forYouMovies.includes(key) || forYouShows.includes(key)))
	assert.equal(start.forYou?.total, 160)
	// One card read per list, for the deal and a few spare.
	assert.equal(asked.filter((name) => name === `cards:${MEMBER_DEAL_SIZE + 4}`).length, 2)
	// The same random numbers deal the same; the page's deal isn't the list's first titles.
	assert.deepEqual(
		(await load(1)).wishlist?.titles.map((c) => c.key),
		dealt,
	)
	assert.notDeepEqual(
		(await load(2)).wishlist?.titles.map((c) => c.key),
		dealt,
	)
	assert.notDeepEqual(dealt, wishlist.slice(0, MEMBER_DEAL_SIZE))
})

test("a title the catalog lacks is left out and the next one dealt takes its place", async () => {
	const lacking = movies(1000, 3)
	const { reads } = fakeReads({
		wishlist: async () => movies(1000, 30),
		// Three titles have no card.
		cards: async (keys) =>
			keys.filter((key) => !lacking.includes(key)).map((key) => card("movie", key - 1e12)),
	})
	const { data } = await loadMemberStart(request, member(), reads, 0, seeded(3))
	const dealt = data.wishlist?.titles.map((c) => c.key) ?? []
	assert.equal(dealt.length, MEMBER_DEAL_SIZE)
	assert.ok(!dealt.some((key) => lacking.includes(key)))
})

test("the dice's deal leaves out the titles on screen and reads only cards while the pool is kept", async () => {
	const userId = member()
	const wishlist = movies(1000, 40)
	let wishlistReads = 0
	const { reads, asked } = fakeReads({
		wishlist: async () => {
			wishlistReads++
			return wishlist
		},
	})
	const { data, later } = await loadMemberStart(request, userId, reads, 0, seeded(4))
	await later.forYou
	const shown = data.wishlist?.titles.map((c) => c.key) ?? []
	asked.length = 0
	const next = await dealMemberList(request, userId, "wishlist", shown, reads, seeded(5), 1000)
	assert.equal(next.titles.length, MEMBER_DEAL_SIZE)
	assert.equal(next.total, 40)
	assert.ok(!next.titles.some((c) => shown.includes(c.key)))
	// The pool the page read serves the dice: no Wishlist read, one card read.
	assert.equal(wishlistReads, 1)
	assert.deepEqual(
		asked.filter((name) => name.startsWith("cards")),
		[`cards:${MEMBER_DEAL_SIZE + 4}`],
	)
	// Once the pool is old, the dice reads it again.
	await dealMemberList(request, userId, "wishlist", shown, reads, seeded(6), POOL_KEEP_MS + 1)
	assert.equal(wishlistReads, 2)
})

test("the dice's deal of a short list: the titles not on screen all come up; sixteen or fewer, all of them", async () => {
	const userId = member()
	const twenty = movies(1000, 20)
	const { reads } = fakeReads({ wishlist: async () => twenty })
	const shown = twenty.slice(0, MEMBER_DEAL_SIZE)
	const next = await dealMemberList(request, userId, "wishlist", shown, reads, seeded(7), 0)
	const keys = next.titles.map((c) => c.key)
	for (const key of twenty.slice(MEMBER_DEAL_SIZE)) assert.ok(keys.includes(key))
	assert.equal(keys.length, MEMBER_DEAL_SIZE)

	const few = movies(2000, 5)
	const small = await dealMemberList(
		request,
		member(),
		"wishlist",
		few,
		fakeReads({ wishlist: async () => few }).reads,
		seeded(8),
		0,
	)
	assert.deepEqual(sorted(small.titles.map((c) => c.key)), few)
})

test("the dice's For you without a rating is empty and reads nothing of For you", async () => {
	const { reads, asked } = fakeReads({}, 0)
	const deal = await dealMemberList(request, member(), "forYou", [], reads, seeded(9), 0)
	assert.deepEqual(deal, { titles: [], total: 0 })
	assert.ok(!asked.some((name) => name.startsWith("forYou")))
})

test("Popular now and a cached For you reroll respect new dismissals", async () => {
	const id = member()
	const dismissed = new Set([movie(301)])
	const { reads } = fakeReads({
		viewer: async () => ({ ...ctx, notInterested: dismissed, hidden: dismissed }),
	})
	const first = await settled(await loadMemberStart(request, id, reads))
	assert.ok(first.popular?.titles.length)
	assert.ok(!first.popular?.titles.some((t) => t.card.key === movie(301)))
	assert.ok(first.forYou?.titles.some((t) => t.key === movie(201)))
	dismissed.add(movie(201))
	const next = await dealMemberList(request, id, "forYou", [], reads, seeded(10))
	assert.equal(next.total, 2)
	assert.ok(!next.titles.some((t) => t.key === movie(201)))
})
