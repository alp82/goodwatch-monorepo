import { countWords, MIN_WORDS } from "../../domain/talk.ts"

// Visibility and words come from separate reads. A stale live row can accompany a new private note.
export function publicReviewText(state: string | undefined, text: string | null | undefined) {
	return state === "live" && text && countWords(text) >= MIN_WORDS ? text : null
}
