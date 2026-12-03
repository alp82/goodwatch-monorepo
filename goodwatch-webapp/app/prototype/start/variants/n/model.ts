// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n, "Big reels": the pure parts.
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type {
	Spark,
	SparkPart,
	SparkResponse,
	SparksResponse,
	TagChoice,
	TagChoicesResponse,
	TagPart,
} from "~/prototype/start/kit"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"
import { PHONE_THUMBNAIL_MEDIA, phonePosterSrcSet } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"

/** A poster's drawn width in the results grid, per viewport: 3, 4, 5, 6 and 7 across (n.css `--n-cols`). */
export const GRID_SIZES: SizeRule[] = [
	["(min-width: 1280px)", "164px"],
	["(min-width: 1024px)", "15vw"],
	["(min-width: 768px)", "18vw"],
	["(min-width: 640px)", "22vw"],
	[null, "30vw"],
]
export const GRID_MAX = 200

/** The most posters two rows hold (seven across): what the server draws; n.css hides what a narrower grid can't. */
export const SHORT_MAX = 14

/** Shown in full, the list loads by itself this far; then one button asks for more. */
export const AUTO_TITLES = 108

/** How many stops a reel's wheel asks for (the kit's tag choices), and how many its list does. */
export const WHEEL_STOPS = 30
export const LIST_STOPS = 60

/** Below this width the reels lie down: full-width rows that turn sideways (n.css says the same). */
export const FLAT_MEDIA = "(max-width: 767.98px)"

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
// Tags

export const partKey = (part: Pick<SparkPart, "kind" | "key">) => `${part.kind}:${part.key}`

/** What a tag is, for the small label under it. */
export const KIND_NAME: Record<SparkPart["kind"], string> = {
	mood: "Mood",
	theme: "Theme",
	style: "Style",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "Country",
}

/** The same for a group of choices in a reel's list. */
export const KIND_GROUP: Record<SparkPart["kind"], string> = {
	mood: "Moods",
	theme: "Themes",
	style: "Styles",
	trope: "Tropes",
	genre: "Genres",
	era: "Eras",
	place: "Countries",
}

/** How long a tag's name is, for its size on a reel: short names are biggest, the longest take two lines. */
export const lengthOf = (name: string): "s" | "m" | "l" => (name.length > 19 ? "l" : name.length > 13 ? "m" : "s")

/**
 * Which reel shows which tag. A spark's tags come in the site's order (mood, genre, ... trope), so changing one tag
 * can move the others in that order; the reels keep their places instead:
 * - the reel that was turned shows the tag it was turned to (`hint`);
 * - a tag that stays keeps its reel; a tag that only changed its name with the kind of titles ("Science Fiction" to
 *   "Sci-Fi & Fantasy") keeps its reel too;
 * - what is left fills the free reels in the spark's order.
 * (A plain roll of the dice doesn't ask: the new spark stands in its own order.)
 */
export function seatParts<P extends TagPart>(
	before: readonly TagPart[],
	next: readonly P[],
	hint: { reel: number; key: string } | null,
): P[] {
	if (!before.length) return [...next]
	const seats: (P | null)[] = next.map(() => null)
	const left = new Set(next)
	const put = (reel: number, part: P | undefined) => {
		if (!part || reel < 0 || reel >= seats.length || seats[reel] || !left.has(part)) return
		seats[reel] = part
		left.delete(part)
	}
	if (hint) put(hint.reel, next.find((part) => partKey(part) === hint.key))
	before.forEach((was, reel) => put(reel, next.find((part) => left.has(part) && partKey(part) === partKey(was))))
	before.forEach((was, reel) => put(reel, next.find((part) => left.has(part) && part.kind === was.kind)))
	const rest = [...left]
	return seats.map((part) => part ?? (rest.shift() as P))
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

const choicesKept = new Map<string, Promise<TagChoice[]>>()

/**
 * What the tag at `slot` of a spark can become (the same read the kit's `useTagChoices` makes for a reel's wheel):
 * the dice asks it for the reels that turn while others are kept.
 */
export function fetchChoices(id: string, slot: number): Promise<TagChoice[]> {
	const url = `/prototype/start-tag-choices?id=${encodeURIComponent(id)}&slot=${slot}&limit=${WHEEL_STOPS}`
	const hit = choicesKept.get(url)
	if (hit) return hit
	const asked = fetch(url)
		.then((response) => {
			if (!response.ok && response.status !== 404) throw new Error(`tag choices ${response.status}`)
			return response.json() as Promise<TagChoicesResponse>
		})
		.then((data) => data.choices ?? [])
	if (choicesKept.size > 200) choicesKept.clear()
	choicesKept.set(url, asked)
	asked.catch(() => choicesKept.delete(url))
	return asked
}

// ---------------------------------------------------------------------------------------------------------
// Small browser helpers

/** Fetches a spark's first posters ahead of the roll that shows them, as the grid's cards will ask for them. */
export function warmPosters(titles: readonly { poster_path: string }[], count: number): void {
	if (typeof window === "undefined") return
	const phone = window.matchMedia(PHONE_THUMBNAIL_MEDIA).matches
	for (const title of titles.slice(0, count)) {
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

/** The address of the page with this spark on show (the deal's seed with it, so a reload deals the same sparks). */
export function addressOf(search: string, state: { seed: string; spark: string; door: string | null }): string {
	const params = new URLSearchParams(search)
	if (!params.get("variant")) params.set("variant", "n")
	params.set("seed", state.seed)
	params.set("spark", state.spark)
	if (state.door) params.set("door", state.door)
	else params.delete("door")
	return `?${params}`
}
