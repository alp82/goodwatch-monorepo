// PROTOTYPE (start page, round 1) - throwaway, never merge. GET only: a deal of sparks for a client-side shuffle.
// /prototype/start-sparks?seed=&count=&exclude=id,id&kinds=mix,trope  ->  { sparks, seed }
// `?pool=1` lists the whole pool (labels and lines) for the kit's check.
// Round 3: `&parts=2-3` deals (and with `pool=1` lists) only sparks of two or three parts.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { multiSummary } from "~/prototype/start/kit/multi.server"
import { loadSparks, poolSummary } from "~/prototype/start/kit/sparks.server"
import { SPARK_KINDS, type SparkKind } from "~/prototype/start/kit/types"
import { getUserIdFromRequest } from "~/utils/auth"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	// Round 3: `parts=2-3` deals only sparks of two or three parts (multi.server.ts), each with a line and a hue.
	const parts = params.get("parts") === "2-3" ? ("2-3" as const) : undefined
	if (params.get("pool") === "1") return json(await (parts ? multiSummary() : poolSummary()), { headers })
	const seed = (params.get("seed") ?? "").slice(0, 40) || Math.random().toString(36).slice(2, 10)
	const count = Math.max(1, Math.min(40, Number(params.get("count")) || 12))
	const list = (name: string) => (params.get(name) ?? "").split(",").filter(Boolean)
	const kinds = list("kinds").filter((k): k is SparkKind => SPARK_KINDS.includes(k as SparkKind))
	// `personal=1` puts the member's own sparks first, as the page's first deal does.
	const userId =
		params.get("personal") === "1" ? await getUserIdFromRequest({ request }).catch(() => null) : null
	const sparks = await loadSparks({ seed, count, exclude: list("exclude").slice(0, 200), kinds, userId, parts })
	return json({ sparks, seed }, { headers })
}
