import assert from "node:assert/strict"
import { test } from "node:test"
import { publicReviewText } from "./public-review.ts"

test("only live reviews with enough words can be public", () => {
	const text = "I would watch this again."
	assert.equal(publicReviewText("live", text), text)
	for (const state of [undefined, "private", "pending", "held", "hidden"])
		assert.equal(publicReviewText(state, text), null)
	for (const note of [
		undefined,
		null,
		"",
		"one",
		"one two",
		"one two three",
		"one two three four ...",
	])
		assert.equal(publicReviewText("live", note), null)
})
