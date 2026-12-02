// PROTOTYPE (start page, round 3) - throwaway, never merge. Reads only.
// The quiz's recommendations for the kit (README.md, "Round 3").
//
// Today's start page asks /api/guest-recommendations for them (ui/taste/guest-pick.ts), which reads Qdrant. The
// prototype's server has no Qdrant (the port is closed), so that request answers 500 here. This asks the same server
// function first, and when it fails, answers from the title snapshot in memory instead: the three loved titles as a
// taste vector (the same formula a search's "loved" titles use, taste/inline.server.ts), then the well-known titles
// that fit it best. Same shape as the real answer, marked `source: "fallback"`.
import type { FilterState } from "~/domain/filter-state"
import { base, released, votesOf } from "~/server/browse/rows.server"
import {
	getGuestMovieRecommendations,
	getGuestShowRecommendations,
} from "~/server/guest-recommendations.server"
import { inlineTaste } from "~/server/taste/inline.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import { TIERS } from "./sparks.server"
import type { QuizRec, QuizRecsResponse, QuizTitle } from "./types"

/** After the real read failed, it isn't tried again for this long (a closed port answers at once, but logs). */
const REAL_RETRY_MS = 5 * 60_000
let realFailedAt = 0

async function realRecs(loved: QuizTitle[], exclude: QuizTitle[], limit: number): Promise<QuizRec[] | null> {
	if (Date.now() - realFailedAt < REAL_RETRY_MS) return null
	try {
		const scored_items = loved.map((t) => ({ ...t, score: 10 }))
		const kinds = [...new Set(loved.map((t) => t.media_type))]
		const lists = await Promise.all(
			kinds.map((kind) =>
				(kind === "movie" ? getGuestMovieRecommendations : getGuestShowRecommendations)({
					scored_items,
					exclude_ids: exclude,
					limit,
				}),
			),
		)
		return lists.flat().map((r) => ({
			tmdb_id: r.tmdb_id,
			media_type: r.media_type,
			match_percentage: r.match_percentage,
			fingerprint_keys: r.fingerprint_keys,
		}))
	} catch (error) {
		realFailedAt = Date.now()
		console.info(
			"Start prototype: the real guest recommendations aren't reachable here, the quiz answers from the title snapshot.",
			error instanceof Error ? error.message.split("\n")[0] : error,
		)
		return null
	}
}

/** The well-known titles of the kinds loved that fit the loved titles' taste best, from the snapshot in memory. */
function snapshotRecs(loved: QuizTitle[], exclude: QuizTitle[], limit: number): QuizRec[] {
	const snapshot = getTitleSnapshot()
	if (!snapshot) return []
	const lovedKeys = loved.map((t) => titleKey(t.media_type, t.tmdb_id))
	const taste = inlineTaste(null, { loved: lovedKeys } as Partial<FilterState> as FilterState, snapshot)
	if (!taste?.vector) return []
	const skip = new Set([...lovedKeys, ...exclude.map((t) => titleKey(t.media_type, t.tmdb_id))])
	const out: QuizRec[] = []
	for (const kind of [...new Set(loved.map((t) => t.media_type))]) {
		const b = base(kind)
		if (!b) continue
		const pointIds = b.snap.columns.pointIds
		// Titles with an audience (the spark pool's second tier), so a pick is something a guest can have heard of.
		const audience = TIERS[kind][1]
		const candidates: number[] = []
		for (const r of b.rows) {
			if (!released(b, r) || votesOf(b, r) < audience) continue
			const key = pointIds[r] as number
			if (!skip.has(key)) candidates.push(key)
		}
		const fit = taste.percentile(candidates)
		const best = candidates
			.map((key, i) => ({ key, fit: fit[i] ?? -1 }))
			.sort((x, y) => y.fit - x.fit)
			.slice(0, limit)
		const match = taste.match(best.map((x) => x.key))
		best.forEach((x, i) => {
			const { mediaType, tmdbId } = parseTitleKey(x.key)
			out.push({
				tmdb_id: tmdbId,
				media_type: mediaType as "movie" | "show",
				match_percentage: match[i] ?? 0,
				fingerprint_keys: taste.reasons(x.key, 3),
			})
		})
	}
	return out
}

/** `limit` recommendations per kind of title loved, best match first. Never throws. */
export async function loadQuizRecs(options: {
	loved: QuizTitle[]
	exclude?: QuizTitle[]
	limit?: number
	/** "free" skips the real read. */
	source?: "auto" | "free"
}): Promise<QuizRecsResponse> {
	const loved = options.loved.slice(0, 20)
	const exclude = (options.exclude ?? []).slice(0, 200)
	const limit = Math.max(1, Math.min(20, Math.floor(options.limit ?? 8)))
	const sorted = (recs: QuizRec[]) => [...recs].sort((a, b) => b.match_percentage - a.match_percentage)
	if (!loved.length) return { recommendations: [], source: "fallback" }
	if (options.source !== "free") {
		const real = await realRecs(loved, exclude, limit)
		if (real?.length) return { recommendations: sorted(real), source: "real" }
	}
	try {
		return { recommendations: sorted(snapshotRecs(loved, exclude, limit)), source: "fallback" }
	} catch (error) {
		console.error("Start prototype: the quiz's recommendations failed", error)
		return { recommendations: [], source: "fallback" }
	}
}
