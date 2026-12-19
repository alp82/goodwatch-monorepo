// Where a member's words on a title go, and whether there is anything to save: no React, so the tests run it as it is.
// Five words or more go on Talk; one to four stay a note only the writer sees (my-review.ts, ReviewWords.tsx).
import { MIN_WORDS, type ReviewState, countWords } from "../../domain/talk.ts"

/** Where words go when saved: nowhere (empty), a private note (1 to 4 words), or Talk. */
export type ReviewDestination = "none" | "private" | "talk"

export const destinationOf = (text: string): ReviewDestination => {
	const n = countWords(text)
	return n === 0 ? "none" : n < MIN_WORDS ? "private" : "talk"
}

/** Words being written, kept by the picker while its question gives way to the keys (Change score). */
export interface ReviewDraft {
	text: string
	spoiler: boolean
}

/**
 * Nothing to save: the words and the spoiler mark are the review's own. A private note long enough for Talk (an
 * imported review kept private) is a change even unchanged: Post publishes it.
 */
export function unchangedReview(
	review: { text: string; spoiler: boolean; state: ReviewState } | null,
	draft: ReviewDraft,
) {
	if (review == null) return false
	if (review.state === "private" && destinationOf(draft.text) === "talk") return false
	return draft.text.trim() === review.text.trim() && draft.spoiler === review.spoiler
}
