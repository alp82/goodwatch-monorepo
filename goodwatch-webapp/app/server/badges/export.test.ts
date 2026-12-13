import test from "node:test"
import assert from "node:assert/strict"
import { completeExport } from "./export.ts"
import type { Change } from "./activity.ts"
test("successful private export counts ten distinct titles only, retries have the same receipt", async () => {
	const rows = Array.from({ length: 10 }, (_, i) => ({
		media_type: "movie",
		tmdb_id: i + 1,
		score: 8,
	}))
	const result: Change[] = []
	const save = async (row: Change) => {
		result.push(row)
	}
	const data = {
		scores: rows.slice(0, 9),
		watches: [{ ...rows[0], origin: "single" }],
		parts: [],
		wishlist: [],
		lists: [],
		states: [],
	}
	const run = () => completeExport(async () => data, save)
	await run()
	assert.equal(result.length, 0)
	await assert.rejects(
		completeExport(async () => {
			throw new Error("failed")
		}, save),
	)
	assert.equal(result.length, 0)
	data.scores = rows
	await completeExport(async () => data, save, new Set(["movie:10"]))
	assert.equal(result.length, 0)
	const response = await run()
	assert.equal((await response.json()).scores.length, 10)
	assert.match(response.headers.get("Cache-Control")!, /no-store/)
	await run()
	assert.equal(result[0].token, result[1].token)
	assert.equal(result[0].source, "export")
})
