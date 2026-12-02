// PROTOTYPE (start page, round 1) - throwaway, never merge. GET only: one spark's full results, a page at a time.
// /prototype/start-spark?id=movies.mood-cozy.genre-comedy&page=2  ->  { spark, titles, hasMore, page }
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { loadSparkTitles } from "~/prototype/start/kit/sparks.server"

const headers = { "Cache-Control": "private, no-store" }

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const id = params.get("id") ?? ""
	const page = Math.max(1, Math.min(200, Number(params.get("page")) || 1))
	const result = await loadSparkTitles({ id, page })
	return json(result, { status: result.spark ? 200 : 404, headers })
}
