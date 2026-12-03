// PROTOTYPE (start page, round 4) - throwaway, never merge. Reads only, free, nothing stored: recommendations for
// demos (kit README, "Round 4"). GET with a query, or POST with the same fields as JSON (for long lists).
// /prototype/start-recs?loved=movie:157336,movie:329865[&disliked=…][&within=<spark id>][&media=movie|show|all]
//                      [&count=12][&exclude=movie:1,show:2]
//   -> { titles: [SparkTitle & { match, because, becauseKey, reasons }], loved: SparkTitle[], within, source }
// /prototype/start-recs?loved=…&match=movie:603,show:1396[&reasons=1]
//   -> { match: { "movie:603": 78, … }, reasons: { … } }      (the match of titles already on screen)
// /prototype/start-recs?demo=1  -> { tastes: DemoTaste[] }     (what kit/demo-tastes.ts was made from)
import { type ActionFunctionArgs, type LoaderFunctionArgs, json } from "@remix-run/node"
import { DEMO_SEEDS, loadMatches, loadRecs, resolveTastes } from "~/prototype/start/kit/recs.server"

const headers = { "Cache-Control": "private, no-store" }

type Fields = Record<string, unknown>
const list = (value: unknown): string[] =>
	Array.isArray(value)
		? value.map(String)
		: typeof value === "string" && value
			? value.split(",")
			: []
const text = (value: unknown) => (typeof value === "string" && value ? value : null)

async function answer(fields: Fields) {
	if (fields.demo) return json({ tastes: await resolveTastes(DEMO_SEEDS) }, { headers })
	const loved = list(fields.loved)
	const disliked = list(fields.disliked)
	if (fields.match !== undefined && fields.match !== null)
		return json(loadMatches({ loved, disliked, titles: list(fields.match), reasons: !!fields.reasons }), { headers })
	return json(
		await loadRecs({
			loved,
			disliked,
			within: text(fields.within),
			media: text(fields.media),
			count: Number(fields.count) || undefined,
			exclude: list(fields.exclude),
		}),
		{ headers },
	)
}

export async function loader({ request }: LoaderFunctionArgs) {
	return answer(Object.fromEntries(new URL(request.url).searchParams))
}

export async function action({ request }: ActionFunctionArgs) {
	const body = (await request.json().catch(() => null)) as Fields | null
	return answer(body && typeof body === "object" ? body : {})
}
