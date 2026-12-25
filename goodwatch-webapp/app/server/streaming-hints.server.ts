// The streaming hints that f/sync/streaming_hints stores (docs/streaming-hints.md), read as one small table: a few
// hundred titles at most. Like the title page's "What's new on" links, a request only reads the last hints this process
// loaded: it never waits for them, and a missing table or a failed read means no hints and nothing else.
import { familyOf } from "~/domain/new-on-services"
import { serviceSite } from "~/domain/service-sites"
import { type HintClaim, type HintType, streamingHint } from "~/domain/streaming-hint"
import type { MovieResult, ShowResult } from "~/server/types/details-types"
import { query } from "~/utils/crate"
import { lastGood } from "~/utils/last-good"
import { brandName, getShorterProviderLabel, ignoredProviders } from "~/utils/streaming-links"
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
	streaming_type: HintType
	country_codes: string[]
	premiered_at: number
}

export interface CatalogService {
	tmdb_id: number
	name: string
	logo: string | null
	order_by_country?: Record<string, number> | null
}

/** The first day a service had an offer to stream a title, in any country. */
export interface FirstOfferRow {
	media_type: "movie" | "show"
	media_tmdb_id: number
	streaming_service_id: number
	first_on: number
}

/** The ids the offers show first ("Netflix" before its tier with ads), then the one that serves the most countries. */
const mostUsedFirst = (a: CatalogService, b: CatalogService) =>
	Number(ignoredProviders.includes(a.tmdb_id)) - Number(ignoredProviders.includes(b.tmdb_id)) ||
	Object.keys(b.order_by_country ?? {}).length - Object.keys(a.order_by_country ?? {}).length ||
	a.tmdb_id - b.tmdb_id

/** The stored hints by title. A hint whose service our catalog doesn't name is left out. */
export function claimsByTitle(
	rows: readonly HintRow[],
	services: readonly CatalogService[],
	firstOffers: readonly FirstOfferRow[] = [],
): HintClaims {
	const offersByTitle = Map.groupBy(firstOffers, (offer) =>
		titleKey(offer.media_type, offer.media_tmdb_id),
	)
	const catalog = new Map(services.map((service) => [service.tmdb_id, service]))
	const claims = new Map<TitleKey, HintClaim[]>()
	for (const row of rows) {
		const [service] = row.streaming_service_ids
			.flatMap((id) => catalog.get(id) ?? [])
			.sort(mostUsedFirst)
		if (!service) continue
		const key = titleKey(row.media_type, row.media_tmdb_id)
		// The same service as the rule sees it: `familyOf`, so not its Amazon channel.
		const family = new Set(row.streaming_service_ids.map(familyOf))
		const days = (offersByTitle.get(key) ?? [])
			.filter((offer) => family.has(familyOf(offer.streaming_service_id)))
			.map((offer) => offer.first_on)
		claims.set(key, [
			...(claims.get(key) ?? []),
			{
				source: row.source,
				service: {
					id: service.tmdb_id,
					ids: row.streaming_service_ids,
					name: brandName(getShorterProviderLabel(service.name)),
					logo: service.logo ?? "",
					site: serviceSite(service.tmdb_id),
				},
				type: row.streaming_type,
				countries: row.country_codes,
				premiere: row.premiered_at,
				firstOffer: days.length ? Math.min(...days) : null,
			},
		])
	}
	return claims
}

async function readClaims(): Promise<HintClaims> {
	const rows = await query<HintRow>(
		`SELECT media_type, media_tmdb_id, source, streaming_service_ids, streaming_type, country_codes,
		        premiered_at
		   FROM streaming_hint ORDER BY media_type, media_tmdb_id, source LIMIT 10000`,
	)
	const ids = [...new Set(rows.flatMap((row) => row.streaming_service_ids))]
	const services = ids.length
		? await query<CatalogService>(
				`SELECT tmdb_id, name, logo_path AS logo, order_by_country FROM streaming_service
				  WHERE tmdb_id IN (${ids.map(() => "?").join(",")}) LIMIT 10000`,
				ids,
			)
		: []
	// Every stay counts, also one that has ended since. The history's days are UTC midnights.
	const titles = [...new Set(rows.map((row) => row.media_tmdb_id))]
	const firstOffers = titles.length
		? await query<FirstOfferRow>(
				`SELECT media_type, media_tmdb_id, streaming_service_id, min(appeared_on) AS first_on
				   FROM availability_history
				  WHERE media_tmdb_id = ANY(?) AND streaming_type IN ('flatrate', 'free', 'ads')
				  GROUP BY media_type, media_tmdb_id, streaming_service_id LIMIT 100000`,
				[titles],
			)
		: []
	return claimsByTitle(rows, services, firstOffers)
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
			offers: media.streaming_availabilities,
		},
		now,
	)
	return hint ? { ...media, streaming_hint: hint } : media
}
