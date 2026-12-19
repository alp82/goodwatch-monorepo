// Review words a member has not saved yet, kept in this browser per member and title. Every field that writes a
// title's review starts with them: the score picker, Talk, and Review more. Saving the review removes them.
import type { ReviewDraft } from "./review-draft"

export interface DraftTitle {
	mediaType: "movie" | "show"
	tmdbId: number
}
type Saved = ReviewDraft & { updatedAt?: number | null }

const prefixOf = (userId: string) => `gw.review-draft.${userId}.`
const keyOf = (userId: string, t: DraftTitle) => `${prefixOf(userId)}${t.mediaType}-${t.tmdbId}`

function parse(raw: string | null): (ReviewDraft & { at: number }) | null {
	try {
		const d = JSON.parse(raw ?? "null")
		return typeof d?.text === "string" && d.text.trim()
			? { text: d.text, spoiler: d.spoiler === true, at: Number(d.at) || 0 }
			: null
	} catch {
		return null
	}
}

/** The title's unsaved words, or null. Words older than the saved review are from before it, so they don't count. */
export function readReviewDraft(
	userId: string | undefined,
	title: DraftTitle,
	review?: Saved | null,
): ReviewDraft | null {
	if (!userId || typeof window === "undefined") return null
	try {
		const draft = parse(window.localStorage.getItem(keyOf(userId, title)))
		if (!draft || (review?.updatedAt && review.updatedAt > draft.at)) return null
		return { text: draft.text, spoiler: draft.spoiler }
	} catch {
		return null
	}
}

/** Keeps the words, or drops them when they are blank or the same as the saved review. */
export function writeReviewDraft(
	userId: string | undefined,
	title: DraftTitle,
	draft: ReviewDraft | null,
	review?: Saved | null,
) {
	if (!userId) return
	const same =
		draft?.text.trim() === (review?.text ?? "").trim() && draft?.spoiler === review?.spoiler
	try {
		if (draft?.text.trim() && !same)
			window.localStorage.setItem(
				keyOf(userId, title),
				JSON.stringify({ text: draft.text, spoiler: draft.spoiler, at: Date.now() }),
			)
		else window.localStorage.removeItem(keyOf(userId, title))
	} catch {}
}

/** Every title's unsaved words, by media key ("movie-603"). */
export function readReviewDrafts(userId: string): Record<string, ReviewDraft> {
	const drafts: Record<string, ReviewDraft> = {}
	const prefix = prefixOf(userId)
	try {
		for (let i = 0; i < window.localStorage.length; i++) {
			const key = window.localStorage.key(i)
			if (!key?.startsWith(prefix)) continue
			const draft = parse(window.localStorage.getItem(key))
			if (draft) drafts[key.slice(prefix.length)] = { text: draft.text, spoiler: draft.spoiler }
		}
	} catch {}
	return drafts
}

/** Calls back when another tab changes the member's drafts. */
export function onReviewDraftsChange(userId: string, changed: () => void) {
	const listen = (e: StorageEvent) => {
		if (e.key === null || e.key.startsWith(prefixOf(userId))) changed()
	}
	window.addEventListener("storage", listen)
	return () => window.removeEventListener("storage", listen)
}
