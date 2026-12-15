import { test } from "node:test"
import assert from "node:assert/strict"
import { ratings } from "./score-reads.server.ts"

test("Aligned season summaries use the public weighted season scores and wait for selection to load the grid", async () => {
	const reads: string[] = []
	const grid = async ({ showId }: { showId: string }) => {
		reads.push(showId)
		return null
	}
	const layout = async () => ({
		catalog: 2,
		seasons: [
			{ season_number: 1, score: 8.7 },
			{ season_number: 2, score: null },
		],
	})
	assert.deepEqual((await ratings("show:1396", undefined, grid, layout)).rows, [
		{ number: 1, score: 8.7 },
		{ number: 2, score: null },
	])
	assert.deepEqual(reads, [])
	await ratings("show:1396", 1, grid, layout)
	assert.deepEqual(reads, ["1396"])
	await ratings("show:1396", undefined, grid, async () => ({ ...(await layout()), catalog: 3 }))
	assert.equal(reads.length, 2)
})

test("Reviewed layouts use their displayed numbering even when season counts agree", async () => {
	const shows: string[] = []
	await ratings(
		"show:154526",
		undefined,
		async ({ showId }) => {
			shows.push(showId)
			return null
		},
		async () => ({ catalog: 1, seasons: [{ season_number: 1, score: 9 }] }),
	)
	assert.deepEqual(shows, ["154526"])
})
