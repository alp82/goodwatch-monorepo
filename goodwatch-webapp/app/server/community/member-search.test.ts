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
	db.rows.push([...live, profile("andrea")], live, [])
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
	assert.deepEqual(data.members[1].match, { shared: 17, percent: 80 })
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
	db.rows.push(blocks, cards, people, settings)
	assert.deepEqual(await read(), ["ant", "sue"])
})
