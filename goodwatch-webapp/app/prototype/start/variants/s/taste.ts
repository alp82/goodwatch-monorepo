// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant s, "Try on a taste": the showcase's pure parts.
// - The three: each place holds a loved title (a demo taste's, or one the visitor put there) or is empty.
// - The picks: nine places. A demo taste that is whole answers as one (its three blended read well: they belong
//   together). Any other three are read title by title and take turns (a visitor's own mix blended is bland: Inception,
//   Friends and Titanic average out to Spider-Man 2 and Toy Story 4; each on its own brings Booksmart, The Godfather
//   Part II, Coraline). A pick stays in its place for as long as anything loved would still pick it.
// - The famous titles to fill the three with: two from each of fourteen lanes, each keeping its place.
import { DEMO_TASTES, type DemoTaste, type RecKey, type RecTitle, type SparkTitle, recKey } from "~/prototype/start/kit"
import { DEMO_PICKS } from "./demo-picks"
import { LANES } from "./favorites"

// ---------------------------------------------------------------------------------------------------------
// The three

/** One of the three: a loved title, and whether the visitor put it there (the rest are a demo taste's). */
export type Entry = { title: SparkTitle; own: boolean }
export type Trio = readonly [Entry | null, Entry | null, Entry | null]

export const EMPTY_TRIO: Trio = [null, null, null]

export const trioOf = (taste: DemoTaste): Trio => {
	const [a, b, c] = taste.loved
	return [
		{ title: a, own: false },
		{ title: b, own: false },
		{ title: c, own: false },
	]
}

export const filledOf = (trio: Trio): Entry[] => trio.flatMap((entry) => (entry ? [entry] : []))

/** The demo taste stands whole, as it was tried on. */
export const isWhole = (trio: Trio, taste: DemoTaste): boolean =>
	trio.every((entry, i) => !!entry && !entry.own && recKey(entry.title) === recKey(taste.loved[i]))

/** A title the visitor loved takes an empty place, else the place of the first title that isn't theirs. */
export function withLoved(trio: Trio, title: SparkTitle): Trio {
	const key = recKey(title)
	if (trio.some((entry) => entry && recKey(entry.title) === key)) return trio
	let at = trio.findIndex((entry) => !entry)
	if (at < 0) at = trio.findIndex((entry) => entry && !entry.own)
	if (at < 0) return trio
	const next = [...trio] as [Entry | null, Entry | null, Entry | null]
	next[at] = { title, own: true }
	return next
}

export function without(trio: Trio, at: number): Trio {
	const next = [...trio] as [Entry | null, Entry | null, Entry | null]
	next[at] = null
	return next
}

/** A small number from a seed: the same on the server and in the browser. */
function hash(text: string): number {
	let h = 2166136261
	for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
	return h >>> 0
}

/** The taste a visitor arrives to: the seed's, or the next one whose three aren't standing in the results above. */
export function firstTaste(seed: string, above: ReadonlySet<RecKey>): DemoTaste {
	const from = hash(seed || "start") % DEMO_TASTES.length
	for (let i = 0; i < DEMO_TASTES.length; i++) {
		const taste = DEMO_TASTES[(from + i) % DEMO_TASTES.length]
		if (!taste.loved.some((title) => above.has(recKey(title)))) return taste
	}
	return DEMO_TASTES[from]
}

// ---------------------------------------------------------------------------------------------------------
// The picks' places

/** The picks' places. A wide screen shows the first four to six beside the three; below 1024 px all swipe by. */
export const SLOTS = 9
/** A loved title's own picks are read twice: the few best known (they lead), and enough to fill every place. */
export const CORE = 9
export const READ = 20

/** A pick in its place, and what brought it: a loved title's key, or a whole demo taste ("demo:space"). */
export type Pick = { title: RecTitle; from: string }
export type Slots = readonly (Pick | null)[]

export const NO_SLOTS: Slots = Array.from({ length: SLOTS }, () => null)

export const demoSource = (taste: DemoTaste) => `demo:${taste.key}`

/** What every demo taste picks, by its source. */
export const DEMO_LISTS: ReadonlyMap<string, readonly RecTitle[]> = new Map(
	DEMO_TASTES.map((taste) => [demoSource(taste), DEMO_PICKS[taste.key] ?? []]),
)

const sameSlots = (a: Slots, b: Slots) =>
	a.length === b.length && a.every((slot, i) => slot?.from === b[i]?.from && slot?.title === b[i]?.title)

/**
 * The places after a change of what is loved (`sources`, oldest first), of what has been read (`lists`), or of what
 * stands elsewhere on the screen (`blocked`: the three themselves, the results above).
 * 1. A pick that now stands elsewhere leaves. A pick whose source is gone stays where another source would pick it
 *    too (it is now that one's), else it leaves. While a source is still being read, everything else stays as it is.
 * 2. A source with no place yet claims its share: every n-th place from the first (n sources), each taken from
 *    whoever holds the most. So a new loved title shows at once, in front, and the others keep what they have.
 * 3. Empty places go to the source that holds the fewest.
 * Returns `prev` itself when nothing changed.
 */
export function arrange(
	prev: Slots,
	sources: readonly string[],
	lists: ReadonlyMap<string, readonly RecTitle[]>,
	blocked: ReadonlySet<RecKey>,
): Slots {
	const slots: (Pick | null)[] = Array.from({ length: SLOTS }, (_, i) => prev[i] ?? null)
	const active = sources.filter((key) => lists.has(key))
	const waiting = active.length < sources.length
	const out = (title: SparkTitle) => blocked.has(recKey(title))
	const inList = (source: string, title: SparkTitle) =>
		lists.get(source)?.find((other) => recKey(other) === recKey(title)) ?? null

	for (let i = 0; i < SLOTS; i++) {
		const slot = slots[i]
		if (!slot) continue
		if (out(slot.title)) slots[i] = null
		else if (!active.includes(slot.from)) {
			const home =
				active.find((key) => key === slot.title.becauseKey && inList(key, slot.title)) ??
				active.find((key) => inList(key, slot.title))
			const title = home ? inList(home, slot.title) : null
			if (home && title) slots[i] = { title, from: home }
			else if (!waiting) slots[i] = null
		}
	}
	if (waiting) return sameSlots(prev, slots) ? prev : slots

	const used = new Set(slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])))
	const next = (from: string) => lists.get(from)?.find((title) => !used.has(recKey(title)) && !out(title)) ?? null
	const held = (from: string) => slots.filter((slot) => slot?.from === from).length
	const put = (i: number, from: string) => {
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
				// An empty place, or one of whoever holds the most (never a source's last one).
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

// ---------------------------------------------------------------------------------------------------------
// The famous titles

const LANE_COUNT = LANES.length
/** The row's places: two from every lane, lane after lane. */
export const ROW = LANE_COUNT * 2

export type Row = readonly (SparkTitle | null)[]

/**
 * The row after a change of what stands elsewhere on the screen (`blocked`: the three, the picks, the results
 * above). A title keeps its place while it is free; a place whose title was taken gets the next free one of its
 * lane, or closes. Returns `prev` itself when nothing changed.
 */
export function dealRow(prev: Row | null, blocked: ReadonlySet<RecKey>): Row {
	const row: (SparkTitle | null)[] = Array.from({ length: ROW }, (_, i) => prev?.[i] ?? null)
	for (let i = 0; i < ROW; i++) {
		const title = row[i]
		if (title && blocked.has(recKey(title))) row[i] = null
	}
	const used = new Set(row.flatMap((title) => (title ? [recKey(title)] : [])))
	for (let i = 0; i < ROW; i++) {
		if (row[i]) continue
		const free = LANES[i % LANE_COUNT].find((title) => !blocked.has(recKey(title)) && !used.has(recKey(title)))
		if (!free) continue
		row[i] = free
		used.add(recKey(free))
	}
	return prev && row.every((title, i) => title === prev[i]) ? prev : row
}

// ---------------------------------------------------------------------------------------------------------
// Words

/** A title as a heading says it: a long one without its subtitle ("The Lord of the Rings"). */
export function shortTitle(title: string): string {
	if (title.length <= 26) return title
	const cut = title.split(/: | - /)[0]
	return cut.length >= 4 ? cut : title
}

const COUNT = ["none", "this one", "these two", "these three"]

/**
 * The module's heading. A demo taste (or what is left of it, or a mix): "If you loved these three…". All the
 * visitor's own: "Because you loved Heat, Alien and Amélie". `narrow` is what a phone says when the names don't fit
 * its one line (the posters stand right under the words).
 */
export function headingOf(trio: Trio): { wide: string; narrow: string } {
	const filled = filledOf(trio)
	if (filled.length === 0) {
		const ask = "Which three did you love?"
		return { wide: ask, narrow: ask }
	}
	if (filled.some((entry) => !entry.own)) {
		const demo = `If you loved ${COUNT[filled.length]}…`
		return { wide: demo, narrow: demo }
	}
	const names = filled.map((entry) => shortTitle(entry.title.title))
	const said =
		names.length === 1
			? names[0]
			: names.length === 2
				? `${names[0]} and ${names[1]}`
				: `${names[0]}, ${names[1]} and ${names[2]}`
	const plain = `Because you loved ${COUNT[filled.length]}`
	return {
		wide: said.length <= 56 ? `Because you loved ${said}` : plain,
		narrow: said.length <= 16 ? `Because you loved ${said}` : plain,
	}
}

/** Under a pick: the loved title it is close to ("Like Heat"). */
export function likeOf(title: RecTitle): string {
	const name = title.because.replace(/^Because you loved /, "")
	return name ? `Like ${shortTitle(name)}` : ""
}
