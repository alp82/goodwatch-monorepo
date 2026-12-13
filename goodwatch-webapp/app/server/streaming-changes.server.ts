// Streaming changes (/streaming-changes): the page's data, from availability_history (domain/streaming-changes.ts has
// the rules).
//
// - Two reads, like "New on your services" (new-on-services-read.server.ts): the titles that arrived on or left a
//   brand in the US since the first day of last month, then every stay of those titles on the brands, backfilled
//   ones included, so the rules can tell an arrival from an offer that was there before. About 10,000 rows.
// - The titles a page names (each service's best-known arrivals and departures, the moves' examples) are ranked by
//   how many ratings they have, from one read of the catalog's vote counts; adult titles and titles the catalog lacks
//   are not named, though they are counted. Display fields are read for the named titles only.
// - Cached in Valkey for an hour and served stale for a day while a request refreshes it in the background, so a
//   page waits for Crate only when no copy exists. The daily service lists record a day's changes in the afternoon
//   (UTC), so the page shows them within about an hour.
import { BRANDS, type Brand } from "~/domain/new-on-services"
import {
	CHANGES_COUNTRY,
	type ChangeStay,
	type ChangesCopy,
	type DayChanges,
	type Periods,
	type Tally,
	changesCopy,
	changesOf,
	periodsOf,
	readSince,
	runsOf,
	throughOf,
} from "~/domain/streaming-changes"
import { LANDED_DAY } from "~/server/availability-first-seen.server"
import { MAX_KEYS, getDisplayFields, getServiceCards } from "~/server/title-cards.server"
import { cached } from "~/utils/cache"
import { execute, query } from "~/utils/crate"
import { titlePath } from "~/utils/helpers"
import { type TitleKey, parseTitleKey, titleKey } from "~/utils/title-key"

const DAY_MS = 86_400_000
const SUBSCRIPTION_TYPES = ["flatrate", "free", "ads"] as const
const BATCH = 1_000
/** Titles named per service and direction, and per move. */
const NAMED = 8
const MOVE_NAMED = 4
const MOVES_SHOWN = 4
const BRAND_IDS = BRANDS.flatMap((brand) => brand.ids)

const marks = (count: number) => Array.from({ length: count }, () => "?").join(", ")

// ---------------------------------------------------------------------------------------------------------
// The stays

async function readStays(since: number): Promise<ChangeStay[]> {
	const where = `country_code = ? AND streaming_type IN (${marks(SUBSCRIPTION_TYPES.length)}) AND streaming_service_id IN (${marks(BRAND_IDS.length)})`
	const scope = [CHANGES_COUNTRY, ...SUBSCRIPTION_TYPES, ...BRAND_IDS]
	const candidates = ((
		await execute(
			`SELECT DISTINCT media_type, media_tmdb_id
			 FROM availability_history
			 WHERE ${where} AND ((appeared_source <> 'backfill' AND (${LANDED_DAY}) >= ?) OR dropped_on >= ?)
			 LIMIT 1000000`,
			[...scope, since, since],
		)
	).rows ?? []) as unknown as [string, number][]

	const reads: Promise<ChangeStay[]>[] = []
	for (const type of ["movie", "show"] as const) {
		const ids = candidates.filter(([mediaType]) => mediaType === type).map(([, id]) => id)
		for (let i = 0; i < ids.length; i += BATCH) {
			const batch = ids.slice(i, i + BATCH)
			reads.push(
				execute(
					`SELECT media_tmdb_id, streaming_service_id, appeared_source, (${LANDED_DAY}), dropped_on
					 FROM availability_history
					 WHERE ${where} AND (dropped_on IS NULL OR dropped_on >= ?) AND media_type = ? AND media_tmdb_id IN (${marks(batch.length)})
					 LIMIT 1000000`,
					// A stay that ended the day before `since` can still join a run that starts on it.
					[...scope, since - DAY_MS, type, ...batch],
				).then(({ rows }) =>
					((rows ?? []) as unknown as [number, number, string, number, number | null][]).map(
						([id, service, source, landedOn, droppedOn]) => ({
							key: titleKey(type, id),
							service,
							landedOn: Number(landedOn),
							backfill: source === "backfill",
							droppedOn: droppedOn === null ? null : Number(droppedOn),
						}),
					),
				),
			)
		}
	}
	return (await Promise.all(reads)).flat()
}

// ---------------------------------------------------------------------------------------------------------
// The titles a page names

export interface ChangeTitle {
	key: TitleKey
	title: string
	path: string
	poster_path: string | null
	release_year: number | null
	score: number | null
}

/** Each title's number of ratings; adult titles and titles the catalog lacks are left out. */
async function votesOf(keys: readonly TitleKey[]): Promise<Map<TitleKey, number>> {
	const movies: number[] = []
	const shows: number[] = []
	for (const key of keys) {
		const { mediaType, tmdbId } = parseTitleKey(key)
		;(mediaType === "movie" ? movies : shows).push(tmdbId)
	}
	const rows = await query<{ media_type: "movie" | "show"; tmdb_id: number; votes: number | null }>(
		`SELECT 'movie' AS media_type, tmdb_id, goodwatch_overall_score_voting_count AS votes FROM movie
		  WHERE tmdb_id = ANY(?) AND (adult IS NULL OR adult = false)
		 UNION ALL
		 SELECT 'show' AS media_type, tmdb_id, goodwatch_overall_score_voting_count AS votes FROM show
		  WHERE tmdb_id = ANY(?) AND (adult IS NULL OR adult = false)`,
		// node-crate sends arrays as JSON arrays; its parameter type only names scalars.
		[movies as never, shows as never],
		{ timeoutMs: 10_000 },
	)
	return new Map(rows.map((row) => [titleKey(row.media_type, row.tmdb_id), Number(row.votes ?? 0)]))
}

const bestKnown = (
	keys: readonly TitleKey[],
	votes: ReadonlyMap<TitleKey, number>,
	count: number,
) =>
	[...new Set(keys)]
		.filter((key) => votes.has(key))
		.sort((a, b) => (votes.get(b) ?? 0) - (votes.get(a) ?? 0) || a - b)
		.slice(0, count)

async function titlesOf(keys: readonly TitleKey[]): Promise<Map<TitleKey, ChangeTitle>> {
	const unique = [...new Set(keys)]
	const chunks: TitleKey[][] = []
	for (let i = 0; i < unique.length; i += MAX_KEYS) chunks.push(unique.slice(i, i + MAX_KEYS))
	const displays = await Promise.all(chunks.map((chunk) => getDisplayFields(chunk)))
	const titles = new Map<TitleKey, ChangeTitle>()
	for (const map of displays)
		for (const [key, display] of map)
			if (display.title)
				titles.set(key, {
					key,
					title: display.title,
					path: titlePath(display.media_type, display.tmdb_id, display.title),
					poster_path: display.poster_path,
					release_year: display.release_year,
					score:
						display.goodwatch_overall_score_normalized_percent === null
							? null
							: Math.floor(display.goodwatch_overall_score_normalized_percent),
				})
	return titles
}

// ---------------------------------------------------------------------------------------------------------
// The page's data

export interface ChangeService {
	slug: string
	name: string
	logo_path: string | null
	/** Its page under /new: what arrived in the last 14 days. */
	path: string
}

export interface ServiceChanges extends ChangeService {
	month: Tally
	earlier: Tally | null
	lastMonth: Tally | null
	arrived: ChangeTitle[]
	left: ChangeTitle[]
}

export interface MoveChanges {
	from: ChangeService
	to: ChangeService
	count: number
	titles: ChangeTitle[]
}

export interface StreamingChangesData {
	/** The last day the counts cover (UTC). */
	through: number
	/** When the counts were read. */
	readAt: number
	periods: Periods
	total: { month: Tally; earlier: Tally | null; lastMonth: Tally | null }
	days: DayChanges[]
	services: ServiceChanges[]
	moves: MoveChanges[]
	/** Titles that moved this month, over every pair of services. */
	moved: number
	copy: ChangesCopy
}

async function readChanges(): Promise<{ data: StreamingChangesData | null }> {
	const now = Date.now()
	const runs = runsOf(await readStays(readSince(now)))
	const through = throughOf(runs, now)
	if (through === null) return { data: null }
	const changes = changesOf(runs, periodsOf(through))

	const changed = [
		...changes.brands.flatMap((brand) => [...brand.arrivedKeys, ...brand.leftKeys]),
		...changes.moves.slice(0, MOVES_SHOWN).flatMap((move) => move.keys),
	]
	const votes = await votesOf([...new Set(changed)])
	const named = changes.brands.map((brand) => ({
		arrived: bestKnown(brand.arrivedKeys, votes, NAMED),
		left: bestKnown(brand.leftKeys, votes, NAMED),
	}))
	const moves = changes.moves.slice(0, MOVES_SHOWN)
	const moveNamed = moves.map((move) => bestKnown(move.keys, votes, MOVE_NAMED))
	const brands = BRANDS.filter((brand) =>
		changes.brands.some((changed) => changed.slug === brand.slug),
	)
	const [titles, cards] = await Promise.all([
		titlesOf([...named.flatMap((n) => [...n.arrived, ...n.left]), ...moveNamed.flat()]),
		// A brand's logo id first, then its other ids: the catalog lists some ids only under the service they duplicate.
		getServiceCards(brands.flatMap((brand) => [brand.logo, ...brand.ids])).catch(() => []),
	])
	const logo = new Map(cards.map((card) => [card.id, card.logo_path]))
	const serviceOf = (brand: Brand): ChangeService => ({
		slug: brand.slug,
		name: brand.name,
		logo_path: [brand.logo, ...brand.ids].map((id) => logo.get(id)).find(Boolean) ?? null,
		path: `/new/${CHANGES_COUNTRY.toLowerCase()}/${brand.slug}`,
	})
	const pick = (keys: readonly TitleKey[]) => keys.flatMap((key) => titles.get(key) ?? [])
	const bySlug = new Map(BRANDS.map((brand) => [brand.slug, brand]))
	return {
		data: {
			through,
			readAt: now,
			periods: changes.periods,
			total: changes.total,
			days: changes.days,
			services: changes.brands.map((brand, i) => ({
				...serviceOf(bySlug.get(brand.slug) as Brand),
				month: brand.month,
				earlier: brand.earlier,
				lastMonth: brand.lastMonth,
				arrived: pick(named[i].arrived),
				left: pick(named[i].left),
			})),
			moves: moves.map((move, i) => ({
				from: serviceOf(bySlug.get(move.from) as Brand),
				to: serviceOf(bySlug.get(move.to) as Brand),
				count: move.keys.length,
				titles: pick(moveNamed[i]),
			})),
			moved: changes.moves.reduce((n, move) => n + move.keys.length, 0),
			copy: changesCopy(changes),
		},
	}
}

/** The page's data, or null when nothing changed since the counts start. */
export async function streamingChanges(): Promise<StreamingChangesData | null> {
	const { data } = await cached({
		name: "streaming-changes-v1",
		params: { country: CHANGES_COUNTRY },
		ttlMinutes: 60,
		staleMinutes: 24 * 60,
		target: readChanges,
	})
	return data
}
