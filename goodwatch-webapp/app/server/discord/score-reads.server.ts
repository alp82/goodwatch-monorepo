import { episodeMapping } from "../../domain/tracking/episode-mappings.server.ts"

async function seasonLayout(id: number) {
	const { query } = await import("../../utils/crate")
	const [seasons, counts] = await Promise.all([
		query<{ season_number: number; score: number | null }>(
			"SELECT season_number, imdb_user_score_original AS score FROM imdb_season WHERE show_id=? AND season_number>0 ORDER BY season_number LIMIT 10000",
			[id],
		),
		query<{ n: number }>("SELECT count(*) AS n FROM season WHERE show_id=? AND season_number>0", [
			id,
		]),
	])
	return { seasons, catalog: Number(counts[0]?.n ?? 0) }
}

export async function ratings(
	id: string,
	season?: number,
	readGrid: typeof import("../episode-grid.server").getEpisodeGrid = async (args) =>
		(await import("../episode-grid.server")).getEpisodeGrid(args),
	layout = seasonLayout,
) {
	const showId = id.slice(5)
	const { catalog, seasons: summary } = await layout(Number(showId))
	// IMDb's published vote-weighted rows are exactly the grid scores unless the site redraws seasons.
	// Reviewed mappings and different season breaks require the public grid to compute the displayed groups.
	if (
		season === undefined &&
		!episodeMapping(Number(showId)) &&
		catalog > 0 &&
		catalog === summary.length
	)
		return {
			rows: summary.map((s) => ({
				number: s.season_number,
				score: s.score && s.score > 0 ? s.score : null,
			})),
			summaryPage: 0,
		}
	const grid = await readGrid({ showId, finerOnImdb: catalog > 0 && summary.length > catalog })
	const seasons = grid?.seasons ?? []
	if (season === undefined)
		return {
			rows: seasons.map((s) => ({ number: s.number, score: s.scores.imdb?.score ?? null })),
			summaryPage: 0,
		}
	const index = seasons.findIndex((s) => s.number === season)
	const episodes = seasons[index]?.episodes ?? []
	return {
		rows: episodes.map((e) => ({ number: e.number, score: e.unrated ? null : e.score })),
		summaryPage: Math.max(0, Math.floor(index / 25)),
	}
}
