// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2, "Three columns": the pure parts
// (variant k's, by way of variants y, y1 and z4).
import { useEffect, useLayoutEffect } from "react"
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkPartKind, SparkResponse, SparksResponse } from "~/prototype/start/kit"
import { phonePosterSrcSet, PHONE_THUMBNAIL_MEDIA } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"

/** A grid's shape: its columns per width (r2.css `--r2-n`), and the posters' drawn widths for the image file choice. */
export type Layout = {
	/** Widest first; `phone` below the last. */
	columns: [query: string, columns: number][]
	phone: number
	/** The most a row holds: the server draws two rows of these, and r2.css leaves out what a narrower screen can't hold. */
	max: number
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
 * A guest's rail (round 8): 3, 4, 5, 7 and 8 posters in sight. One more across than z4 had on a wide screen, so the
 * row is 32 px lower: that is the air between the dice, the prompt and the posters the owner asked for, with the
 * dock's tray still rising clear of the row at 1440 x 900.
 */
export const GUEST_LAYOUT: Layout = {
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

export const GRID_SIZES: SizeRule[] = MEMBER_LAYOUT.sizes
export const GRID_MAX = 200

/**
 * The taste section's recommendations (variant r2): every trait of the read is a column, and each column holds this
 * many cards (r2.css lays them three or two across, or two down on a phone). `null` until the browser says.
 */
export const PER_COLUMN: [query: string, cards: number][] = [
	["(min-width: 1200px)", 3],
	["(min-width: 1024px)", 2],
]
export const PER_COLUMN_NARROW = 2
/** The most a column holds at any width: what the server draws as places. */
export const PER_COLUMN_MOST = 3
/** A recommendation's card in a column: a step smaller than a result's poster. */
export const REC_SIZES: SizeRule[] = [
	["(min-width: 1024px)", "120px"],
	["(min-width: 640px)", "132px"],
	[null, "30vw"],
]
/** How many recommendations are ranked for the columns to choose from (the dock's tray shows the first four). */
export const RECS_POOL = 30
/** The recommendations the dock's risen tray shows at most (Dock.tsx). */
export const RECS_DOCK = 4
/** A guest's results are a rail: its first titles are never a recommendation (later ones may be, far out of sight). */
export const RAIL_HELD = 36

/** A member's list: this many rows, then "Show all" (the way to its page). */
export const SHORT_ROWS = 2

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
 * How the tags stand on a phone: their size, 0 (full) to 3, and how many lines they take. One line wherever a size
 * down to 2 fits it (so the dice follows right under the tags); else two lines at the largest size that holds them.
 * r2.css `.r2-tag-row[data-size]` has the same sizes. A tag is as wide as its name or the small label under it,
 * whichever is wider. Measured against a 360 px phone.
 */
export function tagsFit(
	tags: readonly { name: string; foot: string; kept?: boolean }[],
	ghost: boolean,
): { size: number; rows: 1 | 2 } {
	const line = 334
	const sizes = [
		{ font: 23, pad: 24 },
		{ font: 20, pad: 24 },
		{ font: 17, pad: 18 },
		{ font: 15, pad: 14 },
	]
	const rowsAt = (size: number) => {
		const { font, pad } = sizes[size]
		const widths = [
			...tags.map((tag) => Math.max(tag.name.length * font * 0.5, tag.foot.length * 9.2 + 15 + (tag.kept ? 14 : 0)) + pad),
			...(ghost ? [46] : []),
		]
		let rows = 1
		let used = 0
		for (const width of widths) {
			if (used > 0 && used + 6 + width > line) {
				rows++
				used = width
			} else used += (used ? 6 : 0) + width
		}
		return rows
	}
	for (let size = 0; size <= 2; size++) if (rowsAt(size) === 1) return { size, rows: 1 }
	for (let size = 0; size < sizes.length; size++) if (rowsAt(size) <= 2) return { size, rows: 2 }
	return { size: sizes.length - 1, rows: 2 }
}

/**
 * A phone's title card (round 8): the name, its line, the tags and the dice stand as one block, each right under the
 * other, whatever their lengths. The card has one height for every roll whose tags fit a line, so the dice stays
 * where it is: the words stand at the card's foot, right over the tags (r2.css `.r2-words`), and what the card has
 * left is over the name. Only two lines of tags (about one roll in ten) make the card taller, by what the words
 * then need.
 */
export function cardRows(words: { name: string }, tagRows: 1 | 2): { tags: 1 | 2; height: number } {
	if (tagRows === 1) return { tags: 1, height: CARD_HEIGHT }
	// Two lines of tags: room for the line's two lines whatever it says, and for the name's lines by its length.
	const nameLines = words.name.length <= 18 ? 1 : 2
	return { tags: tagRows, height: CARD_KICKER + nameLines * CARD_NAME_LINE + 2 + 2 * CARD_LINE + tagRows * CARD_TAGS }
}
/** r2.css: the kicker with the name's foot, a line of the name, a line of the roll's line, a row of tags; the card. */
const CARD_KICKER = 27
const CARD_NAME_LINE = 31
const CARD_LINE = 22
const CARD_TAGS = 58
/** The card with one row of tags: the name's box (88 px: the kicker and two lines), two lines of the line, the tags. */
const CARD_HEIGHT = 192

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
		const source = tmdbFluidImage("poster", path, GUEST_LAYOUT.sizes, {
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

/** A phone's width: a tag's choices open as a sheet from the bottom there (r2.css stacks the title card below it). */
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
	if (!params.get("variant")) params.set("variant", "r2")
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}
