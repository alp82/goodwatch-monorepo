import assert from "node:assert/strict"
import { test } from "node:test"
import { fixture } from "./fixture.ts"

test("direct access to every tab is owner-only before reading any relationships", async () => {
	const { loadFollows, db } = await fixture("lists")
	for (const tab of ["following", "followers", "friends"]) {
		for (const viewer of [null, "bob", "nohandle"]) {
			await assert.rejects(
				loadFollows(viewer, "ana", new URLSearchParams({ tab })),
				(e: unknown) => e instanceof Response && e.status === 404,
			)
		}
	}
	assert.equal(db.reads, undefined)
})
const out = [{ id: "bob" }, { id: "friend" }, { id: "hidden" }]
const incoming = [{ id: "friend" }, { id: "private" }, { id: "blocked" }]
const blocks = [
	{ blocker_id: "hidden", blocked_id: "ana" },
	{ blocker_id: "ana", blocked_id: "blocked" },
]
test("private lists derive Friends, omit either block, hide matches with private scores and expose no ids", async () => {
	const { loadFollows, db } = await fixture("lists")
	for (const [tab, names] of [
		["following", ["bob", "friend"]],
		["followers", ["friend", "private"]],
		["friends", ["friend"]],
	] as const) {
		db.rows.push(out, incoming, blocks)
		const page = await loadFollows("ana", "ana", new URLSearchParams({ tab }))
		assert.deepEqual(
			page.rows.map((r: { handle: string }) => r.handle),
			names,
		)
		for (const row of page.rows) {
			assert.equal(
				row.state,
				row.handle === "friend" ? "friends" : row.handle === "bob" ? "following" : "followsYou",
			)
			assert.equal(row.match?.shared, row.handle === "private" ? undefined : 17)
			assert.equal("id" in row || "userId" in row, false)
		}
	}
})
test("public totals are numbers only, including zero", async () => {
	const { followCounts, db } = await fixture("follow")
	db.rows.push([{ n: 0 }], [{ n: 2 }])
	assert.deepEqual(await followCounts("ana"), { followers: 0, following: 2 })
	assert.match(db.reads[0][0], /WHERE followee_id =/)
	assert.match(db.reads[1][0], /WHERE follower_id =/)
})
