import assert from "node:assert/strict"
import { test } from "node:test"
import "../title-filter/test-alias.ts"

const { limiter, readMembers } = await import("./queries.server.ts")

test("a review whose score was cleared is not a member score", async () => {
	const reader = {
		timings: [],
		rows: async (name: string) =>
			(name === "member scores"
				? [
						["member-A", "movie", 1, null, 1, 2001, ["Drama"]],
						["member-A", "movie", 2, 8, 1, 2002, ["Drama"]],
					]
				: []) as never[],
	}
	const raw = await readMembers(reader, limiter(4))
	assert.deepEqual(
		raw.scores.map((s) => [s.tmdbId, s.score]),
		[[2, 8]],
	)
})
