// What one loved title brings on the start page (`/api/start/recommendations`): the reads behind recommendations.ts.
//
// - The recommender is the one today's guest picks use (server/guest-recommendations.server.ts, the loved title as
//   one scored item at 10: with a single title that is Qdrant's recommend-by-example among well-known, well-rated
//   titles of the same kind).
// - The stand-in is read from the title snapshot in memory: the loved title's fingerprint as a taste (the formula a
//   search's loved titles use, server/taste/inline.server.ts), and the titles of its kind with an audience and a fair
//   score that fit it best, the better known a little ahead. No store is asked, so it answers whenever the snapshot
//   is loaded.
// - Neither is the typed search: nothing here costs money or writes history.
import type { FilterState } from "~/domain/filter-state"
import { AUDIENCE } from "~/domain/start-roll/blends"
import { type RollTitle, type TitleRef, parseTitleRef } from "~/domain/start-roll/roll"
import { base, released, votesOf } from "~/server/browse/rows.server"
import {
	getGuestMovieRecommendations,
	getGuestShowRecommendations,
} from "~/server/guest-recommendations.server"
import { inlineTaste } from "~/server/taste/inline.server"
import { query } from "~/utils/crate"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import { type LovedTitle, createRecommendations } from "./recommendations"
import { displaysOf, franchiseOf, rollTitleOf } from "./roll-blends.server"

/** A stand-in title has an audience and isn't badly rated (the GoodWatch score, 0 to 100). */
const MIN_SCORE = 58
/** Ratings count a little beside the fit, so a stand-in title is more often one people know (per tenfold ratings). */
const KNOWN_BONUS = 0.012

async function recommend(loved: LovedTitle, limit: number): Promise<LovedTitle[]> {
	const read =
		loved.media_type === "movie" ? getGuestMovieRecommendations : getGuestShowRecommendations
	const found = await read({ scored_items: [{ ...loved, score: 10 }], exclude_ids: [], limit })
	return found.map(({ media_type, tmdb_id }) => ({ media_type, tmdb_id }))
}

function standIn(loved: LovedTitle, limit: number): LovedTitle[] {
	const b = base(loved.media_type)
	if (!b) return []
	const own = titleKey(loved.media_type, loved.tmdb_id)
	const taste = inlineTaste(null, { loved: [own] } as Partial<FilterState> as FilterState, b.snap)
	if (!taste?.vector) return []
	const columns = b.snap.columns
	const audience = AUDIENCE[loved.media_type].some
	const ranked: { key: number; rank: number }[] = []
	for (const row of b.rows) {
		if (!released(b, row)) continue
		const votes = votesOf(b, row)
		if (votes < audience || columns.scores[row] < MIN_SCORE) continue
		const key = columns.pointIds[row] as number
		if (key === own) continue
		const cosine = b.snap.cosineAt(row, taste.vector)
		if (cosine !== null)
			ranked.push({ key, rank: cosine + KNOWN_BONUS * Math.log10(votes / audience) })
	}
	return ranked
		.sort((a, b) => b.rank - a.rank)
		.slice(0, limit)
		.map(({ key }) => {
			const { mediaType, tmdbId } = parseTitleKey(key)
			return { media_type: mediaType as "movie" | "show", tmdb_id: tmdbId }
		})
}

async function titles(refs: readonly TitleRef[]): Promise<Map<TitleRef, RollTitle>> {
	const keys = new Map<number, TitleRef>()
	for (const ref of refs) {
		const title = parseTitleRef(ref)
		if (title) keys.set(titleKey(title.media_type, title.tmdb_id), ref)
	}
	const displays = await displaysOf([...keys.keys()])
	const out = new Map<TitleRef, RollTitle>()
	for (const [key, ref] of keys) {
		const display = displays.get(key)
		const title = display && rollTitleOf(display)
		if (title) out.set(ref, title)
	}
	return out
}

async function movieSeries(refs: readonly TitleRef[]): Promise<Record<TitleRef, number>> {
	const ids = refs.flatMap((ref) => {
		const title = parseTitleRef(ref)
		return title?.media_type === "movie" ? [title.tmdb_id] : []
	})
	if (!ids.length) return {}
	try {
		const rows = await query<{ tmdb_id: number; movie_series_id: number }>(
			"SELECT tmdb_id, movie_series_id FROM movie WHERE tmdb_id = ANY(?) AND movie_series_id > 0",
			[ids as never],
		)
		return Object.fromEntries(rows.map((row) => [`movie:${row.tmdb_id}`, row.movie_series_id]))
	} catch (error) {
		console.error("Start page: reading movie series failed", error)
		return {}
	}
}

const recommendations = createRecommendations({
	recommend,
	standIn,
	titles,
	movieSeries,
	franchiseOf,
})

/** At most `count` titles for the loved title ("movie:603"), the closest first. Never throws. */
export const loadRecommendations = recommendations.load
