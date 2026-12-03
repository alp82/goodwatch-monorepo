// PROTOTYPE (start page, round 1) - throwaway, never merge. GET only: one spark's full results, a page at a time.
// /prototype/start-spark?id=movies.mood-cozy.genre-comedy&page=2  ->  { spark, titles, hasMore, page }
// Round 3: `&lines=1` gives any blend a line and a hue (kit README, "Round 3").
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { dressSpark, multiEntries } from "~/prototype/start/kit/multi.server"
import { ensureSparkTropes, tidySparkLabel } from "~/prototype/start/kit/picker.server"
import { loadSparkTitles } from "~/prototype/start/kit/sparks.server"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const id = params.get("id") ?? ""
	const page = Math.max(1, Math.min(200, Number(params.get("page")) || 1))
	// Round 3: `lines=1` answers as the two-or-three-part deal shows a spark: never without a line or a hue (a free
	// blend's line is composed from its parts), its label tidied.
	// Round 4: a trope the tag picker's search found (outside the catalog) has its titles read first, so its sparks
	// answer like any other; two tropes are said as one phrase ("with a red herring and an unreliable narrator").
	await ensureSparkTropes(id)
	if (params.get("lines") === "1") {
		const dressed = await loadSparkTitles({ id, page, extra: multiEntries() })
		const said = dressed.spark ? await dressSpark(dressed.spark) : null
		const spark = said ? { ...said, label: tidySparkLabel(said.id, said.label) } : null
		return json({ ...dressed, spark }, { status: spark ? 200 : 404, headers })
	}
	const result = await loadSparkTitles({ id, page })
	return json(result, { status: result.spark ? 200 : 404, headers })
}
