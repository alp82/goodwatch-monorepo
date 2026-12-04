// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant i, "Tonight's pick": the pure parts.
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkResponse, SparkTitle, SparksResponse } from "~/prototype/start/kit"
import { titleId } from "~/prototype/start/kit"
import type { DoorTitle } from "~/ui/start/member/doors"
import { titlePath } from "~/utils/helpers"
import { phonePosterSrcSet, PHONE_THUMBNAIL_MEDIA } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"

/** A poster's drawn width in the results grid, per viewport: 3, 4, 5, 6 and 7 across. */
export const GRID_SIZES: SizeRule[] = [
	["(min-width: 1280px)", "172px"],
	["(min-width: 1024px)", "16vw"],
	["(min-width: 768px)", "19vw"],
	["(min-width: 640px)", "23vw"],
	[null, "30vw"],
]
export const GRID_MAX = 200

/** How many posters hand over with motion on a roll: the first rows, the ones on screen. */
export const ON_STAGE = 28

/** Results load by themselves this far; then one button asks for more, so the page under the list stays in reach. */
export const AUTO_TITLES = 108

// ---------------------------------------------------------------------------------------------------------
// The order of the rolls

/** A member's own sparks take turns with the deal's: theirs first, then one of the deal, then theirs again. */
export function rollOrder(sparks: readonly Spark[]): Spark[] {
	const own = sparks.filter((spark) => spark.personal)
	const rest = sparks.filter((spark) => !spark.personal)
	const out: Spark[] = []
	for (let i = 0; i < Math.max(own.length, rest.length); i++) {
		if (own[i]) out.push(own[i])
		if (rest[i]) out.push(rest[i])
	}
	return out
}

// ---------------------------------------------------------------------------------------------------------
// Ingredients: a spark's id is `<media>.<family>-<slug>...`, one token per part, in the parts' order

export const tokensOf = (id: string): string[] => id.split(".").slice(1)

/** The id token of a spark's part ("mood-cozy"), or null when the id and the parts don't line up. */
export function tokenOfPart(spark: Spark, part: SparkPart): string | null {
	const tokens = tokensOf(spark.id)
	if (tokens.length !== spark.parts.length) return null
	const at = spark.parts.findIndex((p) => p.kind === part.kind && p.key === part.key)
	return at < 0 ? null : tokens[at]
}

export type PoolEntry = { id: string; label: string }
/** Every spark of the pool by ingredient token. */
export type PoolIndex = Map<string, PoolEntry[]>

export function indexPool(sparks: readonly PoolEntry[]): PoolIndex {
	const index: PoolIndex = new Map()
	for (const spark of sparks)
		for (const token of tokensOf(spark.id)) {
			const list = index.get(token)
			if (list) list.push({ id: spark.id, label: spark.label })
			else index.set(token, [{ id: spark.id, label: spark.label }])
		}
	return index
}

/** What a part is called as a kind, for the small label over it. */
export const KIND_NAME: Record<SparkPart["kind"], string> = {
	mood: "Mood",
	theme: "Theme",
	style: "Style",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "From",
}

// ---------------------------------------------------------------------------------------------------------
// The room's light for a spark

const isGradeKey = (key: string): key is GradeKey => (GRADE_KEYS as readonly string[]).includes(key)

/** The room's grade for a spark: its first mood, theme or style lights it as on today's page; a trope by its color. */
export function gradeOf(spark: Spark | null): Grade {
	if (!spark) return null
	for (const part of spark.parts) {
		if (part.kind === "mood") {
			const mood = MOODS.find((m) => m.name === part.name)
			if (mood && isGradeKey(mood.key)) return mood.key
		}
		if (part.kind === "theme" || part.kind === "style") {
			const word = WORDS.find((w) => w.kind === part.kind && w.name === part.name)
			if (word) return gradeOfWord(word.id)
		}
	}
	return spark.hue ? `color:${spark.hue}` : null
}

// ---------------------------------------------------------------------------------------------------------
// The lead: the one title that stands in the room

/** What the spotlight card says beyond the poster and the score (routes/prototype.start-i-title.ts). */
export type LeadFacts = {
	/** Minutes, a film's length; null for a show. */
	runtime: number | null
	tagline: string | null
	genres: string[]
	/** The member's own services that carry it. */
	services: string[]
}

export type Lead = {
	/** The kit's `titleId`: "movie-280". */
	id: string
	media_type: "movie" | "show"
	tmdb_id: number
	title: string
	year: number | null
	poster_path: string | null
	/** GoodWatch score, whole points. */
	score: number | null
	href: string
	/** A member's own line for it: the next episode, or why it is talked about. */
	note: { text: string; rank?: number } | null
}

/** How many of a spark's (or a list's) first titles "Not this one" goes through before it starts over. */
export const LEADS = 6

export const leadOfSpark = (title: SparkTitle): Lead => ({
	id: titleId(title),
	media_type: title.media_type,
	tmdb_id: title.tmdb_id,
	title: title.title,
	year: title.release_year,
	poster_path: title.poster_path,
	score: title.score,
	href: title.href,
	note: null,
})

export const leadOfDoor = ({ card, line }: DoorTitle): Lead => ({
	id: titleId(card),
	media_type: card.media_type,
	tmdb_id: card.tmdb_id,
	title: card.title,
	year: card.release_year,
	poster_path: card.poster_path,
	score: card.goodwatch_overall_score_normalized_percent,
	href: titlePath(card.media_type, card.tmdb_id, card.title),
	note: line ?? null,
})

/**
 * The titles a spark's card goes through: its first ones, a member's unseen ones before any they have seen (when
 * all of the first dozen are seen, the first ones as they are).
 */
export function leadsOf(titles: readonly SparkTitle[], seen: (id: string) => boolean): Lead[] {
	const first = titles.slice(0, LEADS * 2)
	const fresh = first.filter((title) => !seen(titleId(title)))
	return (fresh.length ? fresh : first).slice(0, LEADS).map(leadOfSpark)
}

/** "2h 17m", "54 min". */
export function runtimeText(minutes: number): string {
	const h = Math.floor(minutes / 60)
	const m = minutes % 60
	return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m} min`
}

export async function fetchLeadFacts(ids: readonly string[], signal?: AbortSignal): Promise<Record<string, LeadFacts>> {
	const response = await fetch(`/prototype/start-i-title?ids=${ids.join(",")}`, { signal })
	if (!response.ok) throw new Error(`lead facts ${response.status}`)
	return ((await response.json()) as { titles: Record<string, LeadFacts> }).titles
}

// ---------------------------------------------------------------------------------------------------------
// The die

/** A face from 1 to 6 for a spark: the same spark always shows the same face (the server's HTML included). */
export function faceOf(id: string): number {
	let hash = 7
	for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
	return (hash % 6) + 1
}

/** The pips of a face on a 3 x 3 board (0 to 8, row by row). */
export const PIPS: Record<number, number[]> = {
	1: [4],
	2: [2, 6],
	3: [2, 4, 6],
	4: [0, 2, 6, 8],
	5: [0, 2, 4, 6, 8],
	6: [0, 2, 3, 5, 6, 8],
}

// ---------------------------------------------------------------------------------------------------------
// Reads (the kit's two endpoints)

export async function fetchSpark(id: string, signal?: AbortSignal): Promise<Spark | null> {
	const response = await fetch(`/prototype/start-spark?id=${encodeURIComponent(id)}&page=1`, { signal })
	if (response.status === 404) return null
	if (!response.ok) throw new Error(`spark ${response.status}`)
	return ((await response.json()) as SparkResponse).spark
}

export async function fetchDeal(
	options: { seed: string; count: number; exclude: readonly string[] },
	signal?: AbortSignal,
): Promise<Spark[]> {
	const params = new URLSearchParams({
		seed: options.seed,
		count: String(options.count),
		exclude: options.exclude.slice(-190).join(","),
	})
	const response = await fetch(`/prototype/start-sparks?${params}`, { signal })
	if (!response.ok) throw new Error(`sparks ${response.status}`)
	return ((await response.json()) as SparksResponse).sparks
}

export async function fetchPool(signal?: AbortSignal): Promise<PoolIndex> {
	const response = await fetch("/prototype/start-sparks?pool=1", { signal })
	if (!response.ok) throw new Error(`pool ${response.status}`)
	const data = (await response.json()) as { sparks: PoolEntry[] }
	return indexPool(data.sparks)
}

// ---------------------------------------------------------------------------------------------------------
// Small browser helpers

/** Fetches a spark's first posters ahead of the roll that shows them, as the grid's cards will ask for them. */
export function warmPosters(spark: Spark, count: number): void {
	if (typeof window === "undefined") return
	const phone = window.matchMedia(PHONE_THUMBNAIL_MEDIA).matches
	for (const title of spark.titles.slice(0, count)) {
		if (!title.poster_path) continue
		const source = tmdbFluidImage("poster", title.poster_path, GRID_SIZES, {
			fallbackWidth: GRID_MAX,
			minWidth: 100,
			maxWidth: GRID_MAX,
		})
		const image = new Image()
		image.decoding = "async"
		if (source.sizes) image.sizes = source.sizes
		const srcset = phone ? phonePosterSrcSet(title.poster_path) : source.srcSet
		if (srcset) image.srcset = srcset
		image.src = source.src
	}
}

export const reducedMotion = () =>
	typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

export function shuffled<T>(items: readonly T[]): T[] {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

/** The address of the page with this spark on show (the deal's seed with it, so a reload deals the same sparks). */
export function addressOf(search: string, state: { seed: string; spark: string; door: string | null }): string {
	const params = new URLSearchParams(search)
	if (!params.get("variant")) params.set("variant", "i")
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}
