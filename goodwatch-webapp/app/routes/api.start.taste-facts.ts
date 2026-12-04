// The facts behind the start page's taste read (domain/taste-read.ts). GET only, read only, nothing stored.
// /api/start/taste-facts?ids=movie:603,show:1396  ->  { traits, titles: { "movie:603": { raw, z, tags } } }
// Up to 200 titles a request; a title the title snapshot doesn't know is left out. A lookup in memory, the same for
// everyone and only changing with the snapshot, so shared caches keep it as other catalog data.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { tasteFactRefs } from "~/domain/taste-facts"
import type { TasteFacts } from "~/domain/taste-read"
import { PUBLIC_DATA_CACHE_CONTROL } from "~/server/cache-identity.server"
import { rateLimiter } from "~/server/rate-limit.server"
import { NO_STORE, refuseStartRead } from "~/server/start-page/start-api.server"
import { loadTasteFacts } from "~/server/start-page/taste-facts.server"

export async function loader({ request }: LoaderFunctionArgs) {
	const refused = await refuseStartRead(request, "taste-facts", rateLimiter)
	if (refused) return refused
	const refs = tasteFactRefs(new URL(request.url).searchParams.get("ids"))
	const { ready, ...facts } = loadTasteFacts(refs)
	// While the title snapshot loads nothing is known: the page asks again.
	return json<TasteFacts>(facts, {
		headers: ready ? { "Cache-Control": PUBLIC_DATA_CACHE_CONTROL } : NO_STORE,
	})
}
