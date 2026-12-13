import { analyticsAction } from "~/telemetry/product-analytics.server"
import type { ActionFunction, ActionFunctionArgs } from "@remix-run/node"
import { updateScores } from "~/server/scores.server"
import { getUserIdFromRequest } from "~/utils/auth"
import { momentCheckIn } from "~/server/badges/activity"

export const action: ActionFunction = analyticsAction(async ({ request }: ActionFunctionArgs) => {
	const params = await request.json()
	const user_id = await getUserIdFromRequest({ request })

	const result = await updateScores({
		...params,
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
