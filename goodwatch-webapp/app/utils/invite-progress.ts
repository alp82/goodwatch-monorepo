import type { MediaType } from "~/types/user-data"
import { normalizeGuestInteractions } from "./guest-progress"

const key = "gw-taste-invite"
// Stage just the final five in this tab, separately from the capped guest library.
// The regular auth snapshot takes them on the way to this particular comparison.
export function keepInviteScores(
	returnTo: string,
	token: string | null,
	picks: { mediaType: MediaType; id: number; score: number }[],
) {
	if (!token || token.length > 1024 || picks.length !== 5) return false
	const timestamp = Date.now()
	const scores = picks.map(({ id, mediaType, score }) => ({
		media_type: mediaType,
		tmdb_id: id,
		type: "score",
		score,
		timestamp,
	}))
	try {
		sessionStorage.setItem(key, JSON.stringify({ returnTo, scores, timestamp, token }))
		return true
	} catch {
		return false
	}
}

export function stageInvitation(returnTo?: string) {
	try {
		document.cookie = "__Host-gw-invite=; Path=/; Secure; SameSite=Lax; Max-Age=0"
		if (!returnTo) return
		const raw = sessionStorage.getItem(key)
		if (!raw || raw.length > 4096) return
		const saved = JSON.parse(raw)
		const destination = returnTo.replace(/\/taste\/invite\/?$/, "#compare")
		const age = Date.now() - saved.timestamp
		if (
			saved.returnTo !== destination ||
			!(age >= 0 && age < 3600000) ||
			typeof saved.token !== "string" ||
			saved.token.length > 1024 ||
			!/^[-\w]+\.[-\w]{43}$/.test(saved.token) ||
			saved.scores?.length !== 5
		)
			return
		const scores = normalizeGuestInteractions(saved.scores)
		if (
			scores.length !== 5 ||
			!scores.every((s) => s.type === "score" && s.timestamp === saved.timestamp)
		)
			return
		const token: string = saved.token
		document.cookie = "__Host-gw-invite=" + token + "; Path=/; Secure; SameSite=Lax; Max-Age=3600"
		return { token, scores }
	} catch {
		return
	}
}
export function clearInviteScores() {
	try {
		sessionStorage.removeItem(key)
		document.cookie = "__Host-gw-invite=; Path=/; Secure; SameSite=Lax; Max-Age=0"
	} catch {}
}
