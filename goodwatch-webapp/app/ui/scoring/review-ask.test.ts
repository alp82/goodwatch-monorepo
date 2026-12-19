import assert from "node:assert/strict"
import test from "node:test"
import { afterScore, clearAsks, keepBefore } from "./review-ask.ts"

test("a score asks its question over the open field, keeps a review already written, and a failed read asks too", () => {
	const asks = { asks: true, together: false }
	assert.equal(afterScore({ ...asks, lookup: "pending", hasReview: false }), "ask")
	assert.equal(afterScore({ ...asks, lookup: "failed", hasReview: false }), "ask")
	assert.equal(afterScore({ ...asks, lookup: "loaded", hasReview: false }), "ask")
	// The review is in the field already: the picker stays, the focus stays on the keys.
	assert.equal(afterScore({ ...asks, lookup: "loaded", hasReview: true }), "keep")
	// One sheet with the score (Finished it), or nothing to ask (a guest): done at once.
	assert.equal(
		afterScore({ asks: true, together: true, lookup: "pending", hasReview: false }),
		"done",
	)
	assert.equal(
		afterScore({ asks: false, together: false, lookup: "loaded", hasReview: false }),
		"done",
	)
})

test("the score before the picker changed it outlasts later scores", () => {
	const first = keepBefore(null, null)
	assert.deepEqual(first, { before: null })
	// The second score in the same picker: the title had no score before, so How far is still asked.
	assert.equal(keepBefore(first, 7).before, null)
	assert.equal(keepBefore(null, 6).before, 6)
})

test("Clear score asks first when there may be a review, and never on top of the host's own question", () => {
	const loaded = { hasScore: true, lookup: "loaded", hostAsks: false } as const
	assert.equal(clearAsks({ ...loaded, hasReview: true }), true)
	assert.equal(clearAsks({ ...loaded, hasReview: false }), false)
	assert.equal(clearAsks({ ...loaded, hasReview: true, hostAsks: true }), false)
	assert.equal(clearAsks({ ...loaded, hasScore: false, hasReview: true }), false)
	// The review isn't read yet, or its read failed: there may be one, so it asks.
	for (const lookup of ["pending", "failed"] as const) {
		assert.equal(clearAsks({ ...loaded, lookup, hasReview: false }), true)
		assert.equal(clearAsks({ ...loaded, lookup, hasReview: false, hostAsks: true }), false)
		assert.equal(clearAsks({ ...loaded, lookup, hasScore: false, hasReview: false }), false)
	}
})
