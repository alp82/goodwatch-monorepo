// The member's own review of a title, as the score picker, Watch next and Talk read and write it. A review of five
// words or more goes on Talk; one to four words stay a private note that only its writer sees. Saving goes through
// Talk's own API, so the checks are the same as in Talk.
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"
import { MIN_WORDS, type ReviewState, countWords } from "~/domain/talk"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useUser } from "~/utils/auth"
import { type TalkAnswer, sendTalk, talkKey } from "./talk-api"

export interface MyReview {
	text: string
	spoiler: boolean
	state: ReviewState
	updatedAt: number
}

/** Where words go when saved: nowhere (empty), a private note (1 to 4 words), or Talk. */
export type ReviewDestination = "none" | "private" | "talk"

export const destinationOf = (text: string): ReviewDestination => {
	const n = countWords(text)
	return n === 0 ? "none" : n < MIN_WORDS ? "private" : "talk"
}

/** Where the person was asked: after a score, on Watch next's Finished it, from Say why, or in Talk. */
export type ReviewOrigin = "score" | "finish" | "say-why" | "talk"

export const myReviewKey = (mediaType: "movie" | "show", tmdbId: number) =>
	["my-review", mediaType, tmdbId] as const

/** The member's review of the title, or null; nothing is read for a guest. */
export function useMyReview(mediaType: "movie" | "show", tmdbId: number, enabled = true) {
	const { user } = useUser()
	return useQuery({
		queryKey: [...myReviewKey(mediaType, tmdbId), user?.id ?? null],
		enabled: enabled && Boolean(user?.id) && tmdbId > 0,
		staleTime: 60_000,
		queryFn: async (): Promise<MyReview | null> => {
			const response = await fetch(`/api/talk/my-review?mediaType=${mediaType}&tmdbId=${tmdbId}`, {
				credentials: "same-origin",
			})
			if (!response.ok) throw new Error(`My review answered ${response.status}`)
			return ((await response.json()) as { review: MyReview | null }).review
		},
	})
}

/** Saves the words as the title's review and reads the review and the title's Talk again. */
export function useSaveReview(mediaType: "movie" | "show", tmdbId: number) {
	const client = useQueryClient()
	return useCallback(
		async (
			text: string,
			spoiler: boolean,
			telemetry: { origin: ReviewOrigin; score: number | null },
		): Promise<TalkAnswer> => {
			const answer = await sendTalk({ action: "review", mediaType, tmdbId, text, spoiler })
			if (answer.ok) {
				captureProductEvent("review saved", {
					tmdb_id: tmdbId,
					media_type: mediaType,
					origin: telemetry.origin,
					score: telemetry.score,
					to_state: typeof answer.data.state === "string" ? answer.data.state : null,
				})
				await Promise.all([
					client.invalidateQueries({ queryKey: myReviewKey(mediaType, tmdbId) }),
					client.invalidateQueries({ queryKey: talkKey({ mediaType, tmdbId }) }),
				])
			}
			return answer
		},
		[client, mediaType, tmdbId],
	)
}

export function reviewPromptSkipped(
	mediaType: "movie" | "show",
	tmdbId: number,
	origin: ReviewOrigin,
	score: number | null,
) {
	captureProductEvent("review prompt skipped", {
		tmdb_id: tmdbId,
		media_type: mediaType,
		origin,
		score,
	})
}
