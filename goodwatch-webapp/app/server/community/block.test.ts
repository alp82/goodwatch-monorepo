import assert from "node:assert/strict"
import { test } from "node:test"
import { fixture } from "./fixture.ts"
const status = (n: number) => (e: unknown) => e instanceof Response && e.status === n
test("only the blocker gets the undo notice, guests bypass blocks", async () => {
	const { guardProfile, db } = await fixture("block")
	await guardProfile(null, "ana")
	assert.equal(db.reads, undefined)
	db.rows.push([{ blocked_id: "ana" }], [], [], [{ blocked_id: "me" }])
	await assert.rejects(guardProfile("me", "ana"), status(403))
	await assert.rejects(guardProfile("me", "ana"), status(404))
})
test("block needs no handle or scores, rejects self, deleted and over limit", async () => {
	const { block, unblock, db } = await fixture("block")
	await assert.rejects(block("me", "me"), status(400))
	await assert.rejects(block("me", "gone"), status(404))
	db.limited = true
	await assert.rejects(block("me", "ana"), status(429))
	assert.equal(db.writes.length, 0)
	db.limited = false
	await block("nohandle", "ana")
	assert.match(db.writes[0][0], /INSERT INTO doc.user_block/)
	assert.deepEqual(db.limits[0][2], [{ limit: 50, seconds: 86400 }])
	await unblock("nohandle", "ana")
	assert.ok(db.writes.some(([sql]: [string]) => sql.startsWith("DELETE FROM doc.user_block")))
	assert.equal(db.limits.length, 2)
})
test("hidden members include both directions", async () => {
	const { hiddenFrom, db } = await fixture("block")
	db.rows.push([
		{ blocker_id: "me", blocked_id: "ana" },
		{ blocker_id: "bob", blocked_id: "me" },
	])
	assert.deepEqual(await hiddenFrom("me"), new Set(["ana", "bob"]))
})

test("filter signed-in palette results after the shared cache without mutating guest answers", async () => {
	const { loader, db } = await fixture("palette")
	db.answer = {
		groups: [
			{
				key: "members",
				total: 3,
				items: ["ana", "bob", "max"].map((name) => ({ label: "@" + name })),
			},
		],
	}
	const request = new Request("https://goodwatch.app/api/command-palette?q=an")
	db.viewer = "viewer"
	db.rows.push([{ handle: "ana" }, { handle: "max" }])
	const signedIn = await (await loader({ request })).json()
	assert.match(db.reads[0][0], /UNION ALL.*b.blocked_id = \?/)
	assert.deepEqual(db.reads[0][1], ["viewer", "viewer"])
	assert.deepEqual(signedIn.groups, [{ key: "members", total: 1, items: [{ label: "@bob" }] }])
	db.viewer = null
	assert.equal((await (await loader({ request })).json()).groups[0].items.length, 3)
})

test("community actions require a same-site POST, a session and a boolean", async () => {
	const { communityAction, db } = await fixture("action")
	const action = communityAction(async (user: { id: string }) => ({ id: user.id }))
	const post = (on: unknown, site = "same-origin") =>
		action({
			request: new Request("https://goodwatch.app/api/block", {
				method: "POST",
				headers: { "sec-fetch-site": site },
				body: JSON.stringify({ on, handle: "ana", id: "spoof" }),
			}),
		})
	assert.equal(
		(await action({ request: new Request("https://goodwatch.app/api/block") })).status,
		405,
	)
	assert.equal((await post(true, "cross-site")).status, 403)
	assert.equal((await post(true)).status, 401)
	db.viewer = "me"
	assert.equal((await post("false")).status, 400)
	assert.deepEqual(await (await post(true)).json(), { id: "me" })
})
