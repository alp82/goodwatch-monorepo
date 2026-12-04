// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant g, "Three reels": the pure parts.
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkResponse, SparksResponse } from "~/prototype/start/kit"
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
	if (!params.get("variant")) params.set("variant", "g")
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}

// ---------------------------------------------------------------------------------------------------------
// The three reels

export type ReelKey = "mood" | "story" | "kind"

/** A reel: the families of ingredients it turns through, and what it says while it holds none. */
export const REELS: readonly {
	key: ReelKey
	families: readonly string[]
	/** The reel's name, and what it turns through. */
	name: string
	holds: string
	one: string
}[] = [
	{ key: "mood", families: ["mood"], name: "Mood", holds: "mood", one: "mood" },
	{ key: "story", families: ["trope", "theme"], name: "Story", holds: "trope or theme", one: "story" },
	{
		key: "kind",
		families: ["genre", "decade", "country", "style"],
		name: "Kind",
		holds: "genre, era or place",
		one: "kind",
	},
]

/** The ingredient token on each reel ("mood-cozy"), null for a reel that holds none. */
export type Slots = readonly [string | null, string | null, string | null]
export const NO_SLOTS: Slots = [null, null, null]

export const mediaOf = (id: string): string => id.split(".")[0]
const familyOf = (token: string): string => token.slice(0, token.indexOf("-"))
/** The reel a token belongs on. */
export const homeOf = (token: string): number =>
	REELS.findIndex((reel) => reel.families.includes(familyOf(token)))

/** When two ingredients want the same reel, the one earlier here keeps it: an era or a place before a style or a genre. */
const STAYS = ["decade", "country", "style", "genre"]

/**
 * Where a spark's ingredients stand on the reels. A token `pinned` to a reel goes there; one that stood on a reel
 * in `was` stays on it; the others go to their own reel. A second one of a reel's families (two moods, a genre with
 * a place) takes a free reel, the story reel first: "Crime" beside "France" reads as the story.
 */
export function place(
	tokens: readonly string[],
	was: Slots | null = null,
	pinned: { reel: number; token: string } | null = null,
): Slots {
	const slots: [string | null, string | null, string | null] = [null, null, null]
	const left = tokens.slice(0, 3)
	const put = (reel: number, token: string) => {
		slots[reel] = token
		left.splice(left.indexOf(token), 1)
	}
	if (pinned && left.includes(pinned.token)) put(pinned.reel, pinned.token)
	was?.forEach((token, reel) => {
		if (token && slots[reel] === null && left.includes(token)) put(reel, token)
	})
	const first = [...left].sort((a, b) => STAYS.indexOf(familyOf(a)) - STAYS.indexOf(familyOf(b)))
	for (const token of first) {
		const home = homeOf(token)
		if (home >= 0 && slots[home] === null) put(home, token)
	}
	for (const token of [...left]) {
		const free = [1, 2, 0].find((reel) => slots[reel] === null)
		if (free !== undefined) put(free, token)
	}
	return slots
}

/** The spark's part behind a token of its id. */
export function partOfToken(spark: Spark, token: string | null): SparkPart | null {
	if (!token) return null
	const tokens = tokensOf(spark.id)
	if (tokens.length !== spark.parts.length) return null
	return spark.parts[tokens.indexOf(token)] ?? null
}

/** The spark's name. Browse names the blends nobody named by hand; two of its theme phrases read better mended. */
export const nameOf = (spark: Spark): string =>
	spark.label.replace(/\babout future\b/, "about the future").replace(/\babout true stories\b/, "based on true stories")

/** The spark's one line. A blend nobody wrote a line for says what its parts are like. */
export function lineOf(spark: Spark): string {
	if (spark.line) return spark.line
	if (spark.because) return `${spark.because}.`
	const said = spark.parts.flatMap((part) => (part.description ? [part.description.trim()] : []))
	if (!said.length) return ""
	const stop = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)
	const two = said.length > 1 ? `${stop(said[0])} ${stop(said[1])}` : ""
	return two && two.length <= 112 ? two : stop(said[0])
}

/** A landing needs at least a row of posters. */
export const MIN_LANDING = 8

export type Choice = {
	/** The blend the reel lands on with this word. */
	id: string
	token: string
	kind: SparkPart["kind"]
	name: string
	hue: string | null
	/** A spark of the pool (it has its own name and line). */
	pool: boolean
}
export type Choices = {
	/** The other ingredients alone: the reel left empty. */
	any: { id: string; pool: boolean } | null
	reels: Partial<Record<ReelKey, Choice[]>>
	/** The pool's sparks that hold every kept ingredient. */
	pool: string[]
}

/** What the given reels can land on while `keep` stays (the variant's own read, routes/prototype.start-g-reels.ts). */
export async function fetchChoices(
	media: string,
	keep: readonly string[],
	reels: readonly ReelKey[],
	signal?: AbortSignal,
): Promise<Choices> {
	const params = new URLSearchParams({ media, keep: keep.join(","), reels: reels.join(",") })
	const response = await fetch(`/prototype/start-g-reels?${params}`, { signal })
	if (!response.ok) throw new Error(`reels ${response.status}`)
	return (await response.json()) as Choices
}
