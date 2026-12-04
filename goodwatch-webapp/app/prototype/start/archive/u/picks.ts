// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant u, "Tap what you loved": the picks' places.
// The panel under a guest's results has as many places as the results have columns (model.ts `picksFor`). Every loved
// title brings its own picks, read one loved title at a time (variants p and t found: two unrelated loved titles
// averaged bring gentle dramedies nobody asked for; each on its own brings what it should), and they take turns in
// the places. A change happens in place: a pick that still holds stays exactly where it is, a new loved title takes
// every n-th place from the first, and what leaves is replaced where it stood. (Variant t's `arrange`, without its
// popular titles: here the places are empty until something is loved.)
import { type RecKey, type RecTitle, type SparkTitle, recKey } from "~/prototype/start/kit"

/** A pick in its place: the title with its match, and the loved title that brought it. */
export type Pick = { title: RecTitle; from: RecKey }
export type Slots = readonly (Pick | null)[]

export const NO_SLOTS: Slots = []

const sameSlots = (a: Slots, b: Slots) =>
	a.length === b.length && a.every((slot, i) => slot?.from === b[i]?.from && slot?.title === b[i]?.title)

/**
 * The places after a tap, a read, a roll (`blocked`: what the results show now) or a new width (`count`).
 * - Nothing loved: every place is empty.
 * - Loved, but none of their picks read yet: what is on show stays (the row is never emptied between two taps).
 * - Else: a pick leaves its place when its loved title is gone, when it stands among the results now, or when its
 *   loved title's list no longer holds it. A loved title with no place yet takes every n-th place from the first (n
 *   loved titles), each from whoever holds the most. Empty places go to the loved title that holds the fewest, from
 *   the left.
 * Returns `prev` itself when nothing changed.
 */
export function arrange(
	prev: Slots,
	count: number,
	/** Oldest first. */
	loved: readonly RecKey[],
	/** A loved title's picks, the best first. */
	lists: ReadonlyMap<RecKey, readonly RecTitle[]>,
	blocked: ReadonlySet<RecKey>,
): Slots {
	const slots: (Pick | null)[] = Array.from({ length: count }, (_, i) => prev[i] ?? null)
	const done = () => (sameSlots(prev, slots) ? prev : slots)
	if (!loved.length) {
		slots.fill(null)
		return done()
	}
	const active = loved.filter((key) => lists.has(key))
	if (!active.length) return done()

	const used = () => new Set(slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])))
	const out = (title: SparkTitle) => blocked.has(recKey(title)) || loved.includes(recKey(title))
	const holds = (from: RecKey, title: SparkTitle) =>
		lists.get(from)?.some((pick) => recKey(pick) === recKey(title)) ?? false
	for (let i = 0; i < count; i++) {
		const slot = slots[i]
		if (slot && (!active.includes(slot.from) || out(slot.title) || !holds(slot.from, slot.title))) slots[i] = null
	}
	const on = used()
	const next = (from: RecKey) => lists.get(from)?.find((title) => !on.has(recKey(title)) && !out(title)) ?? null
	const held = (from: RecKey) => slots.filter((slot) => slot?.from === from).length
	const put = (i: number, from: RecKey) => {
		const title = next(from)
		if (!title) return false
		slots[i] = { title, from }
		on.add(recKey(title))
		return true
	}

	for (const from of active) {
		if (held(from) > 0 || !next(from)) continue
		const share = Math.max(1, Math.floor(count / active.length))
		const claimed: number[] = []
		for (let k = 0; k < share; k++) {
			const want = k * active.length
			const most = Math.max(0, ...active.filter((key) => key !== from).map(held))
			let best = -1
			for (let i = 0; i < count; i++) {
				if (claimed.includes(i)) continue
				const slot = slots[i]
				// An empty place, or one of whoever holds the most (never a loved title's last one).
				if (slot && (held(slot.from) !== most || most < 2)) continue
				if (best < 0 || Math.abs(i - want) < Math.abs(best - want)) best = i
			}
			if (best < 0) break
			const gone = slots[best]
			if (gone) on.delete(recKey(gone.title))
			slots[best] = null
			claimed.push(best)
		}
		for (const i of claimed.sort((a, b) => a - b)) put(i, from)
	}

	for (let i = 0; i < count; i++) {
		if (slots[i]) continue
		const order = [...active].sort((a, b) => held(a) - held(b) || active.indexOf(b) - active.indexOf(a))
		for (const from of order) if (put(i, from)) break
	}
	return done()
}
