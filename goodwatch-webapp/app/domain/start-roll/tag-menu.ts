// The rules of the tag menu (what a roll's tag can become): which slots can change at all, what a choice leaves the
// roll with (one genre a roll), how a kind's list is ordered and filled, what the first view holds, and how a search
// reads a choice. Pure; the reads are in server/start-page/tag-choices.server.ts.
import type { Ingredient } from "~/domain/browse/address"
import { norm } from "~/domain/tropes/search-words"
import { mayJoin } from "./blends"
import { MENU_TAB_MOST, type RollTagKind } from "./roll"
import { MAX_TAGS, MIN_TAGS } from "./roll-id"

/**
 * How many tags the roll has after a choice in this slot, or null when nothing can change there. A roll has two or
 * three tags, always: nothing can be added to three, and a slot that isn't one of the roll's tags names nothing.
 */
export function sizeAfterChoice(tags: number, slot: number | "add"): number | null {
	if (slot !== "add" && !(Number.isInteger(slot) && slot >= 0 && slot < tags)) return null
	const size = slot === "add" ? tags + 1 : tags
	return size >= MIN_TAGS && size <= MAX_TAGS ? size : null
}

/**
 * The tags a word chosen in this slot leaves the roll with, or null when it can't go there. The word takes the
 * tapped tag's place (or joins the roll, for "add"). A roll holds one genre, era, place, theme and style (only moods
 * and tropes pair with their own kind, `mayJoin`), so a word of such a kind chosen while the roll keeps another of
 * its kind takes that one's place too: the tapped tag goes as well ("Funny sci-fi shows with an affably evil
 * villain", Affably Evil's menu, Animation: "Funny animated shows"), and stays only when the roll would otherwise be
 * left with one tag (a roll of a genre and Affably Evil becomes Animation and Affably Evil; "Add" on a roll of two
 * swaps its tag of that kind). So every kind has its tab whatever the roll holds.
 */
/** The kinds a roll may hold two of ("Cozy and romantic", two tropes said as one phrase); every other kind, one. */
const PAIRS_WITH_OWN_KIND: ReadonlySet<Ingredient["family"]> = new Set(["mood", "trope"])

export function partsAfterChoice(
	own: readonly Ingredient[],
	slot: number | "add",
	word: Ingredient,
): Ingredient[] | null {
	if (sizeAfterChoice(own.length, slot) === null) return null
	if (own.some((part) => part.family === word.family && part.slug === word.slug)) return null
	let keep = slot === "add" ? [...own] : own.filter((_, i) => i !== slot)
	const same = PAIRS_WITH_OWN_KIND.has(word.family)
		? undefined
		: keep.find((part) => part.family === word.family)
	if (same) {
		const without = keep.filter((part) => part !== same)
		keep = without.length + 1 >= MIN_TAGS ? without : own.filter((part) => part !== same)
	}
	if (!mayJoin(keep, word)) return null
	const parts = [...keep, word]
	return parts.length >= MIN_TAGS && parts.length <= MAX_TAGS ? parts : null
}

/**
 * What a kind's tab shows of its list (the best first): up to MENU_TAB_MOST, six rows of three without scrolling. The
 * rest of a long list (tropes, places) is a search away.
 */
export const tabItems = <T>(list: readonly T[]): T[] => list.slice(0, MENU_TAB_MOST)

/** What a kind's list is ordered by. */
export type ChoiceRank = {
	name: string
	/** The resulting roll is a blend somebody named. */
	written: boolean
	/** A trope whose name says itself in a sentence. */
	spoken: boolean
	/** A trope whose name means little to a newcomer: last in its list. */
	obscure: boolean
	/** How many of the resulting roll's titles most people have heard of. */
	known: number
	/** A mood's place in the site's own order, a decade's first year; 0 for the other kinds. */
	order: number
}

/**
 * A kind's list: moods in the site's order, decades by year (both fit a tab whole); the rest the best first: the named
 * blends, then tropes that say themselves, then the fullest shelves, with the tropes only insiders know at the end.
 */
export function compareChoices(kind: RollTagKind, a: ChoiceRank, b: ChoiceRank): number {
	if (kind === "era" || kind === "mood") return a.order - b.order
	return (
		Number(a.obscure) - Number(b.obscure) ||
		Number(b.written) - Number(a.written) ||
		Number(b.spoken) - Number(a.spoken) ||
		b.known - a.known ||
		a.name.localeCompare(b.name)
	)
}

/**
 * Moods and decades are listed in the site's order and by year; for the first view they go by how well known their
 * rolls are (the other kinds' lists are the best first already).
 */
export const compareForFirstView = (a: ChoiceRank, b: ChoiceRank) =>
	Number(b.written) - Number(a.written) || b.known - a.known

/** The first view holds this many choices. */
export const FIRST_VIEW = 12
/** Each kind's share of the first view. What a kind can't fill goes to the others in turn. */
const FIRST_VIEW_SHARE: Record<RollTagKind, number> = {
	trope: 4,
	mood: 3,
	genre: 2,
	era: 1,
	place: 1,
	theme: 1,
	style: 0,
}
/** Tropes never hold fewer than their share of the first view, and the tag's own kind at least as many. */
const OWN_KIND_SHARE = 4

/** The first view's kinds in its own order (the tabs put genres last). */
const FIRST_VIEW_KINDS: readonly RollTagKind[] = [
	"mood",
	"trope",
	"genre",
	"era",
	"place",
	"theme",
	"style",
]

/**
 * The first view: about twelve choices across kinds that go best with the tags that stay. `lists` holds each kind's
 * choices, the best first (the caller leaves out thin rolls and genres that take another tag's place). The tag's own
 * kind leads with at least four (a mood is most often swapped for a mood), tropes hold four places where there are
 * that many, and what a kind can't fill goes to the others in turn. Returns the picked ids kind after kind: moods,
 * tropes, genres, eras, places, themes, styles.
 */
export function firstView(
	lists: ReadonlyMap<RollTagKind, readonly string[]>,
	ownKind: RollTagKind | null,
): string[] {
	const kinds = FIRST_VIEW_KINDS.filter((kind) => lists.get(kind)?.length)
	const taken = new Map<RollTagKind, number>()
	let total = 0
	const take = (kind: RollTagKind, most: number) => {
		const have = taken.get(kind) ?? 0
		const got = Math.max(
			0,
			Math.min(most, (lists.get(kind)?.length ?? 0) - have, FIRST_VIEW - total),
		)
		taken.set(kind, have + got)
		total += got
		return got
	}
	if (ownKind) take(ownKind, Math.max(FIRST_VIEW_SHARE[ownKind], OWN_KIND_SHARE))
	// Tropes before the others, so the own kind's lead never eats their share.
	if (ownKind !== "trope") take("trope", FIRST_VIEW_SHARE.trope)
	for (const kind of kinds)
		if (kind !== ownKind && kind !== "trope") take(kind, FIRST_VIEW_SHARE[kind])
	for (let round = 0; total < FIRST_VIEW && round < FIRST_VIEW; round++) {
		let got = 0
		for (const kind of kinds) got += take(kind, 1)
		if (!got) break
	}
	return kinds.flatMap((kind) => (lists.get(kind) ?? []).slice(0, taken.get(kind) ?? 0))
}

// ---------------------------------------------------------------------------------------------------------
// The search

/** Words people type for a tag that its name doesn't hold, by `<kind>:<key>`. */
export const TAG_ALIASES: Readonly<Record<string, string>> = {
	"genre:science-fiction": "sci fi scifi sf",
	"genre:sci-fi-fantasy": "scifi sf science fiction",
	"genre:romance": "romcom love",
	"genre:animation": "animated cartoon anime",
	"genre:documentary": "docs true",
	"genre:crime": "heist gangster mafia detective",
	"genre:horror": "scary",
	"genre:comedy": "funny",
	"mood:funny": "comedy laugh",
	"mood:scary": "horror creepy",
	"mood:sad": "cry tearjerker",
	"mood:cozy": "comfort feel good feelgood warm",
	"mood:trippy": "mind bending mindbending weird surreal",
	"mood:tense": "suspense",
	"era:1960s": "sixties",
	"era:1970s": "seventies",
	"era:1980s": "eighties",
	"era:1990s": "nineties",
	"era:2000s": "noughties 00s",
	"place:united-kingdom": "uk england",
	"place:south-korea": "k drama kdrama",
	"place:japan": "anime",
	"trope:time-travel": "time loop",
	"trope:unreliable-narrator": "twist",
}

/** A choice as a search reads it: its name, other words people type for it, and the site's line about it. */
export type SearchText = {
	name: string
	squashed: string
	alias: string
	about: string
}

export function searchTextOf(tag: {
	kind: RollTagKind
	key: string
	name: string
	/** A place's adjective ("Japanese"). */
	demonym?: string | null
	about?: string | null
}): SearchText {
	const name = norm(tag.name)
	return {
		name,
		squashed: name.replace(/ /g, ""),
		alias: norm(`${tag.demonym ?? ""} ${TAG_ALIASES[`${tag.kind}:${tag.key}`] ?? ""}`),
		about: norm(tag.about ?? ""),
	}
}

/** The longest search read. */
export const MAX_QUERY = 60

/** The search as it is matched: normalized and bounded. */
export const queryOf = (text: string) => norm(text).slice(0, MAX_QUERY)

/**
 * How well a choice's own words answer the search (a `queryOf` text): the whole name, the start of the name, an
 * everyday word for it, a word in the name, a part of the name (also typed without spaces: "scifi"), a word of the
 * site's line about it. 0 for not at all.
 */
export function nameScore(text: SearchText, query: string): number {
	if (!query) return 0
	const squashed = query.replace(/ /g, "")
	if (text.name === query) return 100
	if (text.name.startsWith(query)) return 80
	if (` ${text.alias}`.includes(` ${query}`)) return 70
	if (` ${text.name}`.includes(` ${query}`)) return 60
	if (text.name.includes(query) || (squashed.length >= 3 && text.squashed.includes(squashed)))
		return 45
	if (query.length >= 4 && ` ${text.about}`.includes(` ${query}`)) return 20
	return 0
}

/**
 * Whether a trope's own words hold every word typed. The tropes index forgives typos ("heist" also finds
 * "atheist"), which reads as noise in a short list; this keeps only what the visitor can see the reason for.
 */
export function holdsQuery(
	trope: { label: string; say: string; line: string },
	query: string,
): boolean {
	const said = ` ${norm(`${trope.label} ${trope.say} ${trope.line}`)}`
	if (query.split(" ").every((word) => said.includes(` ${word}`))) return true
	// "redherring": the name from one of its words on, without the spaces.
	const squashed = query.replace(/ /g, "")
	const name = norm(trope.label).split(" ")
	return squashed.length >= 4 && name.some((_, i) => name.slice(i).join("").startsWith(squashed))
}
