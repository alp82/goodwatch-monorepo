import { copyPresentationFields, overlayTitles } from "./media-overlay.server.ts"
import type { PresentedMedia } from "~/utils/media-presentation"
// What a title card shows, for one page of titles: display fields from Crate plus what is personal to the viewer
// (taste match and its reasons, the services that carry the title in the viewer's country, Seen, and Want to See).
//
// Display fields are read for at most MAX_KEYS titles in one Crate statement by primary key and cached per title in
// Redis for 6 hours, so a page usually needs no Crate read at all. Everything personal is computed in memory on every
// call and never cached. The rating badge is read from the title snapshot's ratings in memory as well, since it
// depends on the viewer's country; it is no display field and stays out of the cache.
// A bounded memory layer keeps display fields for 10 minutes to skip repeated Redis reads and JSON parsing.
//
// TITLE_CARDS_REDIS_URL points the cache at a single Redis (for development); without it, it uses the webapp's Redis
// cluster. Without a Redis connection, memory misses read Crate.
import Redis from "ioredis"
import { type RatingBadge, type ViewerLadder, ratingBadge } from "~/domain/age-content"
import type { StreamingHint } from "~/domain/streaming-hint"
import { servicesFor } from "~/server/availability-index.server"
import { streamingHintsFor } from "~/server/streaming-hints.server"
import { createDisplayMemory } from "~/server/title-display-memory.server"
import type { FingerprintKey, Taste } from "~/server/taste/index.server"
import { NO_RATING, getTitleSnapshot } from "~/server/title-snapshot/index.server"
import type { ViewerContext } from "~/server/viewer.server"
import type { MediaType } from "~/types/user-data"
import { query } from "~/utils/crate"
import { ignoredProviders } from "~/utils/streaming-links"
import { type TitleKey, parseTitleKey, titleKey } from "~/utils/title-key"

export const MAX_KEYS = 60
const REASONS = 2
const displayMemory = createDisplayMemory<TitleDisplay>()
const CACHE_TTL_SECONDS = 6 * 60 * 60
const SERVICE_NAMES_TTL_MS = 24 * 60 * 60 * 1000
// Bump when the cached fields change.
const cacheKey = (key: TitleKey) => `title-card:v1:${key}`

/** The fields a card displays, the same for everyone. */
export interface TitleDisplay extends PresentedMedia {
	key: TitleKey
	tmdb_id: number
	media_type: MediaType
	title: string
	poster_path: string | null
	backdrop_path: string | null
	release_year: number | null
	/** Minutes; for shows, the usual episode length. */
	runtime: number | null
	tagline: string | null
	goodwatch_overall_score_normalized_percent: number | null
	goodwatch_overall_score_voting_count: number | null
}

export interface CardService {
	id: number
	name: string
	logo_path: string
}

export interface TitleCard extends TitleDisplay {
	/** 50 to 99; null without a fingerprint for the title or without taste. */
	match: number | null
	/** The fingerprint attributes that most drive the match, strongest first; empty without a match. */
	reasons: FingerprintKey[]
	/** Subscription services that carry the title in the viewer's country, the viewer's own first; null while that
	 * country's availability is still loading. */
	services: CardService[] | null
	/** Where a new show streams before `services` has it (docs/streaming-hints.md). Only to be shown. */
	streaming_hint?: StreamingHint
	/** Scored or watched. */
	seen: boolean
	wantToSee: boolean
	notInterested: boolean
	/**
	 * The title's rating for the viewer while an age limit is on: the step of their country's ladder it falls under,
	 * or `~<age>` (estimated) for a title that goes by its ratings elsewhere. Null without an age limit, and for a
	 * title rated nowhere.
	 */
	rating: RatingBadge | null
}

/**
 * The cards for up to MAX_KEYS titles, in the order of `keys`. Titles that don't exist in the catalog are left out.
 * `ladder` is the viewer's ladder while an age limit is on (FilterResult.ladder): with it the cards carry their rating
 * badge.
 */
export async function getTitleCards(
	keys: TitleKey[],
	viewer: ViewerContext,
	taste: Taste,
	ladder: ViewerLadder | null = null,
): Promise<TitleCard[]> {
	if (keys.length > MAX_KEYS) throw new Error(`getTitleCards takes at most ${MAX_KEYS} titles`)
	const unique = [...new Set(keys)]
	const [displays, providers] = await Promise.all([readDisplays(unique), serviceNames()])
	const found = unique.filter((key) => displays.has(key))
	const matches = taste.match(found)
	const services = servicesFor(viewer.country, found)
	const hints = streamingHintsFor(viewer.country, found)
	const own = new Set(viewer.services)
	const badges = ladder ? ratingBadges(found, ladder) : null

	const cards = new Map<TitleKey, TitleCard>()
	found.forEach((key, i) => {
		const display = displays.get(key) as TitleDisplay
		const match = matches[i]
		cards.set(key, {
			...display,
			match,
			reasons: match === null ? [] : taste.reasons(key, REASONS),
			services: cardServices(services[i], own, providers),
			streaming_hint: hints.get(key),
			seen: viewer.seen.has(key),
			wantToSee: viewer.wishlist.has(key),
			notInterested: viewer.notInterested.has(key),
			rating: badges ? badges[i] : null,
		})
	})
	const ordered = keys.flatMap((key) => cards.get(key) ?? [])
	if (!viewer.language) return ordered
	return (await overlayTitles(ordered, viewer.language)).map((presented, index) =>
		copyPresentationFields(ordered[index], presented),
	)
}

/** Each title's rating badge on the viewer's ladder, from the title snapshot; null without a rating anywhere. */
function ratingBadges(keys: TitleKey[], ladder: ViewerLadder): (RatingBadge | null)[] {
	const snapshot = getTitleSnapshot()
	const ratings = snapshot?.columns.ratings
	if (!snapshot || !ratings) return keys.map(() => null)
	const ages = ladder.local ? ratings.agesOf(ladder.country) : null
	const known = (age: number) => (age === NO_RATING ? null : age)
	return keys.map((key) => {
		const row = snapshot.rowOf(key)
		if (row < 0) return null
		return ratingBadge(
			ladder.steps,
			ages ? known(ages[row]) : null,
			known(ratings.estimates[row]),
			parseTitleKey(key).mediaType === "show",
		)
	})
}

/**
 * The subscription services that carry each title in the country, with names and logos, the given services first;
 * null for every title while the country's availability loads. For surfaces that draw cards from their own display
 * fields (the Taste page).
 */
export async function getCardServices(
	country: string,
	keys: TitleKey[],
	own: readonly number[],
): Promise<(CardService[] | null)[]> {
	if (!keys.length) return []
	const providers = await serviceNames()
	const ownSet = new Set(own)
	return servicesFor(country, keys).map((ids) => cardServices(ids, ownSet, providers))
}

/** Names and logos of the given services, in their order; unknown ids and repeated names are left out. */
export async function getServiceList(ids: readonly number[]): Promise<CardService[]> {
	if (!ids.length) return []
	const providers = await serviceNames()
	const byName = new Map<string, CardService>()
	for (const id of ids) {
		const service = providers.get(id)
		if (service && !byName.has(service.name)) byName.set(service.name, service)
	}
	return [...byName.values()]
}

function cardServices(
	ids: number[] | null,
	own: ReadonlySet<number>,
	providers: ReadonlyMap<number, CardService>,
): CardService[] | null {
	if (!ids) return null
	return ids
		.flatMap((id) => providers.get(id) ?? [])
		.sort((a, b) => Number(own.has(b.id)) - Number(own.has(a.id)))
}

/**
 * Names and logos of some services, in the order given, one per name: for a surface that shows the viewer's own
 * services (the ids in ViewerContext.services include each brand's duplicates, such as "with ads" plans).
 */
export async function getServiceCards(ids: number[]): Promise<CardService[]> {
	const providers = await serviceNames()
	const seen = new Set<string>()
	return ids.flatMap((id) => {
		const service = providers.get(id)
		if (!service || seen.has(service.name)) return []
		seen.add(service.name)
		return [service]
	})
}

// Names and logos of the services, the same in every country: about a thousand rows, kept in memory for a day. A
// failed read keeps the previous names (or none) and retries on the next call.
let names: { byId: Map<number, CardService>; until: number } | null = null
let loadingNames: Promise<Map<number, CardService>> | null = null

async function serviceNames(): Promise<Map<number, CardService>> {
	if (names && names.until > Date.now()) return names.byId
	loadingNames ??= query<CardService>(
		`SELECT tmdb_id AS id, name, logo_path FROM streaming_service
		  WHERE tmdb_id NOT IN (${ignoredProviders.join(",")})`,
	)
		.then((rows) => {
			const byId = new Map(rows.map((row) => [row.id, row]))
			names = { byId, until: Date.now() + SERVICE_NAMES_TTL_MS }
			return byId
		})
		.catch((error) => {
			console.error("Title cards: no streaming service names", error)
			return names?.byId ?? new Map<number, CardService>()
		})
		.finally(() => {
			loadingNames = null
		})
	return loadingNames
}

// ---------------------------------------------------------------- display fields

/**
 * Display fields alone, for up to MAX_KEYS titles, from the same cache and Crate read as the cards: for callers that
 * need a picture or a name but nothing personal (Watch next's mood pictures). Titles Crate lacks are left out.
 */
export async function getDisplayFields(
	keys: TitleKey[],
	language?: string,
): Promise<Map<TitleKey, TitleDisplay>> {
	if (keys.length > MAX_KEYS) throw new Error(`getDisplayFields takes at most ${MAX_KEYS} titles`)
	const values = await readDisplays([...new Set(keys)])
	if (!language) return values
	const originals = [...values.values()]
	return new Map(
		(await overlayTitles(originals, language)).map((row, index) => [
			row.key,
			copyPresentationFields(originals[index], row),
		]),
	)
}

/** Names already in the card memory cache, including on page roles without a search index. */
export function cachedDisplayNames() {
	return displayMemory.values().map(({ key, title }) => ({ key, title }))
}

/** Cached canonical fields only: a cold title is omitted rather than queried from Crate. */
export async function getCachedDisplayFields(keys: TitleKey[]) {
	if (keys.length > MAX_KEYS)
		throw new Error(`getCachedDisplayFields takes at most ${MAX_KEYS} titles`)
	return readDisplays([...new Set(keys)], true)
}

async function readDisplays(
	keys: TitleKey[],
	cacheOnly = false,
): Promise<Map<TitleKey, TitleDisplay>> {
	const displays = new Map<TitleKey, TitleDisplay>()
	if (!keys.length) return displays
	const uncached = keys.filter((key) => {
		const display = displayMemory.get(key)
		if (!display) return true
		displays.set(key, display)
		return false
	})
	if (!uncached.length) return displays
	const redis = await cardsRedis()
	if (redis) {
		const cached = await Promise.all(
			uncached.map((key) => redis.get(cacheKey(key)).catch(() => null)),
		)
		cached.forEach((raw, i) => {
			if (raw) {
				const display = JSON.parse(raw) as TitleDisplay
				displays.set(uncached[i], display)
				displayMemory.set(uncached[i], display)
			}
		})
	}
	const missing = keys.filter((key) => !displays.has(key))
	if (cacheOnly || !missing.length) return displays

	const read = await readFromCrate(missing)
	for (const display of read) {
		displays.set(display.key, display)
		displayMemory.set(display.key, display)
	}
	if (redis)
		for (const display of read)
			redis
				.set(cacheKey(display.key), JSON.stringify(display), "EX", CACHE_TTL_SECONDS)
				.catch((error) => console.error("Title cards: cache write failed", error))
	return displays
}

type DisplayRow = Omit<TitleDisplay, "key">

async function readFromCrate(keys: TitleKey[]): Promise<TitleDisplay[]> {
	const movies: number[] = []
	const shows: number[] = []
	for (const key of keys) {
		const { mediaType, tmdbId } = parseTitleKey(key)
		;(mediaType === "movie" ? movies : shows).push(tmdbId)
	}
	// One statement by primary key. Crate arrays start at 1, so episode_runtime[1] is a show's first episode length.
	const rows = await query<DisplayRow>(
		`SELECT 'movie' AS media_type, tmdb_id, title, poster_path, backdrop_path, release_year, runtime, tagline,
		        goodwatch_overall_score_normalized_percent, goodwatch_overall_score_voting_count
		   FROM movie WHERE tmdb_id = ANY(?)
		 UNION ALL
		 SELECT 'show' AS media_type, tmdb_id, title, poster_path, backdrop_path, release_year,
		        episode_runtime[1] AS runtime, tagline,
		        goodwatch_overall_score_normalized_percent, goodwatch_overall_score_voting_count
		   FROM show WHERE tmdb_id = ANY(?)`,
		// node-crate sends arrays as JSON arrays; its parameter type only names scalars.
		[movies as never, shows as never],
	)
	return rows.map((row) => ({
		key: titleKey(row.media_type, row.tmdb_id),
		...row,
	}))
}

interface CardsRedis {
	get(key: string): Promise<string | null>
	set(key: string, value: string, expiry: "EX", seconds: number): Promise<unknown>
}

let singleRedis: Redis | undefined

async function cardsRedis(): Promise<CardsRedis | null> {
	const url = process.env.TITLE_CARDS_REDIS_URL
	if (url) {
		singleRedis ??= new Redis(url, { maxRetriesPerRequest: 1 })
		return singleRedis
	}
	const { getRedisCluster } = await import("~/utils/cache")
	return getRedisCluster()
}
