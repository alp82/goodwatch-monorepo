import assert from "node:assert/strict"
import test from "node:test"
import { QueryClient } from "@tanstack/react-query"
import { SCORE_MUTATION_KEY, scoreWritesSettled } from "./score-writes.ts"

test("a write waits for the title's score writes on their way, saved or not, and only for that title's", async () => {
	const client = new QueryClient()
	const log: string[] = []
	let fail!: (e: Error) => void
	let other!: () => void
	const observe = (variables: { mediaType: string; tmdbId: number; score: number | null }) =>
		client
			.getMutationCache()
			.build(client, {
				mutationKey: SCORE_MUTATION_KEY,
				mutationFn: (v: typeof variables) =>
					new Promise<void>((resolve, reject) => {
						if (v.tmdbId === 1) fail = reject
						else other = resolve
					}),
			})
			.execute(variables)
			.catch(() => log.push(`write ${variables.tmdbId} refused`))
	void observe({ mediaType: "movie", tmdbId: 1, score: 8 })
	void observe({ mediaType: "movie", tmdbId: 2, score: 5 })
	await new Promise((r) => setImmediate(r))
	const waited = scoreWritesSettled(client, "movie", 1).then(() =>
		log.push("score before restored"),
	)
	await new Promise((r) => setImmediate(r))
	assert.deepEqual(log, [])
	fail(new Error("refused"))
	await waited
	await new Promise((r) => setImmediate(r))
	assert.deepEqual(log.sort(), ["score before restored", "write 1 refused"])
	// Nothing on its way for the title: at once, though another title's write still is.
	await scoreWritesSettled(client, "movie", 1)
	await scoreWritesSettled(client, "show", 2)
	other()
})
