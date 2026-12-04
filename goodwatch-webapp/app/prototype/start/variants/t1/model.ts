// PROTOTYPE (start page, round 10) - throwaway, never merge. Variants t1 to t5 (s2 optimized): the pure parts
// (variant k's, by way of variants y and y1).
import { useEffect, useLayoutEffect } from "react"
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkPartKind, SparkResponse, SparksResponse } from "~/prototype/start/kit"
import { phonePosterSrcSet, PHONE_THUMBNAIL_MEDIA } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"

/** A grid's shape: its columns per width (t.css `--t-n`), and the posters' drawn widths for the image file choice. */
export type Layout = {
	/** Widest first; `phone` below the last. */
	columns: [query: string, columns: number][]
	phone: number
	/** The most a row holds: the server draws two rows of these, and t.css leaves out what a narrower screen can't hold. */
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

/** A guest's rail, a bit bigger than a member's grid: 3, 4, 5, 6 and 7 posters in sight. */
export const GUEST_LAYOUT: Layout = {
	columns: [
		["(min-width: 1280px)", 7],
		["(min-width: 1024px)", 6],
		["(min-width: 768px)", 5],
		["(min-width: 640px)", 4],
	],
	phone: 3,
	max: 7,
	sizes: [
		["(min-width: 1280px)", "162px"],
		["(min-width: 1024px)", "15vw"],
		["(min-width: 768px)", "18vw"],
		["(min-width: 640px)", "22vw"],
		[null, "30vw"],
	],
}

export const GRID_SIZES: SizeRule[] = MEMBER_LAYOUT.sizes
export const GRID_MAX = 200

/** The recommendations the dock's risen tray holds on a wide screen: four in its row (three from 1024 px). */
export const RECS_ROW = 4
/** Round 10: the recommendations that are read. A wide screen's row shows seven (six from 1024 px) and pages through
    them; a phone's grid shows eight and pages to the next eight; its rail and its marquee hold them all. */
export const RECS_MOST = 16
/** A phone's grid of recommendations: four across, two rows. */
export const RECS_PAGE = 8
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
 * How large the tags stand, 0 (full size) and up. Round 9: the tags are the roll's headline, so they start at headline
 * size and step down until the names (and the ghost tag, for a spark of two) fit ONE line: of a small phone (`phone`),
 * and of a wide screen (`wide`). t.css `[data-size]` / `[data-wide]` has the same sizes. If even the smallest is too
 * wide, the names give way (an ellipsis) instead of taking a second line.
 */
const PHONE_SIZES = [
	{ font: 28, pad: 22 },
	{ font: 25, pad: 20 },
	{ font: 22, pad: 18 },
	{ font: 19.5, pad: 14 },
	{ font: 17, pad: 12 },
	{ font: 15, pad: 10 },
]
const WIDE_SIZES = [
	{ font: 46, pad: 32, gap: 30 },
	{ font: 40, pad: 30, gap: 26 },
	{ font: 34, pad: 28, gap: 22 },
	{ font: 29, pad: 24, gap: 18 },
]
/** A Gabarito letter's width at weight 800, as a share of the font size (measured: 0.46 to 0.5 for these names). */
const LETTER = 0.5

export function tagsSize(names: readonly string[], ghost: boolean): { phone: number; wide: number } {
	const fit = (sizes: readonly { font: number; pad: number; gap?: number }[], line: number, ghostWidth: number) => {
		for (let size = 0; size < sizes.length; size++) {
			const { font, pad, gap = 2 } = sizes[size]
			const widths = [...names.map((name) => name.length * font * LETTER + pad), ...(ghost ? [ghostWidth] : [])]
			const used = widths.reduce((sum, width) => sum + width, 0) + (widths.length - 1) * gap
			if (used <= line) return size
		}
		return sizes.length - 1
	}
	return { phone: fit(PHONE_SIZES, 334, 42), wide: fit(WIDE_SIZES, 940, 72) }
}

/**
 * The same for the tags set as one phrase ("Otherworldly + Drama + Money"): on a phone the phrase may take two lines,
 * so only a long one steps down; on a wide screen it stands on one line.
 */
export function phraseSize(names: readonly string[], ghost: boolean): { phone: number; wide: number } {
	const letters = names.reduce((sum, name) => sum + name.length, 0) + (names.length - 1) * 3 + (ghost ? 3 : 0)
	const longest = Math.max(0, ...names.map((name) => name.length))
	return {
		phone: letters > 40 || longest > 19 ? 2 : letters > 30 || longest > 15 ? 1 : 0,
		wide: letters > 48 ? 3 : letters > 40 ? 2 : letters > 32 ? 1 : 0,
	}
}

// ---------------------------------------------------------------------------------------------------------
// Round 10: what differs between t1 and t5 (everything else is the same page)

export type Options = {
	/** A phone's results. `grid2` (the owner's choice, round 9): two rows of four, no sideways scrolling; the two pills
	    on the top edge page to the next eight. `peek`: one rail, 3.5 posters in sight. `rail2`: two rows that scroll
	    sideways together. */
	results: "peek" | "grid2" | "rail2"
	/** What says "this scrolls sideways" on a phone's rails. All of them cut the last poster in sight; `fade` only
	    fades it out at the edge, `track` adds a thin track under the rail, `dots` pager dots. (Round 9's round blue
	    arrows are gone everywhere: ROUND10 point 1.) */
	cue: "fade" | "track" | "dots"
	/** The roll's headline. `tags`: the tags at headline size, each over its kind. `sentence`: the tags as one phrase. */
	hero: "tags" | "sentence"
	/** The button that saves the taste. `ledge`: the member start page's big amber pill (`.start-ledge-go`). `glow`:
	    today's "Create an account" on the For you card (`.fy-save-cta`). */
	cta: "ledge" | "glow"
	ctaLabel: "Create account" | "Save it"
	/** ROUND10 point 1: what the two paging pills say (PAGER below). */
	pager: "more" | "these" | "next"
	/** ROUND10 point 2: "How it works" under the dice, a mini trailer button (Intro.tsx). `still`: a small 16:9 still
	    of the intro's TV with a play triangle, the words beside it. `pill`: a compact pill with a tiny screen glyph and
	    the film's length. `ticket`: "Watch how it works" between two film-strip edges. `ring`: a round play button with
	    a slow breathing ring, the words under it. */
	trailer: "still" | "pill" | "ticket" | "ring"
	/** ROUND10 point 3: a phone's recommendations, in the dock's sheet and in the page's own section (Shelf.tsx).
	    `grid`: four across, two rows, no sideways scrolling. `rail`: one rail of small posters, 4.5 in sight.
	    `marquee`: small posters drifting slowly sideways. */
	recs: "grid" | "rail" | "marquee"
	/** The marquee's rows. */
	drift: "one" | "two"
	/** The sheet's top. `compact`: a small fan in the heading's line, the trait columns close under it, and what saves
	    the taste as one slim strip. `roomy`: round 9's (the fan in the middle, a line per trait, the big button). */
	head: "compact" | "roomy"
}

/** What the paging pills say: [back, forward], and the same for a phone's short bar where the long ones don't fit. */
export const PAGER: Record<Options["pager"], { back: string; more: string; backShort: string; moreShort: string }> = {
	more: { back: "Back", more: "More", backShort: "Back", moreShort: "More" },
	these: { back: "Earlier", more: "More like these", backShort: "Earlier", moreShort: "More" },
	next: { back: "The ones before", more: "Show me more", backShort: "Before", moreShort: "Show more" },
}

/** The intro film's length: the sum of its scenes' `ms` (ui/living-room/intro/film.ts `FILM_ENDING_ON_YOUR_TURN`),
    read from the running code on 2026-12-04. Importing film.ts here would bring every scene's code to the page, so the
    number is written down; production would export it from a module of its own. */
export const FILM_MS = 97_913
/** "1:38". */
export const filmLength = (ms: number = FILM_MS) => {
	const seconds = Math.round(ms / 1000)
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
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

/** A phone's width: a tag's choices open as a sheet from the bottom there (t.css stacks the title card below it). */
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
export function addressOf(
	search: string,
	state: { variant: string; seed: string; spark: string; door: string | null },
): string {
	const params = new URLSearchParams(search)
	if (!params.get("variant")) params.set("variant", state.variant)
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}
