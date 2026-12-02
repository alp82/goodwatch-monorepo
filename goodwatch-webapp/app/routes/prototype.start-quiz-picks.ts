// PROTOTYPE (start page, round 3) - throwaway, never merge. GET only, reads only: the quiz's recommendations.
// /prototype/start-quiz-picks?loved=movie:603,movie:27205,show:1396&exclude=movie:604&limit=8
//   -> { recommendations: [{ tmdb_id, media_type, match_percentage, fingerprint_keys }], source: "real" | "fallback" }
// The real guest recommendations when they answer; here (no Qdrant) the title snapshot's (kit/quiz.server.ts).
// `source=free` skips the real read.
import { type LoaderFunctionArgs, json } from "@remix-run/node"
import { loadQuizRecs } from "~/prototype/start/kit/quiz.server"
import type { QuizTitle } from "~/prototype/start/kit/types"

const headers = { "Cache-Control": "private, no-store" }

const titles = (value: string | null): QuizTitle[] =>
	(value ?? "").split(",").flatMap((token): QuizTitle[] => {
		const [kind, id] = token.split(":")
		const tmdb_id = Number(id)
		return (kind === "movie" || kind === "show") && Number.isInteger(tmdb_id) && tmdb_id > 0
			? [{ media_type: kind, tmdb_id }]
			: []
	})

export async function loader({ request }: LoaderFunctionArgs) {
	const params = new URL(request.url).searchParams
	const result = await loadQuizRecs({
		loved: titles(params.get("loved")),
		exclude: titles(params.get("exclude")),
		limit: Number(params.get("limit")) || undefined,
		source: params.get("source") === "free" ? "free" : "auto",
	})
	return json(result, { headers })
}
