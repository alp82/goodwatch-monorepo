import assert from "node:assert/strict"
import { test } from "node:test"
import { build } from "esbuild"
import { listEvent, ratedEvent } from "../../domain/activity.ts"

/** The store bundled against a scripted Crate that records statements and can be made to fail. */
async function store() {
	const result = await build({
		stdin: {
			contents: `export * from "./app/server/community/activity-store.server"; export { db } from "~/utils/crate"`,
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		plugins: [
			{
				name: "isolated",
				setup(builder) {
					builder.onResolve({ filter: /activity-cache.server/ }, () => ({
						path: "cache",
						namespace: "cache",
					}))
					builder.onLoad({ filter: /.*/, namespace: "cache" }, () => ({
						contents:
							'import {db} from "~/utils/crate"; export const resetActivity=async()=>{db.resets++}',
					}))
					builder.onResolve({ filter: /^~\/utils\/crate$/ }, () => ({
						path: "crate",
						namespace: "stub",
					}))
					builder.onResolve({ filter: /^~\// }, (args) => ({
						path: `${process.cwd()}/app/${args.path.slice(2)}.ts`,
					}))
					builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
						contents: `export const db={writes:[],fail:false}
export const execute=async(sql,args)=>{if(db.fail)throw Error("RelationUnknown");db.writes.push([sql,args]);return {rowcount:1}}
export const insertRows=async(table,columns,rows,opts)=>{if(db.fail)throw Error("MissingPrivilegeException");db.writes.push([table,columns,rows,opts]);return {rowcount:rows.length,statements:1}}`,
						loader: "js",
					}))
				},
			},
		],
	})
	const url =
		"data:text/javascript;base64," + Buffer.from(result.outputFiles[0].text).toString("base64")
	// The same bundle imports as the same module, so each test starts from a clean database.
	const mod = await import(url)
	mod.db.writes = []
	mod.db.fail = false
	mod.db.resets = 0
	return mod
}

const T = Date.UTC(2026, 11, 10)

test("events insert keyed by member and id, with no score, text or visibility", async () => {
	const { db, recordEvents } = await store()
	assert.equal(await recordEvents("u1", [ratedEvent("movie", 603, T), listEvent("L1", T)]), 2)
	assert.equal(db.resets, 1)
	const [table, columns, rows, opts] = db.writes[0]
	assert.equal(table, "member_event")
	assert.deepEqual(columns, [
		"user_id",
		"id",
		"kind",
		"media_type",
		"tmdb_id",
		"subject",
		"occurred_at",
	])
	assert.deepEqual(opts, { conflict: ["user_id", "id"] })
	assert.deepEqual(rows, [
		["u1", "rated:movie:603", "rated", "movie", 603, null, new Date(T)],
		["u1", "list:L1", "list", null, null, "L1", new Date(T)],
	])
	assert.equal(await recordEvents("u1", []), 0)
	assert.equal(db.writes.length, 1)
})

test("a failed activity write never throws into the producer", async (t) => {
	const { db, recordEvents, recordEvent } = await store()
	const warned = t.mock.method(console, "warn", () => {})
	db.fail = true
	assert.equal(await recordEvents("u1", [ratedEvent("movie", 603, T)]), 0)
	// Fire and forget returns at once, before the write settles.
	assert.equal(recordEvent("u1", ratedEvent("movie", 604, T)), undefined)
	await new Promise((r) => setImmediate(r))
	assert.equal(warned.mock.calls.length, 2)
})

test("account deletion is keyed by member; the nightly purge keeps 90 days", async () => {
	const { db, deleteEvents, purgeEvents } = await store()
	await deleteEvents("u1")
	await purgeEvents(T)
	assert.deepEqual(db.writes, [
		// A fire-and-forget event written a moment ago is only visible to a DELETE after a refresh.
		["REFRESH TABLE doc.member_event", []],
		["DELETE FROM doc.member_event WHERE user_id = ?", ["u1"]],
		["DELETE FROM doc.member_event WHERE occurred_at < ?", [new Date(T - 90 * 86_400_000)]],
	])
})
