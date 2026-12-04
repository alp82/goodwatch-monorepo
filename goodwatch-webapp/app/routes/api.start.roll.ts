// One roll of the start page with a page of its titles. GET only, read only.
// /api/start/roll?id=movies.mood-cozy.genre-comedy&page=1  ->  { roll, titles, hasMore, page }
// Any Browse blend of two or three tags answers (a roll of the pool, or one a visitor made in the tag menu); 404
// with `roll: null` for an id that names none. The same for everyone, so caches may keep it for a few minutes.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import type { RollResponse } from "~/domain/start-roll/roll"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { rateLimiter } from "~/server/rate-limit.server"
import { loadRoll } from "~/server/start-page/roll-pool.server"
import { NO_STORE, SHARED, refuseStartRead, rollQuery } from "~/server/start-page/start-api.server"

async function canonicalLoader({ request }: LoaderFunctionArgs) {
	const refused = await refuseStartRead(request, "roll", rateLimiter)
	if (refused) return refused
	const query = rollQuery(new URL(request.url).searchParams)
	const answer: RollResponse = query
		? await loadRoll(query)
		: { roll: null, titles: [], hasMore: false, page: 1 }
	// An unknown roll may only be unknown for now (the pool is filling, a trope's titles aren't read yet).
	return json<RollResponse>(answer, {
		status: answer.roll ? 200 : 404,
		headers: answer.roll ? SHARED : NO_STORE,
	})
}

export const loader = presentCatalogLoader(canonicalLoader, {})
