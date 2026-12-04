// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant t, "The deck": which card comes next, and what
// the answers so far say. Pure (no React, no reads), so the rules can be run on their own.
//
// The pile is famous titles in lanes (favorites.ts, plus the kit's demo tastes where they add a title).
// 1. It opens with four titles nearly everyone has seen, from four different lanes (by the page's seed, so the
//    server deals the same cards): almost anyone loves one of them.
// 2. Until something is loved it keeps going wide: the best-known title of a lane it hasn't touched.
// 3. Then two cards from the neighbourhood of what was loved (the site's own match of each pile title for one loved
//    title at a time, never for the blend: the newest loved title and the ones before it take turns), then one from
//    far away, in a lane the deck hasn't touched or the visitor hasn't turned down. And again.
// A "Not for me" only counts against when the title is far from everything loved: turning down Interstellar while
// loving Inception says little about taste (variant q's finding), and counted, it sends the picks somewhere odd.
// No card twice; never a title that stands in the results above or among the picks on show (`blocked`).
import { DEMO_TASTES, type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"
import { LANES } from "./favorites"

export type Answer = "loved" | "no" | "unseen"
export type Entry = { key: RecKey; title: SparkTitle; answer: Answer }
export type Card = { key: RecKey; title: SparkTitle; lane: number; rank: number }
export type DealKind = "opening" | "wide" | "near" | "far"

/** A pile title's match for one loved title (50 to 99); undefined while unread, NaN without a fingerprint. */
export type Fit = (loved: RecKey, title: RecKey) => number | undefined

/** From this match on a pile title is the neighbourhood of a loved one. */
export const NEAR = 68
/** Up to this match for every loved title, a pile title is far away: dealt as the far card, and counted when turned down. */
export const FAR = 60
/** After this many loved titles the picture is a good one. */
export const ENOUGH = 3
/** The picks are made from the latest loved titles, this many at most. */
export const MAX_LOVED = 6

// The kit's demo tastes join the lane they belong to (after its four), where the lane doesn't hold them already.
const DEMO_LANE: Record<string, number> = {
	space: 0,
	love: 2,
	prestige: 3,
	ghibli: 4,
	warm: 7,
	laughs: 8,
	twists: 10,
	dread: 11,
	crime: 12,
}

export const POOL: readonly Card[] = (() => {
	const lanes = LANES.map((lane) => [...lane])
	const seen = new Set(lanes.flat().map(recKey))
	for (const taste of DEMO_TASTES) {
		const lane = DEMO_LANE[taste.key]
		if (lane === undefined) continue
		for (const title of taste.loved) {
			if (seen.has(recKey(title))) continue
			seen.add(recKey(title))
			lanes[lane].push(title)
		}
	}
	return lanes.flatMap((lane, i) => lane.map((title, rank) => ({ key: recKey(title), title, lane: i, rank })))
})()

export const POOL_KEYS: readonly RecKey[] = POOL.map((card) => card.key)
const BY_KEY = new Map(POOL.map((card) => [card.key, card]))
export const cardOf = (key: RecKey): Card | null => BY_KEY.get(key) ?? null

/** Four openings: each four titles nearly everyone has seen, from four lanes, with a show among them. */
const OPENINGS: readonly (readonly RecKey[])[] = [
	["movie:27205", "show:1668", "movie:13", "movie:155"], // Inception, Friends, Forrest Gump, The Dark Knight
	["movie:278", "show:1396", "movie:862", "movie:603"], // The Shawshank Redemption, Breaking Bad, Toy Story, The Matrix
	["movie:597", "show:2316", "movie:120", "movie:680"], // Titanic, The Office, The Fellowship of the Ring, Pulp Fiction
	["movie:155", "show:66732", "movie:808", "movie:13"], // The Dark Knight, Stranger Things, Shrek, Forrest Gump
]

/** The lanes by how many people have a favorite in them: the order the deck goes wide in. */
const WIDE: readonly number[] = [7, 5, 0, 1, 4, 2, 3, 9, 12, 6, 8, 10, 11, 13]

/** A whole number for a text: the same text, the same number (the server and the browser agree). */
function hashOf(text: string): number {
	let hash = 2166136261
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i)
		hash = Math.imul(hash, 16777619)
	}
	return hash >>> 0
}

export type Table = {
	/** The answers so far, oldest first. */
	history: readonly Entry[]
	/** The cards on the pile already (the one on top first). */
	queue: readonly Card[]
	/** The results above and the picks on show. */
	blocked: ReadonlySet<RecKey>
	fit: Fit
	seed: string
}

/** The card to put under the pile, or null when every title has been dealt. */
export function nextCard(table: Table): { card: Card; kind: DealKind } | null {
	const out = new Set<RecKey>([...table.history.map((entry) => entry.key), ...table.queue.map((card) => card.key)])
	const free = POOL.filter((card) => !out.has(card.key) && !table.blocked.has(card.key))
	if (!free.length) return null

	const dealt = out.size
	const lanes = [...table.history.map((entry) => cardOf(entry.key)?.lane), ...table.queue.map((card) => card.lane)]
	const touches = (lane: number) => lanes.filter((l) => l === lane).length
	const refused = (lane: number) =>
		table.history.filter((entry) => entry.answer === "no" && cardOf(entry.key)?.lane === lane).length
	const wide = (): Card =>
		[...free].sort(
			(a, b) =>
				touches(a.lane) - touches(b.lane) ||
				refused(a.lane) - refused(b.lane) ||
				a.rank - b.rank ||
				WIDE.indexOf(a.lane) - WIDE.indexOf(b.lane),
		)[0]

	// The loved titles whose neighbourhood has been read, newest first.
	const loved = table.history
		.filter((entry) => entry.answer === "loved" && table.fit(entry.key, entry.key) !== undefined)
		.map((entry) => entry.key)
		.reverse()
		.slice(0, MAX_LOVED)

	if (!loved.length) {
		if (dealt < 4) {
			const opening = OPENINGS[hashOf(`deck:${table.seed}`) % OPENINGS.length]
			const card = free.find((c) => c.key === opening[dealt])
			if (card) return { card, kind: "opening" }
		}
		return { card: wide(), kind: "wide" }
	}

	const closest = (card: Card) => Math.max(...loved.map((key) => table.fit(key, card.key) || 0))
	const far = (): { card: Card; kind: DealKind } => {
		const away = free.filter((card) => closest(card) <= FAR)
		if (!away.length) return { card: wide(), kind: "wide" }
		const card = [...away].sort(
			(a, b) =>
				refused(a.lane) - refused(b.lane) ||
				touches(a.lane) - touches(b.lane) ||
				a.rank - b.rank ||
				closest(a) - closest(b),
		)[0]
		return { card, kind: "far" }
	}
	// Cards dealt since the first loved title: near, near, far, and again.
	const first = table.history.findIndex((entry) => entry.answer === "loved")
	const since = table.history.length - 1 - first + table.queue.length
	if (since > 0 && since % 3 === 0) return far()

	// The loved titles take turns, starting with the newest; the best known of two that fit as well comes first.
	for (let turn = 0; turn < loved.length; turn++) {
		const from = loved[(dealt + turn) % loved.length]
		const near = free
			.map((card) => ({ card, fit: table.fit(from, card.key) || 0 }))
			.filter(({ fit }) => fit >= NEAR)
			.sort((a, b) => b.fit - b.card.rank - (a.fit - a.card.rank))
		if (near.length) return { card: near[0].card, kind: "near" }
	}
	return far()
}

/** The first cards of the pile as the server draws them: nothing is loved yet. */
export function openingCards(seed: string, blocked: ReadonlySet<RecKey>, count: number): Card[] {
	const queue: Card[] = []
	for (let i = 0; i < count; i++) {
		const next = nextCard({ history: [], queue, blocked, fit: () => undefined, seed })
		if (!next) break
		queue.push(next.card)
	}
	return queue
}

/**
 * The titles turned down that count against: far from every loved title (and only once every loved title's
 * neighbourhood has been read). The latest four.
 */
export function againstOf(history: readonly Entry[], fit: Fit): Entry[] {
	const loved = history.filter((entry) => entry.answer === "loved").map((entry) => entry.key)
	if (!loved.length) return []
	return history
		.filter(
			(entry) =>
				entry.answer === "no" &&
				loved.every((key) => {
					const f = fit(key, entry.key)
					return f !== undefined && f <= FAR
				}),
		)
		.slice(-4)
}

// ---------------------------------------------------------------------------------------------------------
// Words

/** A title as a line says it: a long one without its subtitle ("The Lord of the Rings"). */
export function shortTitle(title: string): string {
	if (title.length <= 24) return title
	const cut = title.split(/: | - /)[0]
	return cut.length >= 4 ? cut : title
}

const MORE = ["", "one more", "two more", "three more", "four more", "five more"]

/**
 * What the picks are going on, as a friend would say it: "Because you loved Arrival and Parasite, and not
 * Titanic." The newest loved titles are named; a third and further ones are counted.
 */
export function reasonOf(loved: readonly SparkTitle[], against: readonly SparkTitle[]): string {
	if (!loved.length) return "Popular right now, until you tell us more."
	const names = [...loved].reverse().map((title) => shortTitle(title.title))
	const rest = names.length - 2
	const yes =
		names.length === 1
			? names[0]
			: names.length === 2
				? `${names[0]} and ${names[1]}`
				: `${names[0]}, ${names[1]} and ${MORE[rest] ?? `${rest} more`}`
	const no = [...against].reverse().map((title) => shortTitle(title.title))
	// Two names turned down only where the line stays short.
	const not = !no.length
		? ""
		: no.length > 1 && yes.length + no[0].length + no[1].length < 64
			? `, and not ${no[0]} or ${no[1]}`
			: `, and not ${no[0]}`
	return `Because you loved ${yes}${not}.`
}
