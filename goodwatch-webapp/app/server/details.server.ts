import { TITLE_VIDEO_PREDICATE } from "./title-video-sql"
import { PERSON_PHOTO_COLUMN } from "~/server/person-photo-sql"
import { readTitleAwardData } from "./title-awards-read"
import type { AwardDisplayRow } from "./title-awards"
import { applyCorrections } from "./feedback/apply-corrections.server"
import { overlayTitles } from "./media-overlay.server.ts"
import { CREW_ROLES } from "~/ui/details/crew-roles"
import { query } from "~/utils/crate"
import { CAST_DOCUMENT_SIZE } from "~/utils/title-cast"
import { castRowsCTEs, selectedCastRows } from "./title-cast-sql"
import { createTitleDetailsGetters } from "./title-details-cache"
import { crewPeople, selectedCrewCTEs, type CrewRole } from "./title-crew-sql.ts"
import { generateMediaFieldAssignments, getFieldsByMediaType } from "./title-details-fields"
import type { RawTitleDetails } from "./title-details-shape"
export {
	DETAILS_MISSING_CACHE_NAME,
	DETAILS_MISSING_TTL_SECONDS,
	DETAILS_MOVIE_CACHE_NAME,
	DETAILS_SHOW_CACHE_NAME,
	DETAILS_TTL_MINUTES,
	DETAILS_STALE_MINUTES,
} from "./title-details-cache"

const _fetchFromDB = async (
	mediaType: "movie" | "show",
	mediaId: string,
	country: string,
	_language: string,
): Promise<RawTitleDetails | null> => {
	// mediaId and country are interpolated into the SQL below, so only safe shapes may pass.
	if (!/^\d+$/.test(mediaId)) return null
	const safeCountry = /^[A-Za-z]{2}$/.test(country) ? country : ""

	const mediaTable = mediaType === "movie" ? "movie" : "show"
	const fields = getFieldsByMediaType(mediaType).join(", ")
	const mediaFieldAssignments = generateMediaFieldAssignments(mediaType)
	const awards = readTitleAwardData(
		(sql, args, signal) => query<AwardDisplayRow>(sql, args, { signal }),
		mediaType,
		Number(mediaId),
	).catch(() => undefined)

	const result = (await query(`
		WITH
				params_media_tmdb_id AS (SELECT ${mediaId} AS val),
				params_media_type AS (SELECT '${mediaType}' AS val),
				params_country_code AS (SELECT '${safeCountry}' AS val),

				-- main movie/show entity
				media_data AS (
						SELECT ${fields} FROM ${mediaTable} WHERE tmdb_id = (SELECT val FROM params_media_tmdb_id) LIMIT 1
				),

				${
					mediaType === "movie"
						? `movie_series AS (
								SELECT {
										id = ms.tmdb_id,
										movie_ids = (
												SELECT array_agg(m.tmdb_id)
												FROM movie m
												WHERE m.movie_series_id = ms.tmdb_id
										)
								} AS val
								FROM movie_series ms
								WHERE ms.tmdb_id = (SELECT movie_series_id FROM media_data)
								LIMIT 1
						),`
						: ""
				}		
						    
				${
					mediaType === "show"
						? `seasons AS (
								SELECT {
										season_number = s.season_number,
										episode_count = s.episode_count,
                                        tmdb_id = s.tmdb_id
								} AS val
								FROM season s
								WHERE s.show_id = (SELECT tmdb_id FROM media_data) 
								ORDER BY s.air_date ASC
						),`
						: ""
				}

				-- Streaming
				streaming_availabilities AS (
						SELECT array_agg(obj) AS val
						FROM (
								SELECT {
										streaming_service_id = streaming_service_id,
										streaming_type = streaming_type,
										tmdb_link = tmdb_link,
										stream_url = stream_url,
										price_dollar = price_dollar,
										quality = quality
								} AS obj
								FROM streaming_availability
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
									AND country_code = (SELECT val FROM params_country_code)
								GROUP BY 1
						) AS sub
				),
		
				-- Every country's offers, one row per country, offer type and service: the where-to-watch block
				-- tells which other countries have the title, and its country list counts the services of each.
				streaming_countries AS (
						SELECT array_agg(obj) AS val
						FROM (
								SELECT {
										country_code = country_code,
										streaming_type = streaming_type,
										streaming_service_id = streaming_service_id
								} AS obj
								FROM streaming_availability
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
								GROUP BY 1
						) AS sub
				),

				-- The services of every country, so that the other countries can show their logos too.
				streaming_service_ids AS (
						SELECT array_agg(streaming_service_id) AS ids
						FROM (
								SELECT DISTINCT streaming_service_id
								FROM streaming_availability
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
						) as sub
				),
		
				streaming_services AS (
						SELECT array_agg(obj) AS val
						FROM (
								SELECT {
										tmdb_id = tmdb_id,
										name = name,
										logo = logo_path,
										-- The services are every country's, and a service has an order only for the countries it is
										-- in. Asking an object for a key it doesn't have fails the statement, so the key is checked first.
										order_default = CASE
												WHEN (SELECT val FROM params_country_code) = ANY(object_keys(order_by_country))
												THEN subscript(order_by_country, (SELECT val FROM params_country_code))
										END
								} AS obj
								FROM streaming_service
								WHERE tmdb_id = ANY((SELECT ids FROM streaming_service_ids))
								GROUP BY 1
						) AS sub
				),

				-- Actor and crew fetching
				appeared_in_data AS (
						SELECT person_tmdb_id, character, order_default
						FROM person_appeared_in
						WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
							AND media_type = (SELECT val FROM params_media_type)
				),
				worked_on_data AS (
						SELECT person_tmdb_id, credit_id, job, department, episode_count_total
						FROM person_worked_on
						WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
							AND media_type = (SELECT val FROM params_media_type)
				),
				person_ids AS (
						SELECT array_agg(person_tmdb_id) as ids FROM (
								SELECT person_tmdb_id FROM appeared_in_data
								UNION ALL
								SELECT person_tmdb_id FROM worked_on_data
						) as sub
				),
				people_data AS (
						SELECT tmdb_id, name, popularity, ${PERSON_PHOTO_COLUMN}
						FROM person
						WHERE tmdb_id = ANY((SELECT ids FROM person_ids))
				),

                ${castRowsCTEs},
                top_cast AS (SELECT array_agg(id) AS ids FROM (SELECT id FROM cast_people ORDER BY ord ASC, id ASC LIMIT ${CAST_DOCUMENT_SIZE}) AS t),
                crew_rows AS (
                  SELECT p.tmdb_id AS id, pw.credit_id AS credit_id, p.name AS name, pw.job AS job, pw.department AS department, p.popularity AS popularity, pw.episode_count_total AS episode_count_total
                  FROM worked_on_data pw JOIN people_data p ON pw.person_tmdb_id = p.tmdb_id
                ),
                ${selectedCrewCTEs},
				backdrops AS (
						SELECT array_agg(obj) as val
						FROM (
								SELECT {
										width = width,
										height = height,
										file_path = url_path,
										vote_count = tmdb_vote_count,
										aspect_ratio = aspect_ratio,
										vote_average = tmdb_vote_average
								} AS obj
								FROM media_image
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
									AND image_type = 'backdrops'
								GROUP BY 1
						) as sub
				),
				images AS (
						SELECT {
								backdrops = (SELECT val FROM backdrops)
						} as val
				),
		
				clips AS (
						SELECT array_agg(obj) as val
						FROM (
								SELECT {
										id = tmdb_id,
										key = site_key,
										name = name,
										site = site,
										size = size,
										type = video_type,
										official = official,
										iso_639_1 = language_code,
										iso_3166_1 = country_code,
										published_at = published_at
								} AS obj
								FROM media_video
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
									AND video_type = 'Clip'
									AND ${TITLE_VIDEO_PREDICATE}
								GROUP BY 1
						) as sub
				),
				trailers AS (
						SELECT array_agg(obj) as val
						FROM (
								SELECT {
										id = tmdb_id,
										key = site_key,
										name = name,
										site = site,
										size = size,
										type = video_type,
										official = official,
										iso_639_1 = language_code,
										iso_3166_1 = country_code,
										published_at = published_at
								} AS obj
								FROM media_video
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
									AND video_type = 'Trailer'
									AND ${TITLE_VIDEO_PREDICATE}
								GROUP BY 1
						) as sub
				),
				featurettes AS (
						SELECT array_agg(obj) as val
						FROM (
								SELECT {
										id = tmdb_id,
										key = site_key,
										name = name,
										site = site,
										size = size,
										type = video_type,
										official = official,
										iso_639_1 = language_code,
										iso_3166_1 = country_code,
										published_at = published_at
								} AS obj
								FROM media_video
								WHERE media_tmdb_id = (SELECT val FROM params_media_tmdb_id)
									AND media_type = (SELECT val FROM params_media_type)
									AND video_type = 'Featurette'
									AND ${TITLE_VIDEO_PREDICATE}
								GROUP BY 1
						) as sub
				),
				videos AS (
						SELECT {
								clips = (SELECT val FROM clips),
								trailers = (SELECT val FROM trailers),
								featurettes = (SELECT val FROM featurettes)
						} as val
				)
		
		-- final result
		SELECT {
				details = {
						${mediaFieldAssignments}
				},
				${mediaType === "movie" ? "movie_series = (SELECT val FROM movie_series)," : ""}
				${mediaType === "show" ? "seasons = ARRAY(SELECT val FROM seasons)," : ""}
				streaming_availabilities = (SELECT val FROM streaming_availabilities),
				streaming_services = (SELECT val FROM streaming_services),
				streaming_countries = (SELECT val FROM streaming_countries),
				cast_total = (SELECT count(*) FROM cast_people),
                cast_lead_rows = ARRAY(SELECT {id = id, name = name} FROM cast_rows ORDER BY order_default ASC, id ASC LIMIT 5),
                cast_rows = ${selectedCastRows("top_cast")},
                crew = {${Object.entries(CREW_ROLES)
									.map(([key]) => `${key} = ${crewPeople(key as CrewRole)}`)
									.join(",")}},
                credits = {
                  directors = ${crewPeople("directors", 5)},
                  composers = ${crewPeople("composers", 5)}
                },
                images = (SELECT val FROM images),
				videos = (SELECT val FROM videos)
		} AS media
		FROM media_data m;
	`)) as { media: RawTitleDetails }[]

	if (!result[0]) return null
	const { media } = result[0]
	const reportedAwards = await awards
	if (reportedAwards === "late") media.awards_late = true
	else if (reportedAwards) {
		media.awards = reportedAwards.awards
		media.award_results = reportedAwards.results
	}
	if (!media.details.title) {
		media.details.title = media.details.original_title || ""
	}
	if (!media.details.genres) {
		media.details.genres = []
	}
	return media
}

const canonicalDetails = createTitleDetailsGetters(_fetchFromDB)
/** Live corrections (dates, the country's offers, cast) on the cached details, keyed by the canonical title id. */
const correctedDetails = <T extends { details: { tmdb_id: number } }>(
	kind: "movie" | "show",
	country: string | undefined,
	media: T,
) =>
	applyCorrections(
		{ kind, id: Number(media.details.tmdb_id), country: country?.toUpperCase() },
		media,
	)
export async function getDetailsForMovie(
	params: import("./types/details-types").DetailsMovieParams,
	options?: { bypassCache?: boolean; canonical?: boolean },
) {
	// Live corrections apply after the cache, so a correction needs no cache reset to show.
	const media = await correctedDetails(
		"movie",
		params.country,
		await canonicalDetails.getDetailsForMovie(
			{ ...params, language: "en" },
			{ bypassCache: !!options?.bypassCache },
		),
	)
	if (options?.canonical) return media
	const [details] = await overlayTitles(
		[{ ...media.details, media_type: "movie" as const }],
		params.language,
	)
	return { ...media, details }
}
export async function getDetailsForShow(
	params: import("./types/details-types").DetailsShowParams,
	options?: { bypassCache?: boolean; canonical?: boolean },
) {
	const media = await correctedDetails(
		"show",
		params.country,
		await canonicalDetails.getDetailsForShow(
			{ ...params, language: "en" },
			{ bypassCache: !!options?.bypassCache },
		),
	)
	if (options?.canonical) return media
	const [details] = await overlayTitles(
		[{ ...media.details, media_type: "show" as const }],
		params.language,
	)
	return { ...media, details }
}
