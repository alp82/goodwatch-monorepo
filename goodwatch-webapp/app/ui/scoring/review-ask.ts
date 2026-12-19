// The decisions of the score picker that asks why (ReviewScoreDialog.tsx), without React so the tests run them as they
// are: whether a score given in it asks its question, what happens when the member's review is read late, which score
// the title had before the picker changed it, and what the line over the question says about the score's save.
import type { Score } from "~/server/scores.server"

/** The read of the member's own review of the title: on its way, read (there may be none), or failed. */
export type ReviewLookup = "pending" | "loaded" | "failed"

/**
 * After a score given in the picker: "ask" puts the question up (while the review is still read, it waits there; when
 * the read failed, it says so with Try again rather than offering an empty field over a review that may exist), or
 * "done": the picker asks nothing (no question here, one sheet with the score, or a review already written).
 */
export function afterScore({
	asks,
	together,
	lookup,
	hasReview,
}: {
	asks: boolean
	together: boolean
	lookup: ReviewLookup
	hasReview: boolean
}): "ask" | "done" {
	if (!asks || together) return "done"
	if (lookup === "loaded" && hasReview) return "done"
	return "ask"
}

/**
 * The review was read while a question waits on it. With one already written: "done" when the question came after a
 * score (a new score asks nothing then), "open" when the picker was opened to write (it shows the review, open). Null:
 * the question stays.
 */
export function onReviewRead({
	waiting,
	startWithWhy,
	lookup,
	hasReview,
}: {
	waiting: boolean
	startWithWhy: boolean
	lookup: ReviewLookup
	hasReview: boolean
}): "done" | "open" | null {
	if (!waiting || lookup !== "loaded" || !hasReview) return null
	return startWithWhy ? "open" : "done"
}

/** The score the title had before the picker first changed it: later changes in the same picker keep it. */
export const keepBefore = (kept: { before: Score | null } | null, value: Score | null) =>
	kept ?? { before: value }

/** A score's save as the picker tracks it. */
export type ScoreSave = { score: Score; status: "saving" | "saved" | "failed" }

/** The line over the question: the score's save, where the picker sent it; just "Your score" where the page did. */
export function saveLine(save: ScoreSave | null) {
	if (!save) return "Your score"
	if (save.status === "saving") return "Your score · saving…"
	if (save.status === "failed") return "Your score · didn't save"
	return "Your score · saved"
}
