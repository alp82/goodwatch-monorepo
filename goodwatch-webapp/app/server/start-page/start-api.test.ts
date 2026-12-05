// The start page's reads' shared refusals (start-api.server.ts).
import assert from "node:assert/strict"
import { test } from "node:test"
import type { StartLimiter } from "./start-api.server.ts"

const { START_LIMITS, dealQuery, memberListQuery, refuseStartRead, rollQuery, tagChoicesQuery } =
	await import("./start-api.server.ts")

const allowing = () => {
	const taken: { name: string; client: string; windows: { limit: number; seconds: number }[] }[] =
		[]
	const limiter: StartLimiter = {
		async take(name, client, windows) {
			taken.push({ name, client, windows })
			return { allowed: true }
		},
	}
	return { limiter, taken }
}
const get = (headers: Record<string, string> = {}, method = "GET") =>
	new Request("https://goodwatch.app/api/start/roll?id=movies.mood-cozy.genre-comedy", {
		method,
		headers,
	})

test("the page's own read goes on and counts once, under the read's own limit", async () => {
	const { limiter, taken } = allowing()
	assert.equal(
		await refuseStartRead(get({ "Sec-Fetch-Site": "same-origin" }), "roll", limiter),
		null,
	)
	assert.equal(taken.length, 1)
	assert.equal(taken[0].name, "start-roll")
	assert.deepEqual(taken[0].windows, START_LIMITS.roll)
})

test("a request without Sec-Fetch-Site goes on (a script is bounded by the limit); a direct visit too", async () => {
	const { limiter } = allowing()
	assert.equal(await refuseStartRead(get(), "rolls", limiter), null)
	assert.equal(await refuseStartRead(get({ "Sec-Fetch-Site": "none" }), "rolls", limiter), null)
	assert.equal(
		await refuseStartRead(get({ "Sec-Fetch-Site": "same-site" }), "rolls", limiter),
		null,
	)
})

test("a page of another site is refused before anything is counted", async () => {
	const { limiter, taken } = allowing()
	const refused = await refuseStartRead(
		get({ "Sec-Fetch-Site": "cross-site" }),
		"recommendations",
		limiter,
	)
	assert.equal(refused?.status, 403)
	assert.equal(refused?.headers.get("Cache-Control"), "private, no-store")
	assert.match(refused?.headers.get("Content-Type") ?? "", /^application\/json/)
	assert.deepEqual(await refused?.json(), { error: "Not from this site" })
	assert.equal(taken.length, 0)
})

test("only GET and HEAD", async () => {
	const { limiter, taken } = allowing()
	const refused = await refuseStartRead(get({}, "POST"), "roll", limiter)
	assert.equal(refused?.status, 405)
	assert.equal(refused?.headers.get("Allow"), "GET, HEAD")
	assert.equal(await refuseStartRead(get({}, "HEAD"), "roll", limiter), null)
	assert.equal(taken.length, 1)
})

test("past the limit: 429 as JSON with how long to wait, never stored", async () => {
	const limiter: StartLimiter = { take: async () => ({ allowed: false, retryAfterSeconds: 17 }) }
	const refused = await refuseStartRead(get(), "tag-choices", limiter)
	assert.equal(refused?.status, 429)
	assert.equal(refused?.headers.get("Retry-After"), "17")
	assert.equal(refused?.headers.get("Cache-Control"), "private, no-store")
	assert.deepEqual(await refused?.json(), { error: "Too many requests" })
})

test("clients are told apart by the address the ingress states, and only its hash is counted", async () => {
	const { limiter, taken } = allowing()
	await refuseStartRead(get({ "X-Forwarded-For": "203.0.113.7, 10.0.0.1" }), "roll", limiter)
	await refuseStartRead(get({ "X-Forwarded-For": "203.0.113.7" }), "roll", limiter)
	await refuseStartRead(get({ "X-Forwarded-For": "203.0.113.8" }), "roll", limiter)
	await refuseStartRead(get(), "roll", limiter)
	const [a, b, c, none] = taken.map((take) => take.client)
	assert.equal(a, b)
	assert.notEqual(a, c)
	assert.notEqual(none, a)
	for (const client of [a, c, none]) assert.match(client, /^[0-9a-f]{64}$/)
	assert.ok(!taken.some((take) => take.client.includes("203.0.113")))
})

test("every read has a limit", () => {
	for (const [read, windows] of Object.entries(START_LIMITS)) {
		assert.ok(windows.length >= 1, read)
		for (const window of windows) assert.ok(window.limit > 0 && window.seconds > 0, read)
	}
})

const params = (query: string) => new URLSearchParams(query)
const deal = (query: string) =>
	dealQuery(params(query), { defaultCount: 8, maxCount: 40, newSeed: () => "fresh" })

test("a deal's request: a seed as given or a new one, a bounded count, only roll ids left out, one kept tag", () => {
	assert.deepEqual(
		deal("seed=k3x9&count=14&exclude=movies.mood-cozy.genre-comedy,shows.mood-dark.genre-crime"),
		{
			keep: null,
			seed: "k3x9",
			count: 14,
			exclude: ["movies.mood-cozy.genre-comedy", "shows.mood-dark.genre-crime"],
			personal: false,
		},
	)
	assert.deepEqual(deal(""), {
		keep: null,
		seed: "fresh",
		count: 8,
		exclude: [],
		personal: false,
	})
	assert.equal(deal("seed=<script>").seed, "fresh")
	assert.equal(deal(`seed=${"a".repeat(41)}`).seed, "fresh")
	assert.equal(deal("count=0").count, 1)
	assert.equal(deal("count=9999").count, 40)
	assert.equal(deal("count=abc").count, 8)
	assert.equal(deal("count=-5").count, 8)
	assert.equal(deal("count=1e3").count, 8)
	assert.deepEqual(deal("exclude=,UPPER,ok.mood-x.genre-y,a b,../../etc").exclude, [
		"ok.mood-x.genre-y",
	])
	const many = Array.from({ length: 500 }, (_, i) => `movies.mood-a.genre-g${i}`).join(",")
	assert.equal(deal(`exclude=${many}`).exclude.length, 200)
	assert.equal(deal("personal=1").personal, true)
	assert.equal(deal("personal=true").personal, false)
	assert.equal(deal("keep=movies.mood-funny").keep, "movies.mood-funny")
	assert.equal(deal("keep=shows.trope-anti-hero").keep, "shows.trope-anti-hero")
	// A kept tag is one tag of a kind.
	assert.equal(deal("keep=movies.mood-funny.genre-comedy").keep, null)
	assert.equal(deal("keep=mood-funny").keep, null)
	assert.equal(deal("keep=movies.MOOD").keep, null)
})

test("a roll's request: an id that can be one, and a bounded page", () => {
	assert.deepEqual(rollQuery(params("id=movies.mood-cozy.genre-comedy")), {
		id: "movies.mood-cozy.genre-comedy",
		page: 1,
	})
	assert.deepEqual(rollQuery(params("id=movies.mood-cozy.genre-comedy&page=3")), {
		id: "movies.mood-cozy.genre-comedy",
		page: 3,
	})
	assert.equal(rollQuery(params("id=movies.mood-cozy.genre-comedy&page=0"))?.page, 1)
	assert.equal(rollQuery(params("id=movies.mood-cozy.genre-comedy&page=99999"))?.page, 200)
	assert.equal(rollQuery(params("id=movies.mood-cozy.genre-comedy&page=2.5"))?.page, 1)
	assert.equal(rollQuery(params("")), null)
	assert.equal(rollQuery(params("id=Movies.Mood-Cozy")), null)
	assert.equal(rollQuery(params(`id=${"a".repeat(201)}`)), null)
	assert.equal(rollQuery(params("id=movies.mood-cozy%0A")), null)
})

test("a tag menu's request: a roll's id, a tag's place or add, and a short search", () => {
	assert.deepEqual(tagChoicesQuery(params("id=movies.mood-cozy.genre-comedy&slot=1")), {
		id: "movies.mood-cozy.genre-comedy",
		slot: 1,
		q: "",
	})
	assert.deepEqual(
		tagChoicesQuery(params("id=movies.mood-cozy.genre-comedy&slot=add&q=%20narr%20")),
		{
			id: "movies.mood-cozy.genre-comedy",
			slot: "add",
			q: "narr",
		},
	)
	assert.equal(
		tagChoicesQuery(params(`id=movies.mood-cozy.genre-comedy&slot=0&q=${"x".repeat(500)}`))?.q
			.length,
		100,
	)
	for (const query of [
		"slot=0",
		"id=movies.mood-cozy.genre-comedy",
		"id=movies.mood-cozy.genre-comedy&slot=3",
		"id=movies.mood-cozy.genre-comedy&slot=-1",
		"id=movies.mood-cozy.genre-comedy&slot=01",
		"id=movies.mood-cozy.genre-comedy&slot=ADD",
		"id=bad id&slot=0",
	])
		assert.equal(tagChoicesQuery(params(query)), null, query)
})

test("a member list's deal: Your shows, the Wishlist or For you, and only title keys left out", () => {
	assert.deepEqual(memberListQuery(params("list=wishlist&shown=1000000000603,2000000001399")), {
		list: "wishlist",
		shown: [1000000000603, 2000000001399],
	})
	assert.deepEqual(memberListQuery(params("list=forYou")), { list: "forYou", shown: [] })
	assert.deepEqual(memberListQuery(params("list=shows&shown=2000000001399")), {
		list: "shows",
		shown: [2000000001399],
	})
	for (const query of [
		"",
		"list=continue",
		"list=hot",
		"list=popular",
		"list=WISHLIST",
		"list=wishlist,forYou",
	])
		assert.equal(memberListQuery(params(query)), null, query)
	// Anything that can't be a title's key is dropped; a key named twice counts once.
	assert.deepEqual(
		memberListQuery(
			params(
				"list=wishlist&shown=1000000000603,1000000000603,603,3000000000001,1e12,-1000000000603,abc,10000000006030",
			),
		)?.shown,
		[1000000000603],
	)
	const many = Array.from({ length: 500 }, (_, i) => 1e12 + i).join(",")
	assert.equal(memberListQuery(params(`list=forYou&shown=${many}`))?.shown.length, 40)
})

test("a member list's deal has its own limit, by the minute and by the hour", async () => {
	const { limiter, taken } = allowing()
	assert.equal(await refuseStartRead(get(), "member-list", limiter), null)
	assert.equal(taken[0].name, "start-member-list")
	assert.deepEqual(taken[0].windows, START_LIMITS["member-list"])
	assert.equal(START_LIMITS["member-list"].length, 2)
	const refused = await refuseStartRead(get({ "Sec-Fetch-Site": "cross-site" }), "member-list", {
		take: async () => ({ allowed: true }),
	})
	assert.equal(refused?.status, 403)
})
