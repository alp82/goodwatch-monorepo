import { json, type LoaderFunctionArgs } from "@remix-run/node"
import { talk } from "~/server/talk/index.server"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const mediaType = params.get("mediaType")
	const tmdbId = Number(params.get("tmdbId"))
	if (
		(mediaType !== "movie" && mediaType !== "show") ||
		!Number.isSafeInteger(tmdbId) ||
		tmdbId <= 0
	)
		return json({ error: "Invalid request" }, { status: 400, headers })
	const userId = await getUserIdFromRequest({ request })
	const review = await talk.myReview(userId ?? null, mediaType, tmdbId)
	return json({ review }, { headers })
}
