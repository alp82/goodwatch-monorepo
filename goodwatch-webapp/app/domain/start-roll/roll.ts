// The start page's roll (docs/implementation/start-page-redesign.md): one thing to watch by, said as two or three
// tags ("Dark" + "Comedy"), with the titles it brings. Every roll is a real Browse place or blend, so `href` is a
// page that lists the same titles. This file is the contract between the server (server/start-page/roll-*.server.ts,
// the `api.start.*` routes) and the page (ui/start/roll): types and small pure helpers, safe in the browser.

/** What a tag is. Genres, eras and places have no color of their own. */
export type RollTagKind = "mood" | "theme" | "style" | "trope" | "genre" | "era" | "place"

/** The kinds in the order the tag menu's tabs list them: genres last (a roll's genre is its broadest word). */
export const ROLL_TAG_KINDS: readonly RollTagKind[] = [
	"mood",
	"trope",
	"era",
	"place",
	"theme",
	"style",
	"genre",
]

export type RollTag = {
	kind: RollTagKind
	/** The Browse slug: "cozy", "chekhovs-gun", "1980s", "japan". */
	key: string
	/** "Cozy", "Chekhov's Gun", "1980s", "Japan". */
	name: string
	/** The word's own color (mood, theme, style, trope group); null for genres, eras and places. */
	hue: string | null
	/** One short line about the tag, when the site has one. */
	description: string | null
}

/** A tag as a choice carries it: without its description. */
export type RollTagName = Pick<RollTag, "kind" | "key" | "name" | "hue">

export type RollTitle = {
	media_type: "movie" | "show"
	tmdb_id: number
	title: string
	release_year: number | null
	poster_path: string
	/** GoodWatch overall score, whole points (0 to 100). */
	score: number | null
	/** The title page. */
	href: string
}

export type RollMedia = "movie" | "show" | "all"

export type Roll = {
	/**
	 * Stable and URL-safe, one token per tag in the tags' order: "movies.mood-cozy.genre-comedy"
	 * (`<movies|shows|all>.<family>-<slug>…`, families mood, genre, theme, style, decade, country, trope).
	 */
	id: string
	/** What its titles are. */
	media: RollMedia
	/** The roll in words: "Cozy comedies", "Dark French crime movies". */
	label: string
	/** Two or three, always. */
	tags: RollTag[]
	/** The first tag's color that has one; the site's amber when none has. */
	hue: string
	/** The Browse page that lists these same titles. */
	href: string
	/**
	 * Its first titles (up to ROLL_TITLES), the best known first, one per franchise. Empty for a roll whose titles
	 * haven't been read yet: `/api/start/roll?id=` brings them, and the tags' descriptions with them (a roll without
	 * titles carries its tags without).
	 */
	titles: RollTitle[]
	/** Made from the member's own taste. */
	personal?: boolean
	/** "Because you love dark, gritty crime". Only with `personal`. */
	because?: string
}

/** How many titles a roll carries. */
export const ROLL_TITLES = 18
/** A page of a roll's whole list (`/api/start/roll?id=&page=`). */
export const ROLL_PAGE = 36
/** A tag menu's tab lists this many: six rows of three, the menu's grid without scrolling (tropes stand two to a row). */
export const MENU_TAB_MOST = 18
/** The accent of a roll whose tags have no color (the site's amber-400). */
export const ROLL_PLAIN_HUE = "#fbbf24"

/** `GET /api/start/rolls?seed=&count=&exclude=id,id[&keep=movies.mood-funny]`: a deal of rolls without their titles. */
export type RollsResponse = { rolls: Roll[]; seed: string }

/** `GET /api/start/roll?id=&page=`: one roll with a page of its titles; 404 with `roll: null` for an unknown id. */
export type RollResponse = {
	roll: Roll | null
	titles: RollTitle[]
	hasMore: boolean
	page: number
}

/** One thing a tag can become: the roll the tags that stay make with it. */
export type TagChoice = {
	rollId: string
	media: RollMedia
	/** The new tag. */
	tag: RollTagName
	/** The resulting roll's label, accent, page and tags, so the page can show it before its titles arrive. */
	label: string
	hue: string
	href: string
	tags: RollTagName[]
	/** The tag's own one-liner ("The one telling the story can't be trusted."), when the site has one. */
	about: string | null
}

/** A roll of three tags without one of them. */
export type TagRemoval = Omit<TagChoice, "tag" | "about">

/** `GET /api/start/tag-choices?id=&slot=<index | add>[&q=]`: what one tag of a roll can become. */
export type TagChoicesResponse = {
	/** The roll asked about, as its id spells it; null for an id that names no blend (the answer is a 404). */
	roll: { id: string; tags: RollTagName[] } | null
	slot: number | "add" | null
	/** The search as the server read it; "" for the whole menu. */
	q: string
	/** The kinds that have choices, in ROLL_TAG_KINDS order. */
	kinds: RollTagKind[]
	/**
	 * Without `q`: every kind's choices, kind after kind. With `q`: only the matches, best first, across all kinds.
	 * A choice never leads to a roll of one tag or of four.
	 */
	choices: TagChoice[]
	/** Without `q`: the first view, about twelve `rollId`s across kinds that go best with the tags that stay. */
	best: string[]
	/** A roll of three tags, asked about one of them: the roll the other two make, when it is one. */
	remove: TagRemoval | null
	/** With `q`: the search also looked through every trope with a page (false while that index loads). */
	deep: boolean
}

/** `GET /api/start/recommendations?loved=movie:603[&count=]`: what one loved title brings, the closest first. */
export type RecommendationsResponse = {
	titles: RollTitle[]
	/** Catalog series IDs for the loved movie and suggested movies. */
	movieSeries?: Record<TitleRef, number>
}

/** A title as the start page's requests spell it: "movie:603", "show:1396". */
export type TitleRef = string

export const titleRef = (title: Pick<RollTitle, "media_type" | "tmdb_id">): TitleRef =>
	`${title.media_type}:${title.tmdb_id}`

const TITLE_REF = /^(movie|show):([1-9]\d{0,8})$/

/** The title a ref names; null for anything else. */
export function parseTitleRef(ref: string): Pick<RollTitle, "media_type" | "tmdb_id"> | null {
	const match = TITLE_REF.exec(ref)
	return match ? { media_type: match[1] as "movie" | "show", tmdb_id: Number(match[2]) } : null
}

/** The id tokens of a roll's tags, in the tags' order: ["mood-cozy", "genre-comedy"]. */
export const tagTokensOf = (rollId: string): string[] => rollId.split(".").slice(1)

/**
 * The roll a tag choice (or a removal) leads to, without its titles yet: enough to show its tags at once while
 * `/api/start/roll?id=` brings the titles and the tags' descriptions.
 */
export const rollOfChoice = (choice: TagRemoval): Roll => ({
	id: choice.rollId,
	media: choice.media,
	label: choice.label,
	tags: choice.tags.map((tag) => ({ ...tag, description: null })),
	hue: choice.hue,
	href: choice.href,
	titles: [],
})
