// PROTOTYPE (start page, round 1) - throwaway, never merge. Browser-safe types and small pure helpers of the kit.
import type { ComponentType } from "react"
import type { StartTitle } from "~/ui/living-room/living-room-data"
import type { StartBrowseData } from "~/ui/start/browse/browse-data"
import type { MemberStartData, MemberStartLater } from "~/ui/start/member/member-data"

export type SparkPartKind = "mood" | "theme" | "style" | "trope" | "genre" | "era" | "place"
/** What a spark is as a whole: one ingredient's kind, or "mix" for two or three of them. */
export type SparkKind = SparkPartKind | "mix"
export const SPARK_KINDS: readonly SparkKind[] = [
	"mix",
	"trope",
	"mood",
	"theme",
	"style",
	"genre",
	"era",
	"place",
]

export type SparkPart = {
	kind: SparkPartKind
	/** The Browse slug: "cozy", "chekhovs-gun", "1980s", "japan". */
	key: string
	/** "Cozy", "Chekhov's Gun", "1980s", "Japan". */
	name: string
	/** The word's own color (mood, theme, style, trope group); null for genres, eras and places. */
	hue: string | null
	/** One short human line about the ingredient, when the site has one. */
	description: string | null
}

export type SparkTitle = {
	media_type: "movie" | "show"
	tmdb_id: number
	title: string
	release_year: number | null
	poster_path: string
	backdrop_path: string | null
	/** GoodWatch overall score, whole points (0 to 100). */
	score: number | null
	/** The title page. */
	href: string
}

export type Spark = {
	/** Stable and URL-safe: "movies.mood-cozy.genre-comedy". The same id always means the same spark. */
	id: string
	kind: SparkKind
	/** What its titles are. */
	media: "movie" | "show" | "all"
	/** "Cozy comedies", "Enemies to lovers, but funny", "Chekhov's Gun". */
	label: string
	/** One human sentence of what it feels like. */
	line: string | null
	parts: SparkPart[]
	/** The first part's color that has one: a ready accent for the spark. */
	hue: string | null
	/** The Browse page that lists these same titles. */
	href: string
	/** The first titles (up to SPARK_TITLES), in the order `/prototype/start-spark` pages them. */
	titles: SparkTitle[]
	/** Built from the member's own taste groups. */
	personal?: boolean
	/** "Because you love dark, gritty crime". Only with `personal`. */
	because?: string
}

/** How many titles a spark carries in a deal. */
export const SPARK_TITLES = 18
/** A page of a spark's full results. */
export const SPARK_PAGE = 36

export type SparksResponse = { sparks: Spark[]; seed: string }
export type SparkResponse = { spark: Spark | null; titles: SparkTitle[]; hasMore: boolean; page: number }

/** What every guest variant gets. */
export type StartVariantProps = {
	/** The server's deal for `seed`: personal sparks first for a member. */
	sparks: Spark[]
	seed: string
	/** The start page's popular titles (the room's shelf today). */
	titles: StartTitle[]
	/** Where to start: Top 10, arrivals, mood and genre rails, services. */
	browse: StartBrowseData
}

/** What every member variant gets on top: exactly what `_index.tsx` hands `MemberStart` today. */
export type MemberVariantProps = StartVariantProps & {
	start: MemberStartData
	later: MemberStartLater
}

export type StartVariant = {
	/** "a" to "e" ("z" is the kit's check). The folder's name. */
	key: string
	/** Shown in the switcher. */
	name: string
	/** One or two sentences: the idea, and whether the painted room stays. */
	notes: string
	Guest: ComponentType<StartVariantProps>
	Member: ComponentType<MemberVariantProps>
}

/** A fresh seed for a re-deal (browser only; the server makes the first one). */
export const newSeed = () => Math.random().toString(36).slice(2, 10)

export const titleId = (title: Pick<SparkTitle, "media_type" | "tmdb_id">) =>
	`${title.media_type}-${title.tmdb_id}`
