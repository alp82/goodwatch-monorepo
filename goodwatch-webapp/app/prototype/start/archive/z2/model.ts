// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z2, "Side by side" (from y1): the pure parts
// (variant k's, by way of variant y).
import { useEffect, useLayoutEffect } from "react"
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkPartKind, SparkResponse, SparksResponse } from "~/prototype/start/kit"
import { phonePosterSrcSet, PHONE_THUMBNAIL_MEDIA } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"

/** A grid's shape: its columns per width (z2.css `--z2-n`), and the posters' drawn widths for the image file choice. */
export type Layout = {
	/** Widest first; `phone` below the last. */
	columns: [query: string, columns: number][]
	phone: number
	/** The most a row holds: the server draws two rows of these, and z2.css leaves out what a narrower screen can't hold. */
	max: number
	/** Below the grid's widths the list is one rail of this many cards (`phone: 0`). */
	rail?: number
	sizes: SizeRule[]
}

/** A member's grid, as in variant k: 3, 4, 5, 7 and 8 across. */
export const MEMBER_LAYOUT: Layout = {
	columns: [
		["(min-width: 1280px)", 8],
		["(min-width: 1024px)", 7],
		["(min-width: 768px)", 5],
		["(min-width: 640px)", 4],
	],
	phone: 3,
	max: 8,
	sizes: [
		["(min-width: 1280px)", "142px"],
		["(min-width: 1024px)", "13vw"],
		["(min-width: 768px)", "18vw"],
		["(min-width: 640px)", "22vw"],
		[null, "30vw"],
	],
}

/**
 * A guest's results (round 7, variant z2). Beside the taste column they stand in two rows of smaller posters, 4 or 5
 * across; below 1100 px, where the columns can't sit side by side, they are one rail (`rail` cards, scrolled sideways).
 */
export const GUEST_LAYOUT: Layout = {
	columns: [
		["(min-width: 1200px)", 5],
		["(min-width: 1100px)", 4],
	],
	phone: 0,
	max: 5,
	rail: 12,
	sizes: [
		["(min-width: 1200px)", "136px"],
		["(min-width: 1100px)", "158px"],
		["(min-width: 640px)", "150px"],
		[null, "34vw"],
	],
}

/** The recommendations' cards: three in the column, a row of four to six when stacked, a rail on a phone. */
export const REC_SIZES: SizeRule[] = [
	["(min-width: 1100px)", "134px"],
	["(min-width: 640px)", "150px"],
	[null, "34vw"],
]

export const GRID_SIZES: SizeRule[] = MEMBER_LAYOUT.sizes
export const GRID_MAX = 200

/** The short list: this many rows of a grid (or the rail's cards), then "Show all" leads to the spark's page. */
export const SHORT_ROWS = 2
export const shortOf = (layout: Layout, columns: number | null) =>
	columns === null ? (layout.rail ?? layout.max * SHORT_ROWS) : columns === 0 ? (layout.rail ?? 12) : columns * SHORT_ROWS

/**
 * How many recommendations stand in a guest's panel, by the screen's width (z2.css `--z2-pn` has the same numbers):
 * three in the sticky column beside the results (from 1100 px), a row of six, five or four when the panel stands
 * under the results, and on a phone a rail of six.
 */
export const REC_PLACES: [query: string, places: number][] = [
	["(min-width: 1100px)", 3],
	["(min-width: 1024px)", 6],
	["(min-width: 768px)", 5],
	["(min-width: 640px)", 4],
]
export const REC_RAIL = 6
/** The most places any width has: what the server draws. */
export const RECS_MOST = 6
/** From here the recommendations are a row (every one in sight), and the threads reach each card. */
export const ROW_MEDIA = "(min-width: 640px)"
/** From here the results and the taste stand side by side. */
export const SIDE_MEDIA = "(min-width: 1100px)"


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
export function tokenOfPart(spark: Spark, part: Pick<SparkPart, "kind" | "key">): string | null {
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

/** What a tag is called as a kind, for the small label under it. */
export const KIND_NAME: Record<SparkPartKind, string> = {
	mood: "Mood",
	theme: "Theme",
	style: "Style",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "From",
}

/** What a group of choices is called in a tag's menu. */
export const KIND_GROUP: Record<SparkPartKind, string> = {
	mood: "Moods",
	trope: "Tropes",
	genre: "Genres",
	theme: "Themes",
	style: "Styles",
	era: "Decades",
	place: "Countries",
}

/**
 * How large the tags stand on a phone, 0 (full size) to 3, so that they never take more than two lines: the widest
 * size at which the names (and the ghost tag, for a spark of two) fit two lines of a small phone. z2.css
 * `.z2-tag-row[data-size]` has the same sizes. Most sparks get 0.
 */
export function tagsSize(names: readonly string[], ghost: boolean): number {
	const line = 336
	const sizes = [
		{ font: 23, pad: 24 },
		{ font: 20, pad: 24 },
		{ font: 17, pad: 18 },
		{ font: 15, pad: 14 },
	]
	for (let size = 0; size < sizes.length; size++) {
		const { font, pad } = sizes[size]
		const widths = [...names.map((name) => name.length * font * 0.47 + pad), ...(ghost ? [46] : [])]
		let lines = 1
		let used = 0
		for (const width of widths) {
			if (used > 0 && used + 6 + width > line) {
				lines++
				used = width
			} else used += (used ? 6 : 0) + width
		}
		if (lines <= 2) return size
	}
	return sizes.length - 1
}

/**
 * How much room the tags ask for on the title card, where they share one row with the dice: 0 (their full size) to
 * 2, by the letters they hold. z2.css `.z2-tag-row[data-wide]` sets them a size or two down, so long tropes
 * ("Well-Intentioned Extremist" beside "Science Fiction") stand whole instead of being cut.
 */
export function tagsWide(names: readonly string[], ghost: boolean): number {
	const letters = names.reduce((sum, name) => sum + name.length, 0) + (names.length - 1) * 3 + (ghost ? 4 : 0)
	return letters > 44 ? 2 : letters > 33 ? 1 : 0
}

// ---------------------------------------------------------------------------------------------------------
// The room's light for a spark

const isGradeKey = (key: string): key is GradeKey => (GRADE_KEYS as readonly string[]).includes(key)

/**
 * The room's grade for a spark: its first mood, theme or style lights it as on today's page; a trope by its color
 * (softly: Light.tsx). A spark of plain tags only (a genre from a decade) leaves the room as it is.
 */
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
	const hue = spark.parts.find((part) => part.hue)?.hue
	return hue ? `color:${hue}` : null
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
// Reads (the kit's endpoints, always the two-or-three-tag deal, every spark with its line)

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
		parts: "2-3",
		seed: options.seed,
		count: String(options.count),
		exclude: options.exclude.slice(-190).join(","),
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

/**
 * Loads the posters of titles as a guest's recommendations will ask for them; done when they are there, or after `wait` ms at
 * the latest. So recommendations arrive as pictures, not as frames that fill in.
 */
export function loadPosters(titles: readonly { poster_path: string | null }[], wait: number): Promise<void> {
	if (typeof window === "undefined") return Promise.resolve()
	const phone = window.matchMedia(PHONE_THUMBNAIL_MEDIA).matches
	const loads = titles.flatMap((title) => {
		const path = title.poster_path
		if (!path) return []
		const source = tmdbFluidImage("poster", path, REC_SIZES, {
			fallbackWidth: GRID_MAX,
			minWidth: 100,
			maxWidth: GRID_MAX,
		})
		return [
			new Promise<void>((resolve) => {
				const image = new Image()
				image.onload = () => resolve()
				image.onerror = () => resolve()
				image.decoding = "async"
				if (source.sizes) image.sizes = source.sizes
				const srcset = phone ? phonePosterSrcSet(path) : source.srcSet
				if (srcset) image.srcset = srcset
				image.src = source.src
			}),
		]
	})
	return Promise.race([
		Promise.all(loads).then(() => {}),
		new Promise<void>((resolve) => window.setTimeout(resolve, wait)),
	])
}

/** A layout effect in the browser; on the server, where there is no layout, a plain effect (which never runs). */
export const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

export const reducedMotion = () =>
	typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

/** A phone's width: a tag's choices open as a sheet from the bottom there (z2.css stacks the title card below it). */
export const PHONE_MEDIA = "(max-width: 767.98px)"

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
	if (!params.get("variant")) params.set("variant", "z2")
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}
