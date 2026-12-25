// The streaming hints that f/sync/streaming_hints stores (docs/streaming-hints.md), read as one small table: a few
// hundred titles at most. Like the title page's "What's new on" links, a request only reads the last hints this process
// loaded: it never waits for them, and a missing table or a failed read means no hints and nothing else.
import { type HintClaim, streamingHint } from "~/domain/streaming-hint"
import type { MovieResult, ShowResult } from "~/server/types/details-types"
import { query } from "~/utils/crate"
import { lastGood } from "~/utils/last-good"
import { type TitleKey, titleKey } from "~/utils/title-key"

const MAX_AGE_MS = 10 * 60_000
const RETRY_MS = 60_000
const TICK_MS = 60_000

export type HintClaims = ReadonlyMap<TitleKey, readonly HintClaim[]>

export interface HintRow {
	media_type: "movie" | "show"
	media_tmdb_id: number
	source: string
	streaming_service_ids: number[]
	country_codes: string[]
	premiered_at: number | null
}

/** The stored hints by title. A hint whose service our catalog doesn't name is left out. */
export function claimsByTitle(
	rows: readonly HintRow[],
	services: readonly { tmdb_id: number; name: string; logo: string | null }[],
): HintClaims {
	const catalog = new Map(services.map((service) => [service.tmdb_id, service]))
	const claims = new Map<TitleKey, HintClaim[]>()
	for (const row of rows) {
		const named = row.streaming_service_ids.flatMap((id) => {
			const service = catalog.get(id)
			return service ? [{ id, name: service.name, logo: service.logo ?? "" }] : []
		})
		if (!named.length) continue
		const key = titleKey(row.media_type, row.media_tmdb_id)
		claims.set(key, [
			...(claims.get(key) ?? []),
			{
				source: row.source,
				services: named,
				countries: row.country_codes,
				premiere: row.premiered_at,
			},
		])
	}
	return claims
}

async function readClaims(): Promise<HintClaims> {
	const rows = await query<HintRow>(
		`SELECT media_type, media_tmdb_id, source, streaming_service_ids, country_codes, premiered_at
		   FROM streaming_hint ORDER BY media_type, media_tmdb_id, source LIMIT 10000`,
	)
	const ids = [...new Set(rows.flatMap((row) => row.streaming_service_ids))]
	const services = ids.length
		? await query<{ tmdb_id: number; name: string; logo: string | null }>(
				`SELECT tmdb_id, name, logo_path AS logo FROM streaming_service
				  WHERE tmdb_id IN (${ids.map(() => "?").join(",")}) LIMIT 10000`,
				ids,
			)
		: []
	return claimsByTitle(rows, services)
}

const snapshot = lastGood(readClaims, { maxAgeMs: MAX_AGE_MS, retryMs: RETRY_MS })
let refreshing = false

/** Loads the hints at server start and then every 10 minutes, in production for a process that serves pages. */
export function startStreamingHintsRefresh(): void {
	if (refreshing || process.env.NODE_ENV !== "production") return
	refreshing = true
	void snapshot.refreshIfDue()
	setInterval(() => void snapshot.refreshIfDue(), TICK_MS).unref()
}

/** The title's details with the hint that holds in the country its offers are for, if any. */
export function withStreamingHint<T extends MovieResult | ShowResult>(
	media: T,
	country: string,
	claims: HintClaims | null = snapshot.peek(),
	now = Date.now(),
): T {
	const found = claims?.get(titleKey(media.mediaType, media.details.tmdb_id))
	if (!found) return media
	const hint = streamingHint(
		found,
		{
			country,
			premiere:
				media.mediaType === "show" ? media.details.first_air_date : media.details.release_date,
			offers: media.streaming_availabilities,
		},
		now,
	)
	return hint ? { ...media, streaming_hint: hint } : media
}
