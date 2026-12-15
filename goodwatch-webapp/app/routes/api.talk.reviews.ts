// A member's reviews for their profile (?handle=), and the signed-in member's imported reviews and comments still
// waiting for an answer (?pending=1, the end of an import asks about them once). Private, no-store.
import { json } from "@remix-run/node"
import type { LoaderFunctionArgs } from "@remix-run/node"
import { getProfileByHandle } from "~/server/share-lists/view.server"
import { TALK_LAUNCHED_AT, talk } from "~/server/talk/index.server"
import { profileReviews } from "~/server/talk/profile-reviews.server"
import { getUserFromRequest } from "~/utils/auth"

const PRIVATE = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const user = await getUserFromRequest({ request })
	if (params.get("pending") === "1") {
		if (!user?.id) return json({ count: 0, comments: 0, items: [] }, { headers: PRIVATE })
		// An import writes review text on scores; give any review still without a row its pending row now.
		await talk.adoptReviews(TALK_LAUNCHED_AT, user.id).catch(() => {})
		const [reviews, comments] = await Promise.all([
			talk.pending({ id: user.id }),
			talk.pendingComments({ id: user.id }),
		])
		return json(
			{
				count: reviews.length,
				comments: comments.length,
				items: [
					...reviews.map((r) => ({ mediaType: r.media_type, tmdbId: r.tmdb_id })),
					...comments.map((c) => ({ post: c.id })),
				],
			},
			{ headers: PRIVATE },
		)
	}
	const owner = await getProfileByHandle(params.get("handle") ?? "")
	if (!owner) return json({ reviews: [] }, { status: 404, headers: PRIVATE })
	const reviews = await profileReviews(
		owner.userId,
		user?.id ?? null,
		Math.max(1, Math.min(50, Math.trunc(Number(params.get("limit"))) || 12)),
		params.get("public") === "1",
	)
	return json({ reviews }, { headers: PRIVATE })
}
