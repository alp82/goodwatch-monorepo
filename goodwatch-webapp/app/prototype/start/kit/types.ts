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

/** Round 3. A tag without its description, as the tag choices carry it. */
export type TagPart = Pick<SparkPart, "kind" | "key" | "name" | "hue">

/** Round 3. One thing a tag can become: the spark the parts that stay make with it. */
export type TagChoice = {
	/** The resulting spark: pass it to `useSparkResults` (or `/prototype/start-spark?id=…&lines=1`). */
	sparkId: string
	media: "movie" | "show" | "all"
	/** The new tag. */
	part: TagPart
	/** The resulting spark's label, line, accent and tags, so the page can show it before its titles arrive. */
	label: string
	line: string
	hue: string
	/** The Browse page that lists the resulting spark's titles. */
	href: string
	parts: TagPart[]
	/** Somebody wrote this spark's label and line by hand (a mix of the first pool). */
	written: boolean
}

/** Round 3. `/prototype/start-tag-choices`. */
export type TagChoicesResponse = {
	/** The spark asked about, as its id spells it; null for an id that names no blend. */
	spark: { id: string; parts: TagPart[] } | null
	slot: number | "add" | null
	/** The tag's own kind first, then the other kinds. Empty when nothing can change (or be added). */
	choices: TagChoice[]
	/** A spark of three tags, asked about one of them: the spark the other two make, when it is one. */
	remove: Omit<TagChoice, "part" | "written"> | null
}
export type SparkResponse = { spark: Spark | null; titles: SparkTitle[]; hasMore: boolean; page: number }

/** Round 3. A title as the quiz's requests name it. */
export type QuizTitle = { tmdb_id: number; media_type: "movie" | "show" }
export type QuizRec = QuizTitle & { match_percentage: number; fingerprint_keys?: string[] }
/** Round 3. `/prototype/start-quiz-picks`: "fallback" when the answer came from the title snapshot, not Qdrant. */
export type QuizRecsResponse = { recommendations: QuizRec[]; source: "real" | "fallback" }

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
	/**
	 * Round 3. How the page's loader deals this variant's sparks. `parts: "2-3"`: only sparks of two or three tags,
	 * each with a line and a hue. Without it the variant gets the round 1 deal.
	 */
	deal?: { parts?: "2-3" }
}

/** A fresh seed for a re-deal (browser only; the server makes the first one). */
export const newSeed = () => Math.random().toString(36).slice(2, 10)

/**
 * Round 3. The spark a tag choice (or its `remove`) leads to, without its titles yet: enough to show the title card
 * at once while `useSparkResults(choice.sparkId, undefined, { lines: true })` brings the titles.
 */
export const sparkOfChoice = (choice: Omit<TagChoice, "part" | "written">): Spark => ({
	id: choice.sparkId,
	kind: "mix",
	media: choice.media,
	label: choice.label,
	line: choice.line,
	parts: choice.parts.map((part) => ({ ...part, description: null })),
	hue: choice.hue,
	href: choice.href,
	titles: [],
})

export const titleId = (title: Pick<SparkTitle, "media_type" | "tmdb_id">) =>
	`${title.media_type}-${title.tmdb_id}`
