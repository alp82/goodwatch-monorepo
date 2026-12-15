// A member's reviews on their profile (Talk spec, section 8): live reviews with their score for everyone who may see
// the profile, under the same rules as Talk (blocks either way show nothing, spoilers stay covered); the member also
// sees their held, pending and private ones, the pending ones with Publish and Keep private (Q96).
import { reviewTarget } from "~/domain/talk"
import { blockedEitherWay } from "~/server/community/block.server"
import { repo } from "./repo.server"

export interface ProfileReview {
	target: string
	mediaType: "movie" | "show"
	tmdbId: number
	title: string
	poster: string | null
	year: number | null
	score: number | null
	/** Withhold spoiler text from everyone except the author until they reveal it. */
	text: string | null
	covered: boolean
	state: string
	source: string
	at: number
	edited: boolean
}

export async function profileReviews(
	ownerId: string,
	viewerId: string | null,
	limit = 12,
): Promise<ProfileReview[]> {
	const own = viewerId === ownerId
	if (viewerId && !own && (await blockedEitherWay(viewerId, ownerId))) return []
	const rows = await repo.memberReviews(ownerId, own, limit)
	const titles = await repo.titleCards(
		rows.map((r) => ({ mediaType: r.media_type, tmdbId: r.tmdb_id })),
	)
	return rows
		.filter((r) => r.review)
		.map((r) => {
			const card = titles.get(`${r.media_type}:${r.tmdb_id}`)
			const covered = r.spoiler !== "none"
			return {
				target: reviewTarget(r.user_id, r.media_type, r.tmdb_id),
				mediaType: r.media_type,
				tmdbId: r.tmdb_id,
				title: card?.title ?? "",
				poster: card?.poster ?? null,
				year: card?.year ?? null,
				score: r.score,
				text: covered && !own ? null : r.review,
				covered,
				state: r.state,
				source: r.source,
				at: Number(r.published_at ?? r.written_at ?? r.created_at),
				edited: r.edited_at != null,
			}
		})
		.filter((r) => r.title)
}
