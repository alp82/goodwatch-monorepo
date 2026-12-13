import { record as recordBadgeActivity } from "./badges/record.server.ts"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { clearNotInterested } from "~/server/not-interested-store.server"
import { canonicalTitleId } from "~/utils/title-identity"
import { resetOnboardingMediaCache } from "~/server/onboarding-media.server"
import { markTasteChanged } from "~/server/taste/index.server"
import { applyTrackingEvent } from "~/server/tracking.server"
import { resetUserDataCache } from "~/server/userData.server"
import { execute, query, upsert } from "~/utils/crate"
import { markPersonalOrderChanged } from "./personal-order/rebuild.server.ts"

export type Score = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10

interface UpdateScoresParams {
	source?: string
	user_id?: string
	tmdb_id: number | null
	media_type: "movie" | "show"
	score?: Score | null
	review?: string
	/**
	 * False for a score the taste quiz wrote. A score given by hand on a show that is Not started opens "Have you
	 * seen all of it?"; the quiz's scores never do.
	 */
	by_hand?: boolean
}

export interface UpdateScoresPayload {
	tmdb_id: number
	media_type: "movie" | "show"
	score: Score | null
	review?: string
	by_hand?: boolean
}

export interface UpdateScoresResult {
	status: "success" | "failed"
	written?: { value: number | null; updatedAt: string | null }
	cleared?: { wantToSeeAddedAt: string | null; notInterested: boolean }
}

/**
 * Sets, changes or clears a score, and tells tracking about it in the same request
 * (docs/implementation/tracking/data-model.md, C2). For a movie that makes the score's watch exist exactly while the
 * movie has a score and no other watch, so a rated movie is Seen, and a movie that is Seen through its score alone
 * leaves the Wishlist. For a show a score records no watch and changes no state.
 */
export const updateScores = async ({
	user_id,
	tmdb_id,
	media_type,
	score,
	review,
	by_hand,
	source,
}: UpdateScoresParams): Promise<UpdateScoresResult> => {
	if (!user_id || !tmdb_id) {
		return {
			status: "failed",
		}
	}

	tmdb_id = canonicalTitleId(media_type, tmdb_id)

	const [previous] = await query<{
		score: number | null
		review?: string | null
		_seq_no: number
		_primary_term: number
	}>(
		`SELECT ${score ? "score" : "score, review, _seq_no, _primary_term"} FROM user_score WHERE user_id = ? AND tmdb_id = ? AND media_type = ?`,
		[user_id, tmdb_id, media_type],
	)
	const writtenAt = new Date()
	let result: { rowcount?: number }

	// A review can live on a row without a rating, just like an imported review.
	const keepRow = Boolean(score || (review ?? previous?.review))
	if (keepRow) {
		result = await upsert({
			table: "user_score",
			data: [
				{
					user_id,
					tmdb_id,
					media_type,
					score: score ?? null,
					...(review === undefined ? {} : { review: review || null }),
				},
			],
			conflictColumns: ["user_id", "tmdb_id", "media_type"],
			ignoreUpdate: false,
			timestamp: writtenAt,
		})
	} else if (previous) {
		// Never delete a review added between the score read and the clear.
		result = await execute(
			"DELETE FROM user_score WHERE user_id = ? AND tmdb_id = ? AND media_type = ? AND _seq_no = ? AND _primary_term = ?",
			[user_id, tmdb_id, media_type, previous._seq_no, previous._primary_term],
		)
	} else {
		result = { rowcount: 0 }
	}

	if (result.rowcount)
		await recordBadgeActivity(user_id, [
			{
				type: media_type,
				id: tmdb_id,
				score: score ?? null,
				previous: previous?.score ?? null,
				source: source ?? (by_hand === false ? "taste_quiz" : "web"),
				at: writtenAt.getTime(),
			},
		])
	if (result.rowcount)
		captureProductEvent(user_id, score ? "rating saved" : "rating cleared", {
			tmdb_id,
			media_type,
			score: score ?? null,
			previous_score: previous?.score ?? null,
			has_review: Boolean(review),
			source: by_hand === false ? "taste_quiz" : undefined,
		})
	if (result.rowcount) markPersonalOrderChanged(user_id)
	if (score != null) await clearNotInterested(user_id, tmdb_id, media_type)

	let cleared: UpdateScoresResult["cleared"]
	let wasReset = false
	try {
		// After the score is stored: the writer reads it by its key. It resets the member data when it applied.
		const tracked = await applyTrackingEvent(
			user_id,
			{ mediaType: media_type, tmdbId: tmdb_id },
			{ type: "rate", score: score || null, byHand: by_hand !== false },
		)
		wasReset = tracked.status === "applied"
		cleared = tracked.cleared
	} finally {
		// Also when tracking refused or failed: the score itself is stored.
		if (!wasReset) await resetUserDataCache({ user_id })
		if (result.rowcount) await markTasteChanged(user_id)
		await resetOnboardingMediaCache({ userId: user_id, searchTerm: "" })
	}

	return {
		status: (result.rowcount || 0) >= 1 ? "success" : "failed",
		cleared,
		written: {
			value: score ?? null,
			updatedAt: keepRow ? writtenAt.toISOString() : null,
		},
	}
}
