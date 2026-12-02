// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant l, "Roll, then tap three": the pure parts.
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkResponse, SparkTitle, SparksResponse } from "~/prototype/start/kit"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"
import { PHONE_THUMBNAIL_MEDIA, phonePosterSrcSet } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"

/** A poster's drawn width in the module's grid, per viewport: 3, 4, 5, 6 and 7 across (l.css `--l-cols`). */
export const GRID_SIZES: SizeRule[] = [
	["(min-width: 1280px)", "154px"],
	["(min-width: 1024px)", "14vw"],
	["(min-width: 768px)", "17vw"],
	["(min-width: 640px)", "21vw"],
	[null, "29vw"],
]
export const GRID_MAX = 200

/** The most posters two rows hold (seven across): what the server draws, and l.css hides what a narrower grid can't. */
export const SHORT_MAX = 14

/** Shown in full, the list loads by itself this far; then one button asks for more. */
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
// Tags: a spark's id is `<media>.<family>-<slug>...`, one token per tag, in the tags' order

export const tokensOf = (id: string): string[] => id.split(".").slice(1)

/** The id token of a spark's tag ("mood-cozy"), or null when the id and the tags don't line up. */
export function tokenOfPart(spark: Spark, part: SparkPart): string | null {
	const tokens = tokensOf(spark.id)
	if (tokens.length !== spark.parts.length) return null
	const at = spark.parts.findIndex((p) => p.kind === part.kind && p.key === part.key)
	return at < 0 ? null : tokens[at]
}

export type PoolEntry = { id: string; label: string }
/** Every spark of the pool by tag token. */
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

/** What a tag is, for the small label under it. */
export const KIND_NAME: Record<SparkPart["kind"], string> = {
	mood: "Mood",
	theme: "Theme",
	style: "Style",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "From",
}

/** The same for a group of choices: what the tag would become. */
export const KIND_GROUP: Record<SparkPart["kind"], string> = {
	mood: "Moods",
	theme: "Themes",
	style: "Styles",
	trope: "Tropes",
	genre: "Genres",
	era: "Eras",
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
// Reads (the kit's endpoints; every spark comes with two or three tags, a line and a hue)

export async function fetchSpark(id: string, signal?: AbortSignal): Promise<Spark | null> {
	const response = await fetch(`/prototype/start-spark?id=${encodeURIComponent(id)}&page=1&lines=1`, { signal })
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
		parts: "2-3",
	})
	const response = await fetch(`/prototype/start-sparks?${params}`, { signal })
	if (!response.ok) throw new Error(`sparks ${response.status}`)
	return ((await response.json()) as SparksResponse).sparks
}

export async function fetchPool(signal?: AbortSignal): Promise<PoolIndex> {
	const response = await fetch("/prototype/start-sparks?pool=1&parts=2-3", { signal })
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
	if (!params.get("variant")) params.set("variant", "l")
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}

// ---------------------------------------------------------------------------------------------------------
// The loved titles, kept for the browser session (the prototype's own key; never the guest's real progress)

const LOVED_KEY = "gw-proto-start-l-loved"

const isTitle = (value: unknown): value is SparkTitle => {
	const t = value as SparkTitle | null
	return (
		!!t &&
		(t.media_type === "movie" || t.media_type === "show") &&
		typeof t.tmdb_id === "number" &&
		typeof t.title === "string" &&
		typeof t.poster_path === "string" &&
		typeof t.href === "string"
	)
}

export function readLoved(): SparkTitle[] {
	try {
		const stored = JSON.parse(window.sessionStorage.getItem(LOVED_KEY) ?? "[]")
		return Array.isArray(stored) ? stored.filter(isTitle).slice(0, 3) : []
	} catch {
		return []
	}
}

export function writeLoved(loved: readonly SparkTitle[]): void {
	try {
		if (loved.length) window.sessionStorage.setItem(LOVED_KEY, JSON.stringify(loved))
		else window.sessionStorage.removeItem(LOVED_KEY)
	} catch {
		// A browser without session storage: the loved titles last until the page is left.
	}
}
