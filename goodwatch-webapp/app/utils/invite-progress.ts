import type { MediaType } from "~/types/user-data"
import { normalizeGuestInteractions } from "./guest-progress"

const key = "gw-taste-invite"
// Stage just the final five in this tab, separately from the capped guest library.
// The regular auth snapshot takes them on the way to this particular comparison.
export function keepInviteScores(
	returnTo: string,
	picks: { mediaType: MediaType; id: number; score: number }[],
) {
	const timestamp = Date.now()
	const scores = picks.map(({ id, mediaType, score }) => ({
		media_type: mediaType,
		tmdb_id: id,
		type: "score",
		score,
		timestamp,
	}))
	try {
		sessionStorage.setItem(key, JSON.stringify({ returnTo, scores, timestamp }))
		return true
	} catch {
		return false
	}
}

export function inviteScores(returnTo?: string) {
	if (!returnTo) return []
	try {
		const saved = JSON.parse(sessionStorage.getItem(key) ?? "null")
		const destination = returnTo.replace(/\/taste\/invite\/?$/, "#compare")
		if (saved?.returnTo === destination && Date.now() - saved.timestamp < 60 * 60 * 1000) {
			const scores = normalizeGuestInteractions(saved.scores)
			if (scores.length === 5 && scores.every((i) => i.type === "score")) return scores
		}
	} catch {
		// No tab storage.
	}
	return []
}
export function clearInviteScores() {
	try {
		sessionStorage.removeItem(key)
	} catch {}
}
