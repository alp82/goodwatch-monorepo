import test from "node:test"
import assert from "node:assert/strict"
import { directJournal, JOURNAL_COLUMNS, JOURNAL_TABLE } from "./journal-write.ts"
import { receipt, type Change } from "./activity.ts"

const decision: Change = {
	kind: "feature",
	source: "yepwatch",
	token: "room:1:5",
	type: "movie",
	id: 3,
	at: 5,
}

test("a direct journal stores event rows and recounts only after a new row", async () => {
	const inserts: unknown[][][] = []
	const recounted: string[] = []
	let stored = 1
	const write = directJournal(
		async (rows) => {
			inserts.push(rows)
			return stored
		},
		(user) => recounted.push(user),
	)
	await write("member-1", [decision, { type: "movie", id: 3, at: 6, source: "web", score: 8 }])
	assert.equal(JOURNAL_TABLE, "user_badge_activity")
	assert.deepEqual(JOURNAL_COLUMNS, [
		"user_id",
		"event_id",
		"kind",
		"logged_at",
		"by_import",
		"payload",
	])
	// Scores need the facts snapshot only the page role can read; this writer stores event rows alone.
	assert.deepEqual(inserts, [
		[["member-1", receipt(decision), "feature", 5, false, JSON.stringify(decision)]],
	])
	assert.deepEqual(recounted, ["member-1"])
	stored = 0
	await write("member-1", [decision])
	assert.deepEqual(recounted, ["member-1"])
	await write("member-1", [{ type: "movie", id: 3, at: 6, source: "web", score: 8 }])
	assert.equal(inserts.length, 2)
})

test("a refused journal write (no grant yet) never fails the caller", async () => {
	const write = directJournal(
		async () => {
			throw new Error("MissingPrivilegeException")
		},
		() => assert.fail("no recount"),
	)
	await write("member-1", [decision])
})
test("the SQL insert skips stored rows and reports only new ones", async () => {
	const { sqlJournalInsert } = await import("./journal-write.ts")
	const sent: { stmt: string; args: unknown[] }[] = []
	const insert = sqlJournalInsert(async (stmt, args = []) => {
		sent.push({ stmt, args })
		return { rows: [], rowcount: 1 }
	})
	assert.equal(
		await insert([
			["u", "e1", "feature", 5, false, "{}"],
			["u", "e2", "open", 6, false, "{}"],
		]),
		1,
	)
	assert.equal(
		sent[0].stmt,
		"INSERT INTO doc.user_badge_activity (user_id,event_id,kind,logged_at,by_import,payload) VALUES (?,?,?,?,?,?),(?,?,?,?,?,?) ON CONFLICT (user_id,event_id) DO NOTHING",
	)
	assert.deepEqual(sent[0].args, [
		"u",
		"e1",
		"feature",
		5,
		false,
		"{}",
		"u",
		"e2",
		"open",
		6,
		false,
		"{}",
	])
})
