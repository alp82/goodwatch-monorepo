export { ratings } from "./score-reads.server.ts"
import { query } from "../../utils/crate"
import { tropeUrlOf, type Trope } from "../../domain/tropes/catalog.ts"
import { type WishlistArrival, safeTags } from "./addition-cards.ts"
import { TRAIL_TROPES } from "./trope-trail.ts"
import { tropeIntro } from "../../domain/tropes/intro.ts"
import {
	getCardServices,
	getServiceCards,
	MAX_KEYS,
	getDisplayFields,
	type TitleDisplay,
} from "../title-cards.server"
import { parseTitleKey, titleKey } from "../../utils/title-key.ts"
import type { GuestTitle } from "./cards.ts"
import { getMemberTitles } from "../new-on-services.server"
import { getStreamingProviders, slimStreamingProviders } from "../streaming-providers.server"
import { getAvailabilityEvidenceBatch } from "../availability.server"
import { AVAILABILITY_MAX_AGE_MS, evaluateAvailability } from "../../utils/availability-evidence.ts"
import type { Brand } from "../../domain/new-on-services"
import { availabilityLoaded, landingsOnServices } from "../availability-index.server"
import { MY_MOVIES_VISIT_KEY } from "../newly-available.server"
import { MY_SHOWS_VISIT_KEY } from "../new-episodes.server"
import { launchTime } from "../availability-first-seen.server"
import { providerFamily } from "../mcp/watch-links.ts"
import { liveArrivals, playable, wishlistLandings } from "./wishlist-arrivals.ts"

export async function tags(id: string) {
	const [kind, key] = id.split(":")
	const urls = TRAIL_TROPES.map((t) => tropeUrlOf(t.id))
	const rows = await query<{ url: string }>(
		"SELECT DISTINCT url FROM trope WHERE media_type=? AND media_tmdb_id=? AND url=ANY(?) LIMIT 100",
		[kind, Number(key), urls as never],
	)
	return safeTags(rows.map((r) => r.url))
}
const display = (d: TitleDisplay): GuestTitle => ({
	id: d.media_type + ":" + d.tmdb_id,
	name: d.title,
	year: d.release_year,
	runtime_minutes: d.runtime,
	poster_url: d.poster_path ? "https://image.tmdb.org/t/p/w342" + d.poster_path : null,
	backdrop_url: d.backdrop_path ? "https://image.tmdb.org/t/p/w780" + d.backdrop_path : null,
	goodwatch_score: d.goodwatch_overall_score_normalized_percent,
})
/** Only public catalog fields, in the order shown on the private page. */
export async function sharedTitles(ids: string[]) {
	const keys = ids.map((id) =>
		titleKey(id.startsWith("show:") ? "show" : "movie", Number(id.split(":")[1])),
	)
	const fields = await getDisplayFields(keys)
	return keys.flatMap((key) => {
		const d = fields.get(key)
		return d ? [display(d)] : []
	})
}

/** Subscription logos for Watch next. The public card always requests the whole country. */
export async function nextServices(
	ids: string[],
	country: string,
	services: number[],
): Promise<Map<string, NonNullable<GuestTitle["availability"]>>> {
	const own = new Set(services.flatMap(providerFamily))
	const lists = await getCardServices(
		country,
		ids.map((id) => titleKey("show", Number(id.split(":")[1]))),
		[...own],
	)
	return new Map(
		ids.flatMap((id, i) => {
			const list = lists[i]
			if (!list) return []
			const offers = list
				.filter((s) => !own.size || own.has(s.id))
				.map((s) => ({
					service_id: s.id,
					name: s.name,
					stream_link: "",
					offer_type: "flatrate",
				}))
			return [[id, { offers, state: offers.length ? "watchable" : "no_match" }] as const]
		}),
	)
}

/** Read only display fields and, for the trail, freshly verified labels. */
export async function detailSource(id: string, withTags: boolean): Promise<GuestTitle | undefined> {
	const [kind, number] = id.split(":")
	const key = titleKey(kind === "movie" ? "movie" : "show", Number(number))
	const [fields, labels] = await Promise.all([getDisplayFields([key]), withTags ? tags(id) : []])
	const source = fields.get(key)
	return source ? { ...display(source), tags: labels } : undefined
}

/**
 * The first paragraph of our own intro for each trope, as plain text. A paragraph holding a spoiler gives only the
 * sentences before it; a trope without our own intro is left out (the card falls back to its one-liner).
 */
export async function tropeIntros(ids: string[]): Promise<Map<string, string>> {
	const { ownTropeDescriptions } = await import("../browse/trope-descriptions.server")
	const own = await ownTropeDescriptions()
	const out = new Map<string, string>()
	for (const id of ids) {
		const raw = own.get(id)
		if (!raw) continue
		const intro = tropeIntro("", raw)
		const first = intro.marks?.prose[0]?.spoilers.length ? intro.opening : intro.prose[0]
		if (first) out.set(id, first)
	}
	return out
}

export async function examples(tag: Trope) {
	const rows = await Promise.all(
		(["movie", "show"] as const).map(async (kind) => {
			const ids = await query<{ media_tmdb_id: number }>(
				`SELECT media_tmdb_id FROM trope WHERE url=? AND media_type=? ORDER BY media_tmdb_id LIMIT 60`,
				[tropeUrlOf(tag.id), kind],
			)
			if (!ids.length) return []
			const safe = await query<{ tmdb_id: number }>(
				`SELECT tmdb_id FROM ${kind} WHERE adult=false AND tmdb_id=ANY(?) LIMIT 60`,
				[ids.map((r) => r.media_tmdb_id) as never],
			)
			return safe.map((r) => titleKey(kind, r.tmdb_id))
		}),
	)
	const titles = await getDisplayFields(rows.flat())
	return [...titles.values()]
		.map((d) => ({ ...display(d), tags: [tag] }))
		.sort((a, b) => (b.goodwatch_score ?? 0) - (a.goodwatch_score ?? 0) || a.id.localeCompare(b.id))
}

export async function providers(country: string) {
	return slimStreamingProviders(await getStreamingProviders({ country }), country).map((p) => p.id)
}
export async function newTitles(country: string, brand: Brand): Promise<GuestTitle[]> {
	const now = Date.now()
	// Same ranked family read as the website, with a bounded live recheck before offering any title.
	const titles = await getMemberTitles({ country, services: brand.ids, now })
	return liveArrivals(
		titles,
		3,
		MAX_KEYS,
		async (ranked) => {
			const evidence = await getAvailabilityEvidenceBatch(
				ranked.map((t) => ({ country, mediaType: t.media_type, tmdbId: t.tmdb_id })),
				{ throwOnError: true },
			)
			return ranked
				.filter(
					(t) =>
						evaluateAvailability(
							evidence.get(t.media_type + "-" + t.tmdb_id),
							{
								country,
								mediaType: t.media_type,
								tmdbId: t.tmdb_id,
								serviceIds: [...brand.ids],
							},
							now,
						).offers.length,
				)
				.map((t) => ({
					id: t.media_type + ":" + t.tmdb_id,
					name: t.title,
					year: t.release_year,
					runtime_minutes: t.runtime,
					goodwatch_score: t.score,
					poster_url: t.poster_path ? "https://image.tmdb.org/t/p/w342" + t.poster_path : null,
				}))
		},
		now,
	)
}

type LinkRow = {
	media_type: "movie" | "show"
	media_tmdb_id: number
	service_id: number
	offer_type: string
	stream_url: string | null
	appeared_on: number | null
}

export async function wishlist(
	user: string,
	country: string,
	services: number[],
	page = 0,
): Promise<WishlistArrival[]> {
	const now = Date.now()
	const [saved, watched] = await Promise.all([
		query<{ media_type: "movie" | "show"; tmdb_id: number; added: number }>(
			"SELECT media_type,tmdb_id,coalesce(created_at,updated_at) AS added FROM user_wishlist WHERE user_id=? ORDER BY added DESC LIMIT 10000",
			[user],
		),
		query<{ tmdb_id: number; state: string }>(
			"SELECT tmdb_id,state FROM user_watch_state WHERE user_id=? AND media_type='show' AND state IN ('watching','on_hold') LIMIT 10000",
			[user],
		),
	])
	if (!saved.length) return []
	if (!(await availabilityLoaded(country, 2500))) throw new Error("Availability unavailable")
	const wishes = new Map(saved.map((r) => [titleKey(r.media_type, r.tmdb_id), new Date(r.added)]))
	const states = Object.fromEntries(watched.map((r) => ["show-" + r.tmdb_id, r]))
	const landings = landingsOnServices(country, services, [...wishes.keys()], true)
	// Inbox includes older unseen news through day 14. These visits are read only.
	const visits = await query<{ key: string; value: string }>(
		"SELECT key,value FROM user_setting WHERE user_id=? AND key IN (?,?) LIMIT 2",
		[user, MY_MOVIES_VISIT_KEY, MY_SHOWS_VISIT_KEY],
	)
	const visited = (key: string) => {
		const at = Date.parse(visits.find((r) => r.key === key)?.value ?? "")
		return Number.isFinite(at) ? at : null
	}
	const candidates = wishlistLandings(wishes, states, landings, now, launchTime(), {
		movie: visited(MY_MOVIES_VISIT_KEY),
		show: visited(MY_SHOWS_VISIT_KEY),
	})
	// Include one extra verified arrival for Next.
	return liveArrivals(
		candidates,
		(page + 1) * 3 + 1,
		MAX_KEYS,
		async (recent) => {
			const scopes = recent.map((r) => ({ ...parseTitleKey(r.key), country }))
			const ids = [...new Set(recent.flatMap((r) => providerFamily(r.service)))]
			const [displays, evidence, providers, links] = await Promise.all([
				getDisplayFields(recent.map((r) => r.key)),
				getAvailabilityEvidenceBatch(scopes, { throwOnError: true }),
				getServiceCards(ids),
				Promise.all(
					(["movie", "show"] as const).map(async (kind) => {
						const keys = scopes.filter((s) => s.mediaType === kind).map((s) => s.tmdbId)
						if (!keys.length) return []
						return query<LinkRow>(
							`SELECT a.media_type,a.media_tmdb_id,a.streaming_service_id AS service_id,a.streaming_type AS offer_type,a.stream_url,h.appeared_on
 FROM streaming_availability a LEFT JOIN (SELECT media_type,media_tmdb_id,country_code,streaming_service_id,streaming_type,appeared_on
 FROM availability_history WHERE country_code=? AND media_type=? AND media_tmdb_id=ANY(?) AND streaming_service_id=ANY(?)
 AND dropped_on IS NULL AND appeared_precision='exact' AND appeared_source <> 'backfill') h
 ON h.media_type=a.media_type AND h.media_tmdb_id=a.media_tmdb_id AND h.country_code=a.country_code
 AND h.streaming_service_id=a.streaming_service_id AND h.streaming_type=a.streaming_type

 WHERE a.country_code=? AND a.media_type=? AND a.media_tmdb_id=ANY(?) AND a.streaming_service_id=ANY(?)
 AND a.streaming_type IN ('flatrate','free','ads') AND a.updated_at>? AND a.updated_at<=? LIMIT 5000`,
							[
								country,
								kind,
								keys as never,
								ids as never,
								country,
								kind,
								keys as never,
								ids as never,
								now - AVAILABILITY_MAX_AGE_MS,
								now,
							],
						)
					}),
				),
			])
			const rows = links.flat()
			return recent.flatMap((r): WishlistArrival[] => {
				const d = displays.get(r.key)
				if (!d) return []
				const scope = {
					country,
					mediaType: d.media_type,
					tmdbId: r.tmdbId,
					serviceIds: providerFamily(r.service),
				}
				const live = evaluateAvailability(evidence.get(d.media_type + "-" + r.tmdbId), scope, now)
				const offer = playable(
					r,
					rows.filter((o) => o.media_type === d.media_type && o.media_tmdb_id === r.tmdbId),
					live.offers,
				)
				if (!offer?.stream_url) return []
				const name =
					providers.find((p) => p.id === r.service)?.name ??
					providers.find((p) => p.id === offer.service_id)?.name
				if (!name) return []
				return [
					{
						...display(d),
						at: r.at,
						exact: Number(offer.appeared_on) === r.at,
						availability: {
							offers: [
								{
									service_id: offer.service_id,
									name,
									offer_type: offer.offer_type,
									stream_link: "",
									url: offer.stream_url,
								},
							],
						},
					},
				]
			})
		},
		now,
	)
}
