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
// Crate timestamps can be Dates on a fresh read and ISO strings after a JSON cache hit.
type Timestamp = number | string | Date | null
function milliseconds(value: Timestamp | undefined) {
	if (value == null) return null
	const ms = new Date(value).getTime()
	return Number.isFinite(ms) ? ms : null
}
type DatedRow = Pick<EpisodeListRow, "tmdb_id" | "episode_number" | "season_number"> & {
	air_date: Timestamp
	release_at?: Timestamp
}
export function episodeDates(rows: DatedRow[], now = Date.now()) {
	const dates = new Map<number, string>()
	const regular = rows
		.flatMap((row) => {
			const air = milliseconds(row.air_date)
			if (air === null) return []
			const airDate = utcDay(air)
			dates.set(row.tmdb_id, airDate)
			if (row.season_number <= 0 || row.episode_number <= 0) return []
			const episode = {
				episode_tmdb_id: row.tmdb_id,
				season_number: row.season_number,
				episode_number: row.episode_number,
				air_date: airDate,
			}
			return [
				{ episode, aired: released({ airDate, releaseAt: milliseconds(row.release_at) }, now) },
			]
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
