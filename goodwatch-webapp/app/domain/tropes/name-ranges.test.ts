import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { mergeRanges, nameRanges } = await import("./pages.ts")

test("a name is found whatever its case, plural or end mark", () => {
	const text = "The Rich Bitch meets two rich bitches."
	assert.deepEqual(
		nameRanges(text, "Rich Bitch").map(([a, b]) => text.slice(a, b)),
		["Rich Bitch", "rich bitches"],
	)
	assert.deepEqual(nameRanges("Obey. I have boobs (you)", "I Have Boobs (You)!"), [[6, 24]])
})

test("ranges merge in order without overlaps", () => {
	assert.deepEqual(
		mergeRanges(
			[[5, 9]],
			[
				[0, 2],
				[8, 12],
			],
		),
		[
			[0, 2],
			[5, 12],
		],
	)
})
