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
	assert.match(
		db.reads[0][0],
		/visibility = 'public'.*deleted_at IS NULL.*collection_metadata IS NULL.*ORDER BY created_at DESC/s,
	)
	db.viewer = "me"
	db.rows.push(cards, blocks, people, settings)
	assert.deepEqual(await read(), ["ant", "sue"])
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

test("even all-hidden results use one bounded candidate batch and check blocks only for those ids", async () => {
	for (const part of ["q=an", "part=lists"]) {
		const { loader, db } = await fixture("members")
		db.viewer = "me"
		const people = Array.from({ length: 200 }, (_, i) => profile("ann" + i, 0))
		db.rows.push(people, [], people, [])
		assert.deepEqual(
			await (await loader(request(part))).json(),
			part === "q=an" ? { members: [] } : { lists: [] },
		)
		assert.equal(db.reads.length, 4)
		const [sql, args] = db.reads[1]
		assert.match(
			sql,
			/blocker_id = \? AND blocked_id = ANY\(\?\).*blocked_id = \? AND blocker_id = ANY\(\?\).*LIMIT 400/s,
		)
		assert.equal(args[1].length, 200)
		assert.deepEqual(args[1], args[3])
		if (part === "part=lists") {
			assert.doesNotMatch(db.reads[0][0], /OFFSET/)
			assert.match(db.reads[0][0], /LIMIT 200/)
		}
	}
})
