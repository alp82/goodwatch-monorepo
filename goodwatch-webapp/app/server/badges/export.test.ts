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
	const response = await run()
	assert.equal((await response.json()).scores.length, 10)
	assert.match(response.headers.get("Cache-Control")!, /no-store/)
	await run()
	assert.equal(result[0].token, result[1].token)
	assert.equal(result[0].source, "export")
})
test("a member's exports are rate limited before any library read", async () => {
	const { refuseExport, EXPORT_WINDOWS } = await import("./export.ts")
	const asked: unknown[] = []
	const limiter = (allowed: boolean) => ({
		take: async (...args: unknown[]) => {
			asked.push(args)
			return allowed
				? ({ allowed: true, store: "memory" } as const)
				: ({ allowed: false, store: "memory", retryAfterSeconds: 120 } as const)
		},
	})
	assert.equal(await refuseExport(limiter(true), "member-1"), null)
	assert.deepEqual(asked[0], ["export", "member-1", EXPORT_WINDOWS])
	const refused = await refuseExport(limiter(false), "member-1")
	assert.equal(refused?.status, 429)
	assert.equal(refused?.headers.get("Retry-After"), "120")
	assert.match(refused!.headers.get("Cache-Control")!, /no-store/)
})
test("imported scores and watches count toward Mine to keep (README: imports count toward steps)", async () => {
	const result: Change[] = []
	const titles = Array.from({ length: 10 }, (_, i) => ({ media_type: "movie", tmdb_id: i + 1 }))
	await completeExport(
		async () => ({
			scores: titles.slice(0, 5).map((t) => ({ ...t, score: 7 })),
			watches: titles.slice(5).map((t) => ({ ...t, origin: "import" })),
			parts: [],
			wishlist: [],
			lists: [],
			states: [],
		}),
		async (row) => {
			result.push(row)
		},
	)
	assert.equal(result.length, 1)
})
