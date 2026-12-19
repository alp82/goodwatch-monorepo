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

test("Clear score asks first only with a review, and never on top of the host's own question", () => {
	assert.equal(clearAsks({ hasScore: true, hasReview: true, hostAsks: false }), true)
	assert.equal(clearAsks({ hasScore: true, hasReview: false, hostAsks: false }), false)
	assert.equal(clearAsks({ hasScore: true, hasReview: true, hostAsks: true }), false)
	assert.equal(clearAsks({ hasScore: false, hasReview: true, hostAsks: false }), false)
})
