import assert from "node:assert/strict"
import { test } from "node:test"
import { fixture } from "./fixture.ts"
import { followStateOf } from "../../domain/community.ts"
const me = { id: "me", email_confirmed_at: "2026-01-02" }
const yes = [{ n: 1 }]
const ten = [{ n: 10 }]
const status = (n: number) => (e: unknown) => e instanceof Response && e.status === n
test("Friends is exactly the two directed rows", () => {
	assert.deepEqual(
		[false, true].flatMap((a) => [false, true].map((b) => followStateOf(a, b))),
		["none", "followsYou", "following", "friends"],
	)
})
test("gate checks session email, live handle and whole titles with scores", async () => {
	const { db, followGate } = await fixture("gate")
	db.rows.push([{ n: 9 }], ten)
	assert.deepEqual(await followGate({ id: "nohandle" }), {
		ok: false,
		missing: ["handle", "email", "scores"],
		scored: 9,
	})
	assert.match(
		db.reads[0][0],
		/FROM doc.user_score WHERE user_id = \? AND score IS NOT NULL AND media_type IN \('movie', 'show'\)/,
	)
	assert.deepEqual(await followGate(me), { ok: true })
})
test("self, deleted, either block and missing gate stop before writes and limits", async () => {
	const { db, follow } = await fixture("follow")
	await assert.rejects(follow(me, "me"), status(400))
	await assert.rejects(follow(me, "gone"), status(404))
	db.rows.push(yes, [], [], yes, [], [], [], [], [{ n: 6 }])
	await assert.rejects(follow(me, "ana"), status(404))
	await assert.rejects(follow(me, "ana"), status(404))
	await assert.rejects(follow(me, "ana"), status(403))
	assert.deepEqual(db.events, [["me", "follow gate shown", { missing: ["scores"] }]])
	assert.deepEqual(db.writes, [])
	assert.deepEqual(db.limits, [])
})
test("existing mutual survives score drop, unfollow still works and charges only the pair", async () => {
	const { db, follow, unfollow } = await fixture("follow")
	db.rows.push([], [], yes, yes, yes, [], [], yes, yes, [])
	assert.equal((await follow(me, "ana")).state, "friends")
	assert.equal(db.writes.length, 0)
	assert.equal(db.inbox, undefined, "an existing follow adds no Inbox line")
	assert.equal((await unfollow(me, "ana")).state, "followsYou")
	assert.equal(db.limits.length, 1)
	assert.deepEqual(db.limits[0][2], [{ limit: 5, seconds: 86400 }])
	assert.match(db.writes[0][0], /^DELETE/)
})
test("follow back, account cap and new follow windows", async () => {
	const { db, follow } = await fixture("follow")
	db.rows.push([], [], [], yes, ten, [{ n: 1000 }])
	await assert.rejects(follow(me, "ana"), status(403))
	assert.equal(db.writes.length, 0)
	db.rows.push([], [], [], yes, ten, [], [], [], yes, yes)
	assert.deepEqual(await follow(me, "ana"), { state: "friends", followers: 1 })
	assert.deepEqual(db.inbox, [["ana", { kind: "follow", actorId: "me" }]])
	assert.ok(
		db.limits.some(
			([, , windows]: [string, string, unknown[]]) =>
				windows.length === 2 &&
				JSON.stringify(windows) ===
					JSON.stringify([
						{ limit: 30, seconds: 3600 },
						{ limit: 100, seconds: 86400 },
					]),
		),
	)
})
test("a concurrent block rolls back the insert", async () => {
	const { db, follow } = await fixture("follow")
	db.rows.push([], [], [], [], ten, [], [], yes)
	await assert.rejects(follow(me, "ana"), status(404))
	assert.match(db.writes[0][0], /^INSERT/)
	assert.ok(db.writes.some(([sql]: [string]) => sql.startsWith("DELETE FROM doc.user_follow")))
})
test("block ends both follows and unblock never inserts them again", async () => {
	const { db, block, unblock } = await fixture("block")
	await block("me", "ana")
	await unblock("me", "ana")
	assert.deepEqual(
		db.writes
			.filter(([sql]: [string]) => sql.startsWith("DELETE FROM doc.user_follow"))
			.map(([, args]: [string, string[]]) => args),
		[
			["me", "ana"],
			["ana", "me"],
		],
	)
	assert.equal(db.writes.filter(([sql]: [string]) => sql.startsWith("INSERT")).length, 1)
})

test("pair throttling prevents removals and gives a retry time", async () => {
	const { unfollow, db } = await fixture("follow")
	db.limited = true
	db.rows.push([], [], yes, [])
	await assert.rejects(
		unfollow(me, "ana"),
		(e: unknown) =>
			e instanceof Response && e.status === 429 && e.headers.get("Retry-After") === "42",
	)
	assert.equal(db.writes.length, 0)
})
