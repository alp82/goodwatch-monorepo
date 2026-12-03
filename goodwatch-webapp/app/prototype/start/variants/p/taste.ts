// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant p, "One tap": the showcase's pure parts.
// - The row of "Loved one of these?": one famous title from each of fourteen lanes (favorites.ts), then, further
//   along "Others", the page's own Top 10s and today's shelf. Nothing that stands in the results above is dealt.
// - The answer: twelve places. Every loved title brings its own picks (one read each: a single loved title answers
//   sharply, two unrelated ones averaged answer blandly). A new loved title takes every other place, starting with
//   the first; the picks in the places it leaves alone stay exactly where they are.
import { type RecKey, type RecTitle, type SparkTitle, type StartVariantProps, recKey } from "~/prototype/start/kit"
import { titlePath } from "~/utils/helpers"
import { LANES, LANE_DEALS } from "./favorites"

/** The answer's places. A wide screen shows the first four to seven as one row; a phone swipes through all. */
export const SLOTS = 12
/** The taste so far holds this many loved titles; one more lets the oldest go. */
export const MAX_LOVED = 6
/** A loved title's picks are read twice: the few best known (they lead), and enough to fill every place. */
export const CORE = 9
export const READ = 20

// ---------------------------------------------------------------------------------------------------------
// The row to tap

type PageTitle = StartVariantProps["titles"][number]

const asSpark = (title: PageTitle): SparkTitle => ({
	media_type: title.media_type,
	tmdb_id: title.tmdb_id,
	title: title.title,
	release_year: title.release_year ?? 0,
	poster_path: title.poster_path ?? "",
	backdrop_path: null,
	score: title.goodwatch_overall_score_normalized_percent ?? null,
	href: titlePath(title.media_type, title.tmdb_id, title.title),
})

const CURATED = new Set(LANES.flatMap((lane) => lane.map(recKey)))

/**
 * The page's own rows, after the lanes: the two Top 10s taking turns, then today's shelf. Without the titles the
 * lanes hold already. A row needs eight titles to count.
 */
export function pageRows(
	titles: StartVariantProps["titles"],
	browse: StartVariantProps["browse"],
): SparkTitle[][] {
	const seen = new Set(CURATED)
	const fresh = (list: readonly PageTitle[]) =>
		list.filter((title) => {
			const key = recKey(title)
			if (!title.poster_path || seen.has(key)) return false
			seen.add(key)
			return true
		})
	const tops: PageTitle[] = []
	for (let i = 0; i < Math.max(browse.top.movie.length, browse.top.show.length); i++) {
		if (browse.top.movie[i]) tops.push(browse.top.movie[i])
		if (browse.top.show[i]) tops.push(browse.top.show[i])
	}
	return [fresh(tops), fresh(titles)].filter((row) => row.length >= 8).map((row) => row.slice(0, 14).map(asSpark))
}

/**
 * The row of deal `deal`: one title from every lane (the `deal`-th of those that aren't `blocked`), or one
 * of the page's own rows. The same deal and the same blocked titles always give the same row (the server's too).
 */
export function dealRow(
	deal: number,
	own: readonly (readonly SparkTitle[])[],
	blocked: ReadonlySet<RecKey>,
): SparkTitle[] {
	const at = deal % (LANE_DEALS + own.length)
	if (at >= LANE_DEALS) return own[at - LANE_DEALS].filter((title) => !blocked.has(recKey(title)))
	return LANES.flatMap((lane) => {
		const free = lane.filter((title) => !blocked.has(recKey(title)))
		return free.length ? [free[at % free.length]] : []
	})
}

// ---------------------------------------------------------------------------------------------------------
// The answer's places

/** A pick in its place: the title, and the loved title that brought it. */
export type Pick = { title: RecTitle; from: RecKey }
export type Slots = readonly (Pick | null)[]

export const NO_SLOTS: Slots = Array.from({ length: SLOTS }, () => null)

const sameSlots = (a: Slots, b: Slots) =>
	a.length === b.length && a.every((slot, i) => slot?.from === b[i]?.from && slot?.title === b[i]?.title)

/**
 * The places after a change of the loved titles (oldest first), of what has been read for them, or of what stands
 * elsewhere on the screen (`blocked`).
 * 1. A pick whose loved title is gone, or that now stands elsewhere, leaves its place.
 * 2. A loved title with no place yet claims its share: every n-th place from the first (n loved titles), each taken
 *    from whoever holds the most. So the newest leads the row and the others keep what they have, where it is.
 * 3. Empty places go to the loved title that holds the fewest.
 * Returns `prev` itself when nothing changed.
 */
export function arrange(
	prev: Slots,
	loved: readonly RecKey[],
	lists: ReadonlyMap<RecKey, readonly RecTitle[]>,
	blocked: ReadonlySet<RecKey>,
): Slots {
	const slots: (Pick | null)[] = Array.from({ length: SLOTS }, (_, i) => prev[i] ?? null)
	const active = loved.filter((key) => lists.has(key))
	const out = (title: SparkTitle) => blocked.has(recKey(title)) || loved.includes(recKey(title))

	for (let i = 0; i < SLOTS; i++) {
		const slot = slots[i]
		if (slot && (!active.includes(slot.from) || out(slot.title))) slots[i] = null
	}
	const used = new Set(slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])))
	const next = (from: RecKey) => lists.get(from)?.find((title) => !used.has(recKey(title)) && !out(title)) ?? null
	const held = (from: RecKey) => slots.filter((slot) => slot?.from === from).length
	const put = (i: number, from: RecKey) => {
		const title = next(from)
		if (!title) return false
		slots[i] = { title, from }
		used.add(recKey(title))
		return true
	}

	for (const from of active) {
		if (held(from) > 0 || !next(from)) continue
		const share = Math.max(1, Math.floor(SLOTS / active.length))
		const claimed: number[] = []
		for (let k = 0; k < share; k++) {
			const want = k * active.length
			const most = Math.max(0, ...active.filter((key) => key !== from).map(held))
			let best = -1
			for (let i = 0; i < SLOTS; i++) {
				if (claimed.includes(i)) continue
				const slot = slots[i]
				// An empty place, or one of whoever holds the most (never a loved title's last one).
				if (slot && (held(slot.from) !== most || most < 2)) continue
				if (best < 0 || Math.abs(i - want) < Math.abs(best - want)) best = i
			}
			if (best < 0) break
			const gone = slots[best]
			if (gone) used.delete(recKey(gone.title))
			slots[best] = null
			claimed.push(best)
		}
		for (const i of claimed.sort((a, b) => a - b)) put(i, from)
	}

	for (let i = 0; i < SLOTS; i++) {
		if (slots[i]) continue
		const order = [...active].sort((a, b) => held(a) - held(b) || active.indexOf(b) - active.indexOf(a))
		for (const from of order) if (put(i, from)) break
	}
	return sameSlots(prev, slots) ? prev : slots
}

/**
 * The places for one blended answer (`?recs=blend`, to compare): the picks that are still in the answer stay where
 * they are, and the new ones take the places that came free, best first.
 */
export function arrangeBlend(
	prev: Slots,
	loved: readonly RecKey[],
	answer: readonly RecTitle[],
	blocked: ReadonlySet<RecKey>,
): Slots {
	const top = answer.filter((title) => !blocked.has(recKey(title)) && !loved.includes(recKey(title))).slice(0, SLOTS)
	const keys = new Set(top.map(recKey))
	const slots: (Pick | null)[] = Array.from({ length: SLOTS }, (_, i) => {
		const slot = prev[i] ?? null
		return slot && keys.has(recKey(slot.title)) ? slot : null
	})
	const used = new Set(slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])))
	const rest = top.filter((title) => !used.has(recKey(title)))
	for (let i = 0; i < SLOTS; i++) {
		if (slots[i]) continue
		const title = rest.shift()
		if (!title) break
		slots[i] = { title, from: title.becauseKey }
	}
	return sameSlots(prev, slots) ? prev : slots
}

// ---------------------------------------------------------------------------------------------------------
// Words

/** A title as a heading says it: a long one without its subtitle ("The Lord of the Rings"). */
export function shortTitle(title: string): string {
	if (title.length <= 26) return title
	const cut = title.split(/: | - /)[0]
	return cut.length >= 4 ? cut : title
}

/**
 * "Because you loved Arrival", "Because you loved Arrival and Parasite", then "Your taste so far". `narrow` is what
 * a phone says when two names are too long for its two lines (their posters stand beside the words).
 */
export function headingOf(loved: readonly SparkTitle[]): { wide: string; narrow: string } {
	const names = loved.map((title) => shortTitle(title.title))
	if (names.length === 0) return { wide: "Your picks", narrow: "Your picks" }
	if (names.length === 1) {
		const one = `Because you loved ${names[0]}`
		return { wide: one, narrow: one }
	}
	if (names.length === 2) {
		const two = `Because you loved ${names[0]} and ${names[1]}`
		return { wide: two, narrow: names[0].length + names[1].length > 24 ? "Because you loved these two" : two }
	}
	return { wide: "Your taste so far", narrow: "Your taste so far" }
}
