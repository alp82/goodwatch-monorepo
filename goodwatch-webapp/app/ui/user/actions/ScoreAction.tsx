import { useCallback } from "react"
import { useScoreMutation } from "~/hooks/useUserDataMutations"
import type { Score } from "~/server/scores.server"
import type { MediaType } from "~/types/user-data"
import { useUser } from "~/utils/auth"
import { canGuestRate, guestLimitEvent } from "~/utils/guest-progress"

/** What scoring needs to know about a title; MovieResult and ShowResult have it. */
export interface ScoredMedia {
	mediaType: MediaType
	details: { tmdb_id: number; title: string }
}

/**
 * Scoring a title, with everything that goes with it: a guest at the rating limit gets the sign-up prompt instead.
 * The server records what a score means for Seen with the score itself: a rated movie is Seen through the watch its
 * score owns, and a show's score records no watch. `rate` answers false when the score wasn't sent, else the save:
 * it settles when the score is saved and rejects when it isn't (a caller may leave it; its rejection is handled).
 */
export function useScoreAction(media: ScoredMedia) {
	const { user } = useUser()
	const { mediaType } = media
	const tmdbId = media.details.tmdb_id

	const { mutateAsync: updateScore, isPending } = useScoreMutation()

	const rate = useCallback(
		(score: Score | null): false | Promise<void> => {
			if (!user && score !== null && !canGuestRate(mediaType, tmdbId)) {
				window.dispatchEvent(new Event(guestLimitEvent))
				return false
			}
			const saved = updateScore({ mediaType, tmdbId, score, celebrate: true }).then(() => {})
			saved.catch(() => {})
			return saved
		},
		[user, mediaType, tmdbId, updateScore],
	)

	return { rate, isPending }
}
