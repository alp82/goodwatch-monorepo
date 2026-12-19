// The member's own review of a title, as the score picker, Watch next and Talk read and write it. A review of five
// words or more goes on Talk; one to four words stay a private note that only its writer sees. Saving goes through
// Talk's own API, so the checks are the same as in Talk.
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { MIN_WORDS, countWords } from "~/domain/talk"
import { useCallback } from "react"
import type { ReviewState } from "~/domain/talk"
import { queryKeyUserData } from "~/routes/api.user-data"
import { type UserData, createMediaKey } from "~/types/user-data"
import { captureProductEvent } from "~/telemetry/product-analytics"
import { useUser } from "~/utils/auth"
import { writeReviewDraft } from "./review-draft-store"
import { type TalkAnswer, sendTalk, talkKey } from "./talk-api"

export interface MyReview {
	text: string
	spoiler: boolean
	state: ReviewState
	updatedAt: number
}

export { type ReviewDestination, destinationOf } from "./review-draft"

/** Where the person was asked: after a score, on Watch next's Finished it, from Say why, or in Talk. */
export type ReviewOrigin = "score" | "finish" | "say-why" | "talk"

export const myReviewKey = (mediaType: "movie" | "show", tmdbId: number) =>
	["my-review", mediaType, tmdbId] as const

/**
 * The member's review of the title, or null when there is none; nothing is read for a guest. A failed read is an
 * error, never null: a blank field over a review that exists would overwrite it.
 */
export function useMyReview(mediaType: "movie" | "show", tmdbId: number, enabled = true) {
	const { user } = useUser()
	return useQuery({
		queryKey: [...myReviewKey(mediaType, tmdbId), user?.id ?? null],
		enabled: enabled && Boolean(user?.id) && tmdbId > 0,
		staleTime: 60_000,
		// The score picker's question waits for this read; a failure says so (with Try again) instead of waiting long.
		retry: 1,
		queryFn: async (): Promise<MyReview | null> => {
			const response = await fetch(`/api/talk/my-review?mediaType=${mediaType}&tmdbId=${tmdbId}`, {
				credentials: "same-origin",
			})
			if (!response.ok) throw new Error(`My review answered ${response.status}`)
			return ((await response.json()) as { review: MyReview | null }).review
		},
	})
}

/** Saves the words as the title's review (no words take it down) and reads the review and the title's Talk again. */
export function useSaveReview(mediaType: "movie" | "show", tmdbId: number) {
	const client = useQueryClient()
	const userId = useUser().user?.id
	return useCallback(
		async (
			text: string,
			spoiler: boolean,
			telemetry: { origin: ReviewOrigin; score: number | null },
		): Promise<TalkAnswer> => {
			// What the field offered decides: "Save for me" stays private even where the server counts words differently.
			const note = Boolean(text.trim()) && countWords(text) < MIN_WORDS
			const answer = await sendTalk({
				action: "review",
				mediaType,
				tmdbId,
				text,
				spoiler,
				...(note ? { private: true } : {}),
			})
			if (answer.ok) {
				writeReviewDraft(userId, { mediaType, tmdbId }, null)
				// "review saved" is the server's (with its first-review marks); this one says where the words were asked.
				if (text.trim())
					captureProductEvent("review prompt posted", {
						tmdb_id: tmdbId,
						media_type: mediaType,
						origin: telemetry.origin,
						score: telemetry.score,
						to_state: typeof answer.data.state === "string" ? answer.data.state : null,
					})
				// The member data carries the review's words beside the score (the hero's Review it reads them): set
				// them in place rather than read all of it again.
				const key = createMediaKey(mediaType, tmdbId)
				client.setQueriesData<UserData>({ queryKey: queryKeyUserData }, (data) =>
					data?.scores[key]
						? {
								...data,
								scores: {
									...data.scores,
									[key]: { ...data.scores[key], review: text.trim() || null },
								},
							}
						: data,
				)
				await Promise.all([
					client.invalidateQueries({ queryKey: myReviewKey(mediaType, tmdbId) }),
					client.invalidateQueries({ queryKey: talkKey({ mediaType, tmdbId }) }),
				])
			}
			return answer
		},
		[client, mediaType, tmdbId, userId],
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
