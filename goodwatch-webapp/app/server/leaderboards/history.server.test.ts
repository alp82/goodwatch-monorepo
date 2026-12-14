import assert from "node:assert/strict"
import test from "node:test"
import type { Tally } from "../../domain/leaderboards.ts"
import { pastTallies, saveValues } from "./history.server.ts"

const at = (iso: string) => Date.parse(iso)
const tally = (reviews: Record<string, number> = {}): Tally => ({
	reviews,
	helpful: {},
	calls: {},
	lists: {},
	finished: {},
	seasons: {},
	gems: {},
})
const snapshot = (builtAt: number) => ({
	v: 2 as const,
	builtAt,
	ranges: {
		week: { start: at("2026-12-07T00:00:00Z"), end: 0, tally: tally({ a: 2 }) },
		month: { start: at("2026-12-01T00:00:00Z"), end: 0, tally: tally({ a: 5, b: 0 }) },
		season: { start: at("2026-12-01T00:00:00Z"), end: 0, tally: tally() },
	},
})

test("the hourly save upserts each current period's counts, then clears rows that dropped out", async () => {
	const calls: { sql: string; params: unknown[] }[] = []
	const built = at("2026-12-13T12:00:00Z")
	await saveValues(snapshot(built), async (sql, params = []) => {
		calls.push({ sql, params })
	})
	const inserts = calls.filter((c) => c.sql.startsWith("INSERT INTO doc.leaderboard_value"))
	assert.equal(inserts.length, 1)
	assert.match(inserts[0].sql, /ON CONFLICT \(period,period_start,category,user_id\) DO UPDATE/)
	// Zeros aren't stored: week a=2 and month a=5 only.
	assert.deepEqual(
		chunks(inserts[0].params, 6).map((r) => [r[0], r[2], r[3], r[4]]),
		[
			["week", "reviews", "a", 2],
			["month", "reviews", "a", 5],
		],
	)
	const deletes = calls.filter((c) => c.sql.startsWith("DELETE FROM doc.leaderboard_value"))
	assert.equal(deletes.length, 3)
	for (const d of deletes) assert.equal((d.params[2] as Date).getTime(), built)
})

test("the save refreshes the table between its upserts and its deletes, so a delete never sees a row's old stamp", async () => {
	// A Crate DELETE ... WHERE matches against the last refresh: without one, a row this save just updated still
	// shows its previous updated_at and would be deleted by id.
	const sqls: string[] = []
	await saveValues(snapshot(at("2026-12-13T12:00:00Z")), async (sql) => {
		sqls.push(sql)
	})
	const refresh = sqls.indexOf("REFRESH TABLE doc.leaderboard_value")
	const lastInsert = sqls.map((s) => s.startsWith("INSERT")).lastIndexOf(true)
	const firstDelete = sqls.findIndex((s) => s.startsWith("DELETE"))
	assert.ok(refresh > lastInsert, "refresh after the last upsert")
	assert.ok(refresh < firstDelete, "refresh before the first delete")
})

test("past periods come back newest first as tallies; an empty middle period breaks nothing", async () => {
	const nov = at("2026-11-01T00:00:00Z")
	const sep = at("2026-09-01T00:00:00Z")
	const rows = [
		{ period_start: nov, category: "reviews", user_id: "a", value: 4 },
		{ period_start: nov, category: "gems", user_id: "b", value: 1 },
		{ period_start: sep, category: "reviews", user_id: "a", value: 9 },
	]
	const past = await pastTallies("month", at("2026-12-01T00:00:00Z"), 3, async () => rows)
	assert.ok(past)
	assert.equal(past.length, 3)
	assert.deepEqual(past[0].tally.reviews, { a: 4 })
	assert.deepEqual(past[0].tally.gems, { b: 1 })
	assert.deepEqual(past[1].tally.reviews, {})
	assert.deepEqual(past[2].tally.reviews, { a: 9 })
})

test("no history yet: nothing saved for the period before means no history at all", async () => {
	const oct = at("2026-10-01T00:00:00Z")
	const rows = [{ period_start: oct, category: "reviews", user_id: "a", value: 4 }]
	assert.equal(await pastTallies("month", at("2026-12-01T00:00:00Z"), 3, async () => rows), null)
	assert.equal(await pastTallies("month", at("2026-12-01T00:00:00Z"), 3, async () => []), null)
})

test("a failed read (no table yet, Crate down) is no history, not an error", async () => {
	const past = await pastTallies("week", at("2026-12-07T00:00:00Z"), 2, async () => {
		throw new Error("RelationUnknown")
	})
	assert.equal(past, null)
})

function chunks<T>(list: T[], n: number) {
	const out: T[][] = []
	for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n))
	return out
}
