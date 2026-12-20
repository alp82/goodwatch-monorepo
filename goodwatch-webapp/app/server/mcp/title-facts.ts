import { released, utcDay } from "../../domain/tracking/machine.ts"
import type { MovieResult, ShowResult } from "../types/details-types.tsx"
import type { EpisodeListRow } from "../tracking.server"

function year(date: string | number | null) {
	if (date == null) return null
	const value = new Date(date).getUTCFullYear()
	return Number.isFinite(value) ? value : null
}
export function titleFacts(media: MovieResult | ShowResult) {
	const details = media.details
	return {
		original_language: details.original_language_code || null,
		production_countries: details.production_country_codes ?? [],
		age_certifications: details.age_certifications ?? [],
		...(media.mediaType === "show"
			? {
					series_status: media.details.status || null,
					year_range: {
						first: year(media.details.first_air_date),
						last_aired: year(media.details.last_air_date),
					},
				}
			: {}),
	}
}
type DatedRow = Pick<
	EpisodeListRow,
	"tmdb_id" | "episode_number" | "season_number" | "air_date" | "release_at"
>
export function episodeDates(rows: DatedRow[], now = Date.now()) {
	const dates = new Map<number, string>()
	const regular = rows
		.flatMap((row) => {
			if (row.air_date == null || !Number.isFinite(row.air_date)) return []
			const airDate = utcDay(row.air_date)
			dates.set(row.tmdb_id, airDate)
			if (row.season_number <= 0 || row.episode_number <= 0) return []
			const episode = {
				episode_tmdb_id: row.tmdb_id,
				season_number: row.season_number,
				episode_number: row.episode_number,
				air_date: airDate,
			}
			return [{ episode, aired: released({ airDate, releaseAt: row.release_at ?? null }, now) }]
		})
		.sort(
			(a, b) =>
				a.episode.air_date.localeCompare(b.episode.air_date) ||
				a.episode.season_number - b.episode.season_number ||
				a.episode.episode_number - b.episode.episode_number,
		)
	const next_ep = regular.find((e) => !e.aired)?.episode ?? null
	const newest_ep = regular.reverse().find((e) => e.aired)?.episode ?? null
	return { dates, newest_ep, next_ep }
}
