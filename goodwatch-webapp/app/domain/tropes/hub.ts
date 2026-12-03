// The tropes page: what the server and the browser share. Its groups and their order, a trope as a row and as a whole,
// and the small words it uses. Pure. The data behind it: docs/trope-index-data.md.
import type { Kind } from "~/domain/browse/address"
import type { TraitWord } from "~/domain/browse/types"
import { NO_GROUP_COLOR, TROPE_GROUPS, type TropeGroupId } from "./catalog"
import type { TwistBand } from "./pages"
import type { TropeLinkTo } from "./text-links"

/** A written group, or the tropes that fit none. */
export type HubGroupId = TropeGroupId | "none"
export interface HubGroup {
	id: HubGroupId
	name: string
	line: string
	/** The group's accent. */
	color: string
}

/** The tropes without a group have a name and a line of their own, so they are a place and not a leftover. */
const NO_GROUP: HubGroup = {
	id: "none",
	name: "Odds and ends",
	line: "Props, places, habits, and everything that fits no other shelf.",
	color: NO_GROUP_COLOR,
}

/** The page's order. "How it ends" is the last one, so nobody comes across an ending on the way to something else. */
export const HUB_GROUPS: readonly HubGroup[] = [
	...TROPE_GROUPS.filter((g) => g.id !== "endings"),
	NO_GROUP,
	...TROPE_GROUPS.filter((g) => g.id === "endings"),
]
export const hubGroup = (id: HubGroupId | null | undefined): HubGroup =>
	HUB_GROUPS.find((g) => g.id === id) ?? NO_GROUP
export const isHubGroup = (id: string | null | undefined): id is HubGroupId =>
	HUB_GROUPS.some((g) => g.id === id)

/** The small line under the page's name. */
export const tagline = (noun: string) =>
	`Storytelling devices that ${noun} use again and again, each one named and explained.`

/** A well-known title that carries a trope. */
export interface HubTitle {
	/** The title key: 1e12 + TMDB id for a movie, 2e12 + TMDB id for a show. */
	key: number
	media: "movie" | "show"
	title: string
	year: number | null
	poster: string | null
}

/** A trope as a row. */
export interface HubRow {
	id: string
	slug: string
	label: string
	line: string
	group: TropeGroupId | null
	color: string
	/** Well-known titles of the kind that carry it. */
	n: number
	twist: TwistBand
	/** It gives away how a story ends: the endings group, or its written profile says so. */
	ends?: true
	/** The kind it has titles of, when it has none of the kind asked for. */
	only?: "movie" | "show"
	/** How the chosen title plays it, among a title's tropes. */
	play?: string
	/** What TV Tropes says it is, where that explains it by itself. With the two below: only where asked for. */
	opening?: string | null
	/** The opening's links to other tropes' pages of the kind it is told for. */
	openingLinks?: TropeLinkTo[]
	seen?: HubTitle[]
	feels?: TraitWord[]
}

/** A trope with everything a stage says about it. */
export type HubTrope = HubRow & Required<Pick<HubRow, "opening" | "seen" | "feels">>

/** A group as the page shows it: the trope that leads it, and its next best-known ones. */
export interface HubSection {
	group: HubGroup
	/** How many tropes of the kind it has. */
	total: number
	lead: HubTrope
	rows: HubRow[]
}

/** A title's tropes: the one explained first (none when nothing fits), and one of each group. */
export interface HubTitleTropes {
	title: HubTitle
	total: number
	lead: HubTrope | null
	rows: HubRow[]
}

export interface HubSearch {
	q: string
	rows: HubRow[]
	total: number
	/** The search as it was understood, when a typo was read as something else ("chekhovs gun"). */
	meant: string | null
	/** Nothing has every word: these have most of them. */
	loose: boolean
	/** Words that matched through a typo fix, for marking them in a one-liner. */
	terms: string[]
	/** Tropes that match but have no well-known title of this kind: they link to the other kind. */
	elsewhere: HubRow[]
}

/** Every trope of a group, or every one whose name starts with a letter. */
export type HubListOf = { group: HubGroupId } | { letter: string }
export interface HubList {
	of: HubListOf
	/** Where `rows` starts in the whole list. */
	at: number
	rows: HubRow[]
	total: number
}

/** What the page starts with. */
export interface HubStart {
	kind: Kind
	/** The group or letter the address lists; null on the plain page. */
	view: HubListOf | null
	spot: HubTrope | null
	/** The groups with tropes of the kind, in the page's order. */
	groups: HubGroupId[]
	/** Every group on the plain page, the listed group on its own. */
	sections: HubSection[]
	/** The group that is open first. */
	open: HubGroupId | null
	titles: HubTitle[]
	title: HubTitleTropes | null
	/** How many names start with each letter. */
	letters: Record<string, number>
	list: HubList | null
	search: HubSearch | null
}

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
/** A count as people read it, small ones in words: "four", "90", "300+". */
export const countWords = (n: number, many: (n: number) => string) =>
	n >= 0 && n < 10 ? NUMBER_WORDS[n] : many(n)

/** Names that start with a letter, and one entry for all the others. */
export const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "#"]

/** A name as it files: without its leading article, quotes and accents ("The Reveal" is under R). */
export const sortName = (label: string) =>
	label
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.replace(/^[^\p{L}\p{N}]+/u, "")
		.replace(/^(?:the|an?)\s+/i, "")
		.replace(/^[^\p{L}\p{N}]+/u, "")
		.toLowerCase()

export function letterOf(label: string): string {
	const c = sortName(label).charAt(0).toUpperCase()
	return c >= "A" && c <= "Z" ? c : "#"
}

/**
 * Feel words that don't repeat one another: of two with the same adjective ("situationally funny", "physically funny")
 * only the first stays.
 */
export function distinctFeels<W extends { word: string }>(words: readonly W[]): W[] {
	const seen = new Set<string>()
	return words.filter(({ word }) => {
		const adjective = word.split(" ").at(-1) as string
		return !seen.has(adjective) && seen.add(adjective)
	})
}
