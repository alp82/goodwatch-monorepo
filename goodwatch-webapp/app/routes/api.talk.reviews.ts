// A member's reviews for their profile (?handle=), and the signed-in member's imported reviews still waiting for an
// answer (?pending=1, the end of an import asks about them once). Private, no-store.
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
		if (!user?.id) return Response.json({ count: 0 }, { headers: PRIVATE })
		// An import writes review text on scores; give those reviews their pending row now, not at the next minute.
		await talk.adoptReviews(TALK_LAUNCHED_AT, user.id).catch(() => {})
		const pending = await talk.pending({ id: user.id })
		return Response.json(
			{
				count: pending.length,
				items: pending.map((r) => ({ mediaType: r.media_type, tmdbId: r.tmdb_id })),
			},
			{ headers: PRIVATE },
		)
	}
	const owner = await getProfileByHandle(params.get("handle") ?? "")
	if (!owner) return Response.json({ reviews: [] }, { status: 404, headers: PRIVATE })
	const reviews = await profileReviews(
		owner.userId,
		user?.id ?? null,
		Math.min(50, Number(params.get("limit")) || 12),
	)
	return Response.json({ reviews }, { headers: PRIVATE })
}
