// Crate builds a hash join over the whole right-hand table even when the left side has a handful of rows
// (docs/benchmarks/social-api-2026-10.md: seconds per title for the social joins). user_score holds every member's
// scores, so Talk reads it by key after reading its own small tables, and never joins or semi-joins it.
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { test } from "node:test"

const dir = new URL(".", import.meta.url)

test("Talk reads user_score by key, never in a join or an EXISTS", () => {
	for (const file of readdirSync(dir).filter((f) => f.endsWith(".server.ts"))) {
		const source = readFileSync(new URL(file, dir), "utf8")
		assert.doesNotMatch(source, /JOIN\s+(doc\.)?user_score/i, `${file} joins user_score`)
		assert.doesNotMatch(
			source,
			/FROM\s+(doc\.)?user_score\b[^`"]*EXISTS/i,
			`${file} runs a correlated EXISTS against user_score`,
		)
	}
})
