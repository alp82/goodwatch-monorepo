// The start page's deal of rolls (docs/implementation/start-page-redesign.md), for the page's own "Roll again" once
// its first deal runs out. GET only, read only.
// - /api/start/rolls?seed=&count=&exclude=id,id  ->  { rolls, seed }: `count` rolls (1 to 40, 8 by default) without
//   their titles (/api/start/roll brings a roll's), leaving out the ids the page has shown. The same seed deals the
//   same rolls while the pool is the same; without a seed the answer names the one it used. `personal=1` puts a
//   member's own rolls in front, with their titles.
// - /api/start/rolls?index=1  ->  { rolls: [{ id, label }] }: every roll of the pool, for "keep this tag".
// A deal is made for one page and never stored; the index is the same for everyone.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { MAX_DEAL } from "~/domain/start-roll/deal"
import type { RollIndexResponse, RollsResponse } from "~/domain/start-roll/roll"
import { presentCatalogLoader } from "~/server/media-payload.server"
import { rateLimiter } from "~/server/rate-limit.server"
import { dealStartRolls, loadRollIndex } from "~/server/start-page/roll-pool.server"
import { NO_STORE, SHARED, dealQuery, refuseStartRead } from "~/server/start-page/start-api.server"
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
	if (query.index) {
		const { rolls, complete } = await loadRollIndex()
		// A pool that is still filling isn't the whole index yet.
		return json<RollIndexResponse>({ rolls }, { headers: complete ? SHARED : NO_STORE })
	}
	const userId = query.personal ? await getUserIdFromRequest({ request }).catch(() => null) : null
	const rolls = await dealStartRolls({
		seed: query.seed,
		count: query.count,
		exclude: query.exclude,
		userId,
	})
	return json<RollsResponse>({ rolls, seed: query.seed }, { headers: NO_STORE })
}

export const loader = presentCatalogLoader(canonicalLoader, {})
