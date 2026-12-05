// The start page's deal of rolls (docs/implementation/start-page-redesign.md), for the page's own "Roll again" once
// its first deal runs out, and for a tag kept while rolling. GET only, read only.
// - /api/start/rolls?seed=&count=&exclude=id,id  ->  { rolls, seed }: `count` rolls (1 to 40, 8 by default) without
//   their titles (/api/start/roll brings a roll's), leaving out the ids the page has shown and holds (the last of
//   them is the roll before the deal's first). The same seed deals the same rolls while the dice's table is the same;
//   without a seed the answer names the one it used. `personal=1` mixes a member's own rolls in, with their titles
//   (one of them first for about every other seed).
// - `keep=movies.mood-funny`: every roll has this tag (the roll's kind and the tag's id token).
// A deal is made for one page and never stored.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { MAX_DEAL } from "~/domain/start-roll/deal"
import type { RollsResponse } from "~/domain/start-roll/roll"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { rateLimiter } from "~/server/rate-limit.server"
import { dealStartRolls } from "~/server/start-page/roll-pool.server"
import { NO_STORE, dealQuery, refuseStartRead } from "~/server/start-page/start-api.server"
import { getUserIdFromRequest } from "~/utils/auth"

/** How many rolls a deal holds when the page doesn't say. */
const DEFAULT_DEAL = 8

async function canonicalLoader({ request }: LoaderFunctionArgs) {
	const refused = await refuseStartRead(request, "rolls", rateLimiter)
	if (refused) return refused
	const query = dealQuery(new URL(request.url).searchParams, {
		defaultCount: DEFAULT_DEAL,
		maxCount: MAX_DEAL,
	})
	const userId =
		query.personal && !query.keep ? await getUserIdFromRequest({ request }).catch(() => null) : null
	const rolls = await dealStartRolls({
		seed: query.seed,
		count: query.count,
		exclude: query.exclude,
		userId,
		keep: query.keep,
	})
	return json<RollsResponse>({ rolls, seed: query.seed }, { headers: NO_STORE })
}

export const loader = presentCatalogLoader(canonicalLoader, {})
