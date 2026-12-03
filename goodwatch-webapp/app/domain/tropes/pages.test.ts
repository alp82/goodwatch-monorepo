import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { clean } = await import("./pages.ts")

test("dropping a write-up's twist words moves its links along and drops one they cut through", () => {
	const text = "Subverted. In the end the Big Bad wins."
	const e = {
		play: "subverted" as const,
		text,
		spoilers: [] as [number, number][],
		links: [
			[0, 9, "subverted", "#fff"],
			[26, 33, "big-bad", "#f00"],
		] as [number, number, string, string][],
	}
	const out = clean(e)
	assert.equal(out.text, "In the end the Big Bad wins.")
	assert.deepEqual(out.links, [[15, 22, "big-bad", "#f00"]])
	assert.equal(out.text.slice(15, 22), "Big Bad")
})
