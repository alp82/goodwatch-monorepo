import { analyticsAction } from "~/telemetry/product-analytics.server"
import { json, type ActionFunction, type ActionFunctionArgs } from "@remix-run/node"
import { z } from "zod"
import { type Score, updateScores } from "~/server/scores.server"
import { getUserIdFromRequest } from "~/utils/auth"
import { momentCheckIn } from "~/server/badges/activity"

const MAX_REVIEW_CHARACTERS = 2000
const scoreRequest = z.object({
	accountId: z.string().optional(),
	tmdb_id: z.number().int().positive(),
	media_type: z.enum(["movie", "show"]),
	score: z.number().int().min(1).max(10).nullable(),
	by_hand: z.boolean().optional(),
	review: z
		.string()
		.refine(
			(text) =>
				text.length <= MAX_REVIEW_CHARACTERS * 2 &&
				Array.from(text).length <= MAX_REVIEW_CHARACTERS,
		)
		.optional(),
})

export const action: ActionFunction = analyticsAction(async ({ request }: ActionFunctionArgs) => {
	const parsed = scoreRequest.safeParse(await request.json().catch(() => null))
	if (!parsed.success)
		return json(
			{
				error:
					"Send a title, a score from 1 to 10 or null, and optional review text of up to 2,000 characters.",
			},
			{ status: 400 },
		)
	const { accountId, ...params } = parsed.data
	const user_id = await getUserIdFromRequest({ request })

	if (accountId !== undefined && accountId !== user_id)
		return json({ error: "Account changed. Reload before scoring." }, { status: 403 })
	const result = await updateScores({
		...params,
		score: params.score as Score | null,
		source: params.by_hand === false ? "taste_quiz" : scoreSurface(request),
		user_id,
	})

	if (result.status !== "success" || !user_id) return result
	// When the page may ask for badge steps this score reached (routes/api.badges.moment.ts).
	const at = Date.now()
	return { ...result, badges_at: at, badges_check_in: momentCheckIn(at) }
})
function scoreSurface(request: Request) {
	try {
		const page = new URL(request.headers.get("referer") ?? request.url)
		if (page.searchParams.has("tv")) return "tv"
		const area = page.pathname.split("/")[1]
		if (["movie", "show", "movies", "shows"].includes(area)) return "title"
		if (["discover", "rate", "quick-list", "u", "library"].includes(area)) return area
	} catch {}
	return "web"
}
