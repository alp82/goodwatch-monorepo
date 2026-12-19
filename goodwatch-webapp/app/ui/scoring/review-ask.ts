// The decisions of the score picker that asks why (ReviewScoreDialog.tsx), without React so the tests run them as they
// are: what a score given in it does next, and which score the title had before the picker changed it.
import type { Score } from "~/server/scores.server"

/** The read of the member's own review of the title: on its way, read (there may be none), or failed. */
export type ReviewLookup = "pending" | "loaded" | "failed"

/**
 * After a score given in the picker, whose review field is open under the keys: "ask" keeps the picker up with the
 * question over the field and moves the focus there (while the review is still read, or the read failed, the field
 * waits or says so); "keep" keeps it up as it is, with the review already written in the field; "done": the picker is
 * done with the score (a guest, or the one sheet of Finished it, which stays up with its own Done).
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
}): "ask" | "keep" | "done" {
	if (!asks || together) return "done"
	if (lookup === "loaded" && hasReview) return "keep"
	return "ask"
}

/** The score the title had before the picker first changed it: later changes in the same picker keep it. */
export const keepBefore = (kept: { before: Score | null } | null, value: Score | null) =>
	kept ?? { before: value }

/** A score's save as the picker tracks it. */
export type ScoreSave = { score: Score; status: "saving" | "saved" | "failed" }

/**
 * Clear score asks first when the title may have a review: the score goes, the review stays without it. While the
 * review is still read, or the read failed, there may be one, so it asks then too. Not where the host asks already (a
 * movie whose only watch goes with the score: SeenScore's NotSeenConfirm), so never twice.
 */
export const clearAsks = ({
	hasScore,
	lookup,
	hasReview,
	hostAsks,
}: {
	hasScore: boolean
	lookup: ReviewLookup
	hasReview: boolean
	hostAsks: boolean
}) => hasScore && !hostAsks && (lookup !== "loaded" || hasReview)
