// The start page's tag menu: what one tag of a roll can become. GET only, read only.
// /api/start/tag-choices?id=movies.mood-trippy.trope-unreliable-narrator&slot=0      (the tag to replace)
// /api/start/tag-choices?id=movies.mood-cozy.genre-comedy&slot=add                   (a third tag)
// /api/start/tag-choices?id=…&slot=…&q=narr                                          (a search across all kinds)
//   -> { roll, slot, q, kinds, choices, best, remove, deep } (domain/start-roll/roll.ts `TagChoicesResponse`)
// 404 with `roll: null` for an id that names no roll. The same for everyone, so caches may keep it for a few minutes.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import type { TagChoicesResponse } from "~/domain/start-roll/roll"
import { rateLimiter } from "~/server/rate-limit.server"
import {
	NO_STORE,
	SHARED,
	refuseStartRead,
	tagChoicesQuery,
} from "~/server/start-page/start-api.server"
import { loadTagChoices } from "~/server/start-page/tag-choices.server"

const NOTHING: TagChoicesResponse = {
	roll: null,
	slot: null,
	q: "",
	kinds: [],
	choices: [],
	best: [],
	remove: null,
	deep: false,
}

export async function loader({ request }: LoaderFunctionArgs) {
	const refused = await refuseStartRead(request, "tag-choices", rateLimiter)
	if (refused) return refused
	const query = tagChoicesQuery(new URL(request.url).searchParams)
	const answer = query ? await loadTagChoices(query) : NOTHING
	// A search that couldn't look through every trope yet (the index is loading) is asked again: nothing keeps it.
	const whole = !!answer.roll && (!answer.q || answer.deep || answer.q.length < 3)
	return json<TagChoicesResponse>(answer, {
		status: answer.roll ? 200 : 404,
		headers: whole ? SHARED : NO_STORE,
	})
}
