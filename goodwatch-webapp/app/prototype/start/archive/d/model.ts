// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant d, "The room deals": the pure parts.
import { MOODS } from "~/domain/moods"
import { WORDS } from "~/domain/taste-picker"
import type { Spark, SparkPart, SparkTitle, SparksResponse } from "~/prototype/start/kit"
import { GRADE_KEYS, type Grade, type GradeKey, gradeOfWord } from "~/ui/start/lighting/grades"
import type { ShelfTitle } from "~/ui/start/room/ShelfCovers"

/** How many cards the room deals. */
export const HAND = 5
/** Posters on a card. */
export const FAN = 3
/** A member's own sparks in a hand: they lead it, and take turns from deal to deal. */
export const OWN = 2
/** Results load by themselves this far; then one button asks for more, so the page under the list stays in reach. */
export const AUTO_TITLES = 180

/** The color of a word that has none of its own (genres, decades, countries): the site's neutral ink. */
export const PLAIN = "#9ca3af"

export const idOf = (title: { media_type: string; tmdb_id: number }) =>
	`${title.media_type}-${title.tmdb_id}`

export const reducedMotion = () =>
	typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches

// ---------------------------------------------------------------------------------------------------------
// The words on a card

const KIND_WORD: Record<SparkPart["kind"], string> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	era: "decade",
	place: "country",
}

const LOVE = "Because you love"

/** What a spark is made of, as the small line over its name: "Mood + genre", "Trope", "Because you love". */
export function kickerOf(spark: Spark): string {
	if (spark.personal) return spark.because?.startsWith(LOVE) ? LOVE : "From your taste"
	const kinds = [...new Set(spark.parts.map((part) => KIND_WORD[part.kind]))]
	const words = kinds.join(" + ")
	return words ? words[0].toUpperCase() + words.slice(1) : "Idea"
}

/**
 * A card's one line: the spark's own. A member's own spark has none ("Because you love" is its kicker and its name
 * finishes the sentence), so its parts stand there instead: null.
 */
export function lineOf(spark: Spark): string | null {
	if (spark.line) return spark.line
	if (!spark.because || spark.because.startsWith(LOVE)) return null
	return /[.!?]$/.test(spark.because) ? spark.because : `${spark.because}.`
}

/** The parts a card names under its name when it has no line: the words with a color of their own first. */
export const wordsOf = (spark: Spark): SparkPart[] => spark.parts.slice(0, 3)

// ---------------------------------------------------------------------------------------------------------
// The room's light

const isGradeKey = (key: string): key is GradeKey => (GRADE_KEYS as readonly string[]).includes(key)

/**
 * The room's grade for a spark: its first mood, theme or style lights the room as a mood pick does on today's page
 * (the tuned tables of ui/start/lighting/grades.ts); a trope tints it with its own color; genres, eras and places
 * have no color, so the room is simply lit.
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
	return spark.hue ? `color:${spark.hue}` : null
}

// ---------------------------------------------------------------------------------------------------------
// The hand

/** A member's own sparks for the hand of a turn: two of them, taking turns. */
export function ownFor(own: readonly Spark[], turn: number): Spark[] {
	if (own.length <= OWN) return [...own]
	return Array.from({ length: OWN }, (_, i) => own[(turn + i) % own.length])
}

/** The loader's deal as the first hand, the member's own sparks, and the rest to deal from next. */
export function firstHand(sparks: readonly Spark[]): { hand: Spark[]; own: Spark[]; reserve: Spark[] } {
	const own = sparks.filter((spark) => spark.personal)
	const rest = sparks.filter((spark) => !spark.personal)
	const lead = ownFor(own, 0)
	const take = HAND - lead.length
	return { hand: [...lead, ...rest.slice(0, take)], own, reserve: rest.slice(take) }
}

/** More sparks to deal from, none of them seen before. */
export async function fetchSparks(seed: string, seen: readonly string[], signal?: AbortSignal): Promise<Spark[]> {
	const params = new URLSearchParams({ seed, count: "15", exclude: seen.slice(-120).join(",") })
	const response = await fetch(`/prototype/start-sparks?${params}`, { signal })
	if (!response.ok) throw new Error(`sparks ${response.status}`)
	return ((await response.json()) as SparksResponse).sparks.filter((spark) => !spark.personal)
}

// ---------------------------------------------------------------------------------------------------------
// Posters: nothing twice on the screen

/**
 * Each card's posters: the spark's first titles that no earlier card and nothing in `taken` (a member's lists under
 * the room) shows. A spark too small for that takes its first titles as they are.
 */
export function fansOf(
	sparks: readonly Spark[],
	taken: ReadonlySet<string> = new Set(),
): Map<string, SparkTitle[]> {
	const used = new Set(taken)
	const out = new Map<string, SparkTitle[]>()
	for (const spark of sparks) {
		const picked: SparkTitle[] = []
		for (const title of spark.titles) {
			if (picked.length === FAN) break
			if (!title.poster_path || used.has(idOf(title))) continue
			picked.push(title)
		}
		for (const title of spark.titles) {
			if (picked.length === FAN) break
			if (title.poster_path && !picked.includes(title)) picked.push(title)
		}
		for (const title of picked) used.add(idOf(title))
		out.set(spark.id, picked)
	}
	return out
}

const asShelf = (title: SparkTitle): ShelfTitle => ({
	media_type: title.media_type,
	tmdb_id: title.tmdb_id,
	title: title.title,
	release_year: title.release_year,
	poster_path: title.poster_path,
	goodwatch_overall_score_normalized_percent: title.score,
	backdrop_path: title.backdrop_path,
})

/** How many rows' worth of a chosen spark's list the shelf skips: those rows are on the screen under the room. */
const ON_SCREEN = 12

/**
 * The room's shelf.
 * - With a spark chosen: its titles from further down its list than the rows on the screen under the room
 *   (`loaded` is the list as far as it is loaded). `null` while that part is still on its way, so the shelf keeps
 *   what it shows and its covers turn once. A list too short for that starts over from its first titles.
 * - Otherwise the resting shelf without the titles the cards show.
 */
export function shelfOf(
	chosen: Spark | null,
	loaded: readonly SparkTitle[],
	loading: boolean,
	rest: readonly ShelfTitle[],
	onCards: ReadonlySet<string>,
	size: number,
): ShelfTitle[] | null {
	if (chosen) {
		const titles = (loaded.length ? loaded : chosen.titles).filter((title) => title.poster_path)
		if (titles.length < ON_SCREEN + size && loading) return null
		const skip = Math.max(0, Math.min(ON_SCREEN, titles.length - size))
		return [...titles.slice(skip), ...titles.slice(0, skip)].slice(0, size).map(asShelf)
	}
	const free = rest.filter((title) => !onCards.has(idOf(title)))
	return free.length >= 6 ? free : [...rest]
}

// ---------------------------------------------------------------------------------------------------------
// The address: the chosen spark is in the hash (a search change would run the loader and deal a new hand)

const HASH = "#spark="

export function sparkInHash(hash: string): string | null {
	if (!hash.startsWith(HASH)) return null
	try {
		const id = decodeURIComponent(hash.slice(HASH.length))
		return /^[a-z0-9.\-]+$/i.test(id) ? id : null
	} catch {
		return null
	}
}

export const hashOfSpark = (id: string) => `${HASH}${encodeURIComponent(id)}`

/** The hand with a spark that isn't in it (a shared address): it takes the last card that isn't the member's own. */
export function withSpark(hand: readonly Spark[], spark: Spark): Spark[] {
	if (hand.some((s) => s.id === spark.id)) return [...hand]
	const next = [...hand]
	if (next.length < HAND) return [...next, spark]
	let at = next.length - 1
	while (at > 0 && next[at].personal) at--
	next[at] = spark
	return next
}
