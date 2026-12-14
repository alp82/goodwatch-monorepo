import assert from "node:assert/strict"
import { test } from "node:test"
import { fixture } from "./fixture.ts"

const profile = (handle: string, created_at = Date.UTC(2026, 11)) => ({
	user_id: handle,
	handle,
	created_at,
})
const request = (query: string) => ({
	request: new Request("https://goodwatch.app/api/community/members?" + query),
})
const blocks = [
	{ blocker_id: "me", blocked_id: "anna" },
	{ blocker_id: "andy", blocked_id: "me" },
]
test("handle snapshot ranks prefixes first and rechecks blocks, live handles and the profiles strip per viewer", async () => {
	const { loader, db } = await fixture("members")
	const live = [
		profile("brian"),
		profile("anna"),
		profile("andy"),
		profile("ant"),
		profile("angel", 0),
	]
	db.rows.push(
		[...live, profile("andrea")].sort((a, b) => a.handle.localeCompare(b.handle)),
		live,
		[],
	)
	const guest = await loader(request("q=%40AN"))
	assert.equal(guest.headers.get("Cache-Control"), "public, max-age=60")
	assert.equal(guest.headers.get("Vary"), "Cookie")
	const { members } = await guest.json()
	assert.deepEqual(
		members.map((m: { handle: string }) => m.handle),
		["andy", "anna", "ant", "brian"],
	)
	assert.ok(members.every((m: object) => !("user_id" in m) && !("match" in m)))
	assert.match(db.reads[0][0], /deleted_at IS NULL/)
	db.viewer = "me"
	db.rows.push(
		blocks,
		live,
		[{ user_id: "angel", key: "profile_public_notice_seen", value: "yes" }],
		[{ id: "ant" }],
		[],
	)
	const signed = await loader(request("q=an"))
	assert.equal(signed.headers.get("Cache-Control"), "private, no-store")
	const data = await signed.json()
	assert.deepEqual(
		data.members.map((m: { handle: string }) => m.handle),
		["angel", "ant", "brian"],
	)
	assert.deepEqual(data.members[1].match, { shared: 0, percent: 99 })
	assert.equal(data.members[2].match, null)
	assert.equal(data.members[1].state, "following")
	assert.deepEqual(await (await loader(request("q=@"))).json(), { members: [] })
})
test("newest public share cards respect the maker's Lists audience and blocks, independently of Activity", async () => {
	const { loader, db } = await fixture("members")
	const people = [
		profile("anna"),
		profile("andy"),
		profile("ant"),
		profile("brian"),
		profile("sue"),
		profile("older", 0),
	]
	const cards = people.map(({ user_id }) => ({
		user_id,
		id: user_id,
		title: user_id,
		items: [],
		design: "stack",
		theme: "ember",
		created_at: 1000,
	}))
	const settings = ["members", "me", "everyone"].map((lists, i) => ({
		user_id: people[i + 2].user_id,
		key: "profile_visibility",
		value: JSON.stringify({ lists, activity: "me" }),
	}))
	db.rows.push(cards, people, settings)
	const read = async () =>
		(await (await loader(request("part=lists"))).json()).lists.map(
			(row: { handle: string }) => row.handle,
		)
	assert.deepEqual(await read(), ["anna", "andy", "sue"])
	assert.equal(db.reads.length, 3)
	assert.match(
		db.reads[0][0],
		/visibility = 'public'.*deleted_at IS NULL.*collection_metadata IS NULL.*ORDER BY created_at DESC/s,
	)
	db.viewer = "me"
	db.rows.push(cards, blocks, people, settings)
	assert.deepEqual(await read(), ["ant", "sue"])
	assert.equal(db.reads.length, 3 + 4)
})

test("one stored taste batch and one keyed score read for six search hits", async () => {
	const { loader, db } = await fixture("members")
	db.viewer = "me"
	const ids = ["alice", "allan", "alma", "aloe", "alvin", "alex"]
	const people = ids.map((id) => profile(id))
	const score = (user_id: string, media_type: string) => ({
		user_id,
		media_type,
		tmdb_id: 42,
		score: 9,
	})
	db.rows.push(
		people,
		[],
		people,
		[],
		[],
		[],
		[score("me", "movie"), score("alice", "movie"), score("allan", "show")],
	)
	const { members } = await (await loader(request("q=al"))).json()
	assert.equal(members.length, 6)
	assert.equal(db.tasteBatches?.length, 1)
	assert.deepEqual(new Set(db.tasteBatches[0]), new Set(["me", ...ids]))
	const reads = db.reads.filter(([sql]: [string]) => sql.includes("user_score"))
	assert.equal(reads.length, 1)
	assert.match(reads[0][0], /WHERE user_id = ANY\(\?\).*LIMIT \d+/)
	assert.doesNotMatch(reads[0][0], /JOIN/i)
	assert.deepEqual(new Set(reads[0][1][0]), new Set(["me", ...ids]))
	assert.deepEqual(members.find((m: { handle: string }) => m.handle === "alice").match, {
		shared: 1,
		percent: 99,
	})
	assert.equal(members.find((m: { handle: string }) => m.handle === "allan").match.shared, 0)
})

test("follow reads are restricted to the displayed peers in both directions", async () => {
	const { loader, db } = await fixture("members")
	db.viewer = "anna"
	const people = ["andy", "anna", "ant"].map((id) => profile(id))
	db.rows.push(people, [], people, [], [{ id: "ant" }], [{ id: "ant" }, { id: "andy" }])
	const { members } = await (await loader(request("q=an"))).json()
	assert.deepEqual(
		members.map((m: { state?: string }) => m.state),
		["followsYou", undefined, "friends"],
	)
	const edges = db.reads.filter(([sql]: [string]) => sql.includes("user_follow"))
	assert.equal(edges.length, 2)
	for (const [sql, args] of edges) {
		assert.match(sql, /AND follow(er|ee)_id = ANY\(\?\) LIMIT 2/)
		assert.deepEqual(args, ["anna", ["andy", "ant"]])
	}
})

test("even all-hidden results stop after two bounded pages and check blocks only for those ids", async () => {
	for (const part of ["q=an", "part=lists"]) {
		const { loader, db } = await fixture("members")
		db.viewer = "me"
		const size = part === "q=an" ? 256 : 224
		const people = Array.from({ length: size }, (_, i) => profile("ann" + i, 0))
		const lists = part === "part=lists"
		db.rows.push(lists ? people.slice(0, 128) : people, [], people.slice(0, 128), [])
		if (lists) db.rows.push(people.slice(128))
		db.rows.push([], people.slice(128), [])
		assert.deepEqual(
			await (await loader(request(part))).json(),
			part === "q=an" ? { members: [] } : { lists: [] },
		)
		assert.equal(db.reads.length, lists ? 8 : 7)
		const keys = db.reads.slice(1).reduce((sum: number, [query, params]: [string, string[][]]) => {
			if (query.includes("doc.user_list")) return sum
			if (query.includes("doc.user_profile")) return sum + params[0].length
			return sum + Number(query.split(" LIMIT ")[1])
		}, 0)
		assert.ok(keys <= 1600)
		const [sql, args] = db.reads[1]
		assert.match(
			sql,
			/blocker_id = \? AND blocked_id = ANY\(\?\).*blocked_id = \? AND blocker_id = ANY\(\?\).*LIMIT 256/s,
		)
		assert.equal(args[1].length, 128)
		assert.deepEqual(args[1], args[3])
		if (part === "part=lists") {
			assert.doesNotMatch(db.reads[0][0], /OFFSET/)
			assert.match(db.reads[0][0], /LIMIT 128/)
			assert.match(db.reads[4][0], /created_at < .*created_at = .*id > .*LIMIT 96/)
			assert.doesNotMatch(db.reads[4][0], /items|OFFSET/)
		}
	}
})

test("visibility checks continue past 200 excluded candidates but hydrate only eligible hits", async () => {
	for (const part of ["q=an", "part=lists"]) {
		const { loader, db } = await fixture("members")
		const hidden = Array.from({ length: 200 }, (_, i) => profile("ann" + i, 0))
		const visible = Array.from({ length: 10 }, (_, i) => profile("brian" + i))
		const candidates = [...hidden, ...visible].map((p) => ({
			...p,
			id: p.user_id,
			items: [],
			created_at: 1000,
		}))
		db.rows.push(
			part === "part=lists" ? candidates.slice(0, 128) : candidates,
			hidden.slice(0, 128),
			[],
		)
		if (part === "part=lists") db.rows.push(candidates.slice(128))
		db.rows.push([...hidden.slice(128), ...visible], [])
		if (part === "part=lists") db.rows.push(candidates.slice(200, 208))
		const data = await (await loader(request(part))).json()
		const limit = part === "q=an" ? 6 : 8
		assert.deepEqual(
			(data.members ?? data.lists).map((r: { handle: string }) => r.handle),
			visible.slice(0, limit).map((r) => r.handle),
		)
		assert.equal(
			db.reads.filter(([sql]: [string]) => sql.includes("doc.user_profile WHERE user_id")).length,
			2,
		)
		if (part === "part=lists") {
			assert.deepEqual(db.reads[3][1], [1000, 1000, "ann127"])
			const [sql, args] = db.reads.at(-1)
			assert.match(sql, /id = ANY.*visibility = 'public'.*deleted_at IS NULL.*LIMIT 8/s)
			assert.equal(args[0].length, 8)
		}
	}
})
