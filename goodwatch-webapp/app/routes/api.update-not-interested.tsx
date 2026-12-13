import { analyticsAction } from "~/telemetry/product-analytics.server"
import { type ActionFunction, type ActionFunctionArgs, json } from "@remix-run/node"
import { updateNotInterested } from "~/server/not-interested.server"
import { getUserIdFromRequest } from "~/utils/auth"

export const action: ActionFunction = analyticsAction(async ({ request }: ActionFunctionArgs) => {
	if (request.method !== "POST") return new Response(null, { status: 405 })
	const params = await request.json().catch(() => null)
	if (
		!params ||
		!Number.isSafeInteger(params.tmdb_id) ||
		params.tmdb_id <= 0 ||
		!["movie", "show"].includes(params.media_type) ||
		!["add", "remove"].includes(params.action)
	)
		return json({ status: "failed" }, { status: 400 })
	const user_id = await getUserIdFromRequest({ request })

	const result = await updateNotInterested({
		...params,
		user_id,
	})

	return result
})
