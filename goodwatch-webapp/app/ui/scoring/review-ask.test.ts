import assert from "node:assert/strict"
import test from "node:test"
import { afterScore, keepBefore, onReviewRead, saveLine } from "./review-ask.ts"

test("a score given while the review is still read keeps its question, and a failed read asks too", () => {
	const asks = { asks: true, together: false }
	assert.equal(afterScore({ ...asks, lookup: "pending", hasReview: false }), "ask")
	assert.equal(afterScore({ ...asks, lookup: "failed", hasReview: false }), "ask")
	assert.equal(afterScore({ ...asks, lookup: "loaded", hasReview: false }), "ask")
	assert.equal(afterScore({ ...asks, lookup: "loaded", hasReview: true }), "done")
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

test("the question decides when the review is read: a review already written ends it, or opens it to write", () => {
	const read = { waiting: true, startWithWhy: false, lookup: "loaded" as const }
	assert.equal(onReviewRead({ ...read, hasReview: true }), "done")
	assert.equal(onReviewRead({ ...read, startWithWhy: true, hasReview: true }), "open")
	assert.equal(onReviewRead({ ...read, hasReview: false }), null)
	assert.equal(onReviewRead({ ...read, lookup: "pending", hasReview: false }), null)
	// A failed read never stands for "no review".
	assert.equal(onReviewRead({ ...read, lookup: "failed", hasReview: false }), null)
	assert.equal(onReviewRead({ ...read, waiting: false, hasReview: true }), null)
})

test("the score before the picker changed it outlasts Change score", () => {
	const first = keepBefore(null, null)
	assert.deepEqual(first, { before: null })
	// The second score in the same picker: the title had no score before, so How far is still asked.
	assert.equal(keepBefore(first, 7).before, null)
	assert.equal(keepBefore(null, 6).before, 6)
})

test("the line over the question tells a saved score from one on its way or failed", () => {
	assert.equal(saveLine(null), "Your score")
	assert.equal(saveLine({ score: 8, status: "saving" }), "Your score · saving…")
	assert.equal(saveLine({ score: 8, status: "saved" }), "Your score · saved")
	assert.equal(saveLine({ score: 8, status: "failed" }), "Your score · didn't save")
})
