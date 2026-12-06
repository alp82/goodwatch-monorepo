// What one loved title brings on the start page. GET only, read only, nothing stored, never the typed search.
// /api/start/recommendations?loved=movie:603&count=24  ->  { titles }  (the closest first, 40 at most, no match numbers)
// The recommender answers; when it fails or is slow, the title snapshot stands in (server/start-page/
// recommendations.ts). One loved title's answer is the same for everyone, so caches may keep it: the recommender's
// for a few minutes, the stand-in's for one. With nothing to say the list is empty and nothing keeps it.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { type RecommendationsResponse, parseTitleRef } from "~/domain/start-roll/roll"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { rateLimiter } from "~/server/rate-limit.server"
import { loadRecommendations } from "~/server/start-page/recommendations.server"
import {
	NO_STORE,
	SHARED,
	SHARED_BRIEFLY,
	refuseStartRead,
} from "~/server/start-page/start-api.server"

async function canonicalLoader({ request }: LoaderFunctionArgs) {
	const refused = await refuseStartRead(request, "recommendations", rateLimiter)
	if (refused) return refused
	const params = new URL(request.url).searchParams
	const loved = params.get("loved") ?? ""
	if (!parseTitleRef(loved))
		return json(
			{ error: "loved must name one title, as movie:603" },
			{ status: 400, headers: NO_STORE },
		)
	const count = params.get("count")
	const { source, ...recommendations } = await loadRecommendations({
		loved,
		count: count !== null && /^\d{1,3}$/.test(count) ? Number(count) : undefined,
	})
	return json<RecommendationsResponse>(recommendations, {
		headers: source === "recommender" ? SHARED : source === "snapshot" ? SHARED_BRIEFLY : NO_STORE,
	})
}

export const loader = presentCatalogLoader(canonicalLoader, {})
