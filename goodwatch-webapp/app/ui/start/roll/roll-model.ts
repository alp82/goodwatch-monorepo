// The start page's roll (docs/implementation/start-page-redesign.md): the pure parts of the page's state, so they
// are tested without React (roll-model.test.ts). The contract with the server is domain/start-roll/roll.ts.
import {
	type Roll,
	type RollTag,
	type RollTagKind,
	tagTokensOf,
} from "../../../domain/start-roll/roll.ts"

/** A grid's shape: its columns per width (roll.css `--roll-n`), and the posters' drawn widths for the file choice. */
export type Layout = {
	/** Widest first; `phone` below the last. */
	columns: [query: string, columns: number][]
	phone: number
	/** The most a row holds. */
	max: number
	sizes: [media: string | null, width: string][]
}

/** A member's grid: 3, 4, 5, 7 and 8 across. */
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

/** A guest's row, a bit bigger than a member's grid: 4 (in two rows), 4, 5, 6 and 7 posters in sight. */
export const GUEST_LAYOUT: Layout = {
	columns: [
		["(min-width: 1280px)", 7],
		["(min-width: 1024px)", 6],
		["(min-width: 768px)", 5],
		["(min-width: 640px)", 4],
	],
	phone: 4,
	max: 7,
	sizes: [
		["(min-width: 1280px)", "162px"],
		["(min-width: 1024px)", "15vw"],
		["(min-width: 768px)", "18vw"],
		["(min-width: 640px)", "22vw"],
		[null, "22vw"],
	],
}

/** A member's list shows this many rows, then the way to its page. */
export const MEMBER_ROWS = 2
/** A phone's results stand as pages of this many posters: four across, two rows. */
export const PHONE_PAGE = 8
export const PHONE_ACROSS = 4
/** The first results of a guest's row are never among the recommendations (later ones are far out of sight). */
export const RESULTS_HELD = 36

// ---------------------------------------------------------------------------------------------------------
// The roll a visit starts on

/**
 * Whether the page's first roll is one this browser arrived on before. A guest's page is stored and its first roll is
 * the same for everyone for half an hour, so any remembered arrival counts; a member's deal is new on every view, so
 * only the roll they arrived on last time does (their own few rolls may lead again, just not twice in a row).
 */
export function arrivedBefore(id: string, arrivals: readonly string[], shared: boolean): boolean {
	return shared ? arrivals.includes(id) : arrivals.at(-1) === id
}

/**
 * The roll a visit moves on to when it arrived on the page's first roll before (`arrivedBefore`): the first of
 * `candidates` (a guest's fresh deal, a member's page deal) it hasn't arrived on, else the first that isn't the one it
 * arrived on last time. Null: it stays on the first roll (it is new to this browser, or there is nothing else).
 */
export function arrivalRoll(
	first: Roll | null,
	candidates: readonly Roll[],
	arrivals: readonly string[],
	shared: boolean,
): Roll | null {
	if (!first || !arrivedBefore(first.id, arrivals, shared)) return null
	const others = candidates.filter((roll) => roll.id !== first.id)
	const last = arrivals.at(-1)
	return (
		others.find((roll) => !arrivedBefore(roll.id, arrivals, shared)) ??
		others.find((roll) => roll.id !== last) ??
		null
	)
}

/** The most arrivals a browser remembers: a few cache periods' deals. */
export const ARRIVALS_KEPT = 40

/** The remembered arrivals with one more, the oldest dropped. */
export const withArrival = (arrived: readonly string[], id: string): string[] =>
	[...arrived.filter((seen) => seen !== id), id].slice(-ARRIVALS_KEPT)

/**
 * What a roll can come from next: the kept tag's rolls while there are any that weren't shown, else the deal's.
 * `lastKept`: a tag is kept and the roll on show is the last one with it, so the next roll lets it go.
 */
export function upcomingRolls(state: {
	/** The deal's ids, in rolling order. */
	queue: readonly string[]
	/** The kept tag's ids, in rolling order; null when no tag is kept. */
	kept: readonly string[] | null
	seen: ReadonlySet<string>
	/** Ids that turned out not to be rolls any more. */
	gone: ReadonlySet<string>
}): { ids: string[]; lastKept: boolean } {
	const fresh = (ids: readonly string[]) =>
		ids.filter((id) => !state.seen.has(id) && !state.gone.has(id))
	const fromKept = state.kept ? fresh(state.kept) : []
	const lastKept = state.kept !== null && fromKept.length === 0
	return {
		ids: state.kept && !lastKept ? fromKept : fresh(state.queue),
		lastKept,
	}
}

export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

/**
 * A list in a new order: a real shuffle of all of it, and never the order it had (with two or more items), so a
 * press on the dice always shows.
 */
export function reshuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
	if (items.length < 2) return [...items]
	for (let tries = 0; tries < 8; tries++) {
		const next = shuffled(items, random)
		if (next.some((item, i) => item !== items[i])) return next
	}
	// A run of unlucky draws: the first goes last.
	return [...items.slice(1), items[0]]
}

// ---------------------------------------------------------------------------------------------------------
// Tags

export const tagKey = (tag: Pick<RollTag, "kind" | "key">) => `${tag.kind}:${tag.key}`

export const sameTag = (a: Pick<RollTag, "kind" | "key">, b: Pick<RollTag, "kind" | "key">) =>
	a.kind === b.kind && a.key === b.key

/** The id token of a roll's tag ("mood-cozy"), or null when the id and the tags don't line up. */
export function tokenOfTag(
	roll: Pick<Roll, "id" | "tags">,
	tag: Pick<RollTag, "kind" | "key">,
): string | null {
	const tokens = tagTokensOf(roll.id)
	if (tokens.length !== roll.tags.length) return null
	const at = roll.tags.findIndex((own) => sameTag(own, tag))
	return at < 0 ? null : tokens[at]
}

/** A tag kept while rolling as the deal asks for it: the roll's kind and the tag's id token ("movies.mood-funny"). */
export function keptTagOf(
	roll: Pick<Roll, "id" | "tags">,
	tag: Pick<RollTag, "kind" | "key">,
): string | null {
	const token = tokenOfTag(roll, tag)
	return token ? `${roll.id.slice(0, roll.id.indexOf("."))}.${token}` : null
}

/** What a tag is called as a kind, for the small label under it. */
export const KIND_NAME: Record<RollTagKind, string> = {
	mood: "Mood",
	theme: "Theme",
	style: "Style",
	trope: "Trope",
	genre: "Genre",
	era: "Era",
	place: "From",
}

/**
 * How large the tags stand, 0 (full size) and up. The tags are the roll's headline, so they start at headline size
 * and step down until the names (and the Add control, for a roll of two) fit ONE line: of a small phone (`phone`),
 * and of a wide screen (`wide`). roll.css `[data-size]` / `[data-wide]` has the same sizes. If even the smallest is
 * too wide, the names give way (an ellipsis) instead of taking a second line.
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
/** A Gabarito letter's width at weight 800, as a share of the font size (measured: 0.46 to 0.5 for tag names). */
const LETTER = 0.5
/** The line a phone and a wide screen have for the tags, and the Add control's width on each, in px. */
const PHONE_LINE = 334
const WIDE_LINE = 940
const PHONE_ADD = 42
const WIDE_ADD = 72

export function tagsSize(
	names: readonly string[],
	withAdd: boolean,
): { phone: number; wide: number } {
	const fit = (
		sizes: readonly { font: number; pad: number; gap?: number }[],
		line: number,
		addWidth: number,
	) => {
		for (let size = 0; size < sizes.length; size++) {
			const { font, pad, gap = 2 } = sizes[size]
			const widths = [
				...names.map((name) => name.length * font * LETTER + pad),
				...(withAdd ? [addWidth] : []),
			]
			const used = widths.reduce((sum, width) => sum + width, 0) + (widths.length - 1) * gap
			if (used <= line) return size
		}
		return sizes.length - 1
	}
	return {
		phone: fit(PHONE_SIZES, PHONE_LINE, PHONE_ADD),
		wide: fit(WIDE_SIZES, WIDE_LINE, WIDE_ADD),
	}
}

// ---------------------------------------------------------------------------------------------------------
// The die

/** A face from 1 to 6 for a roll: the same roll always shows the same face (the server's HTML included). */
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
// Paging a row of posters by one full view

/**
 * Where a phone's grid of results scrolls to: its pages are each one view wide, so a step is one view.
 * `scrollLeft` and `view` in px.
 */
export const gridPageTarget = (scrollLeft: number, view: number, dir: 1 | -1) =>
	Math.max(0, (Math.round(scrollLeft / view) + dir) * view)

/**
 * Where a rail scrolls to: by as many columns as stand whole in sight, forward and back alike, so "Back" shows
 * exactly what "More" left. `stride` is a card's width and the gap after it, `view` the rail's width without its
 * padding, all in px.
 */
export function railPageTarget(
	scrollLeft: number,
	view: number,
	stride: number,
	cardWidth: number,
	dir: 1 | -1,
): number {
	const gap = stride - cardWidth
	const columns = Math.max(1, Math.floor((view + gap + 1) / stride))
	const at = Math.round(scrollLeft / stride)
	return Math.max(0, (at + dir * columns) * stride)
}
