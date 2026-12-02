// PROTOTYPE (start page, round 3) - throwaway, never merge. GET only, reads only: what a spark's tag can become.
// /prototype/start-tag-choices?id=movies.mood-trippy.trope-unreliable-narrator&slot=0   (the tag to replace)
// /prototype/start-tag-choices?id=movies.mood-cozy.genre-comedy&slot=add                (a third tag)
//   -> { spark, slot, choices: [{ sparkId, media, part, label, line, hue, parts, written }], remove }
// `limit` (1 to 60, default 24) and `kind` (mood, trope, genre, theme, style, era, place) narrow the answer.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { loadTagChoices } from "~/prototype/start/kit/multi.server"
import type { SparkPartKind } from "~/prototype/start/kit/types"

const headers = { "Cache-Control": "private, no-store" }
const KINDS: readonly SparkPartKind[] = ["mood", "trope", "genre", "theme", "style", "era", "place"]

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const slot = params.get("slot") ?? ""
	const kind = params.get("kind")
	const result = await loadTagChoices({
		id: params.get("id") ?? "",
		slot: slot === "add" ? "add" : /^\d$/.test(slot) ? Number(slot) : -1,
		limit: Number(params.get("limit")) || undefined,
		kind: KINDS.includes(kind as SparkPartKind) ? (kind as SparkPartKind) : null,
	})
	return json(result, { status: result.spark ? 200 : 404, headers })
}
