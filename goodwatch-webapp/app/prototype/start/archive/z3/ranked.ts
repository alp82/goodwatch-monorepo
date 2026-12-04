// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3 (from variants y and y1): which recommendations stand, in what
// order. Pure.
// Every loved title brings its own recommendations, read one loved title at a time (variants p and t found: two unrelated loved
// titles averaged bring gentle dramedies nobody asked for; each on its own brings what it should), and they take
// turns for the places (variant u's interleaving). What this variant adds is the sharpening: of a loved title's recommendations
// the ones that have the most of the learned qualities themselves go first, and the row stands in that order, the
// most shared first. So with every loved title the row is ranked again: a recommendation that stays moves to its new place, and
// the threads into it say which traits of the read it has.
import { type RecKey, type RecTitle, recKey } from "~/prototype/start/kit"

/** A recommendation: the title, the loved title that brought it, and the traits of the read it has itself. */
export type Rec = { title: RecTitle; from: RecKey; shared: string[] }
export type Ranked = readonly Rec[]

export const NO_RECS: Ranked = []

const same = (a: Ranked, b: Ranked) =>
	a.length === b.length &&
	a.every(
		(pick, i) => pick.title === b[i].title && pick.from === b[i].from && pick.shared.join() === b[i].shared.join(),
	)

/**
 * The recommendations after a tap, a read, a roll (`blocked`: what the results show now) or a new width (`count`), best first.
 * - Nothing loved: none.
 * - Loved, but none of their recommendations read yet: what is on show stays (the row is never emptied between two taps).
 * - Else the loved titles take turns, the newest first, each giving its next best recommendation: the one that shares the most
 *   learned qualities, where a recommendation already on show counts as sharing one more (so the row stays calm: a recommendation only
 *   gives way to one that is clearly closer to the taste), then its own order. Never a title of the results above or
 *   a loved one, never one twice.
 * - The row's order: the most shared traits first, then what stood further left before, then the read's own order.
 * Returns `prev` itself when nothing changed.
 */
export function rank(
	prev: Ranked,
	count: number,
	/** Oldest first. */
	loved: readonly RecKey[],
	/** A loved title's recommendations, the best first. */
	lists: ReadonlyMap<RecKey, readonly RecTitle[]>,
	blocked: ReadonlySet<RecKey>,
	/** The learned qualities a title has itself. */
	sharedOf: (key: RecKey) => string[],
): Ranked {
	const done = (next: Ranked) => (same(prev, next) ? prev : next)
	if (!loved.length) return done(NO_RECS)
	const active = loved.filter((key) => lists.has(key))
	if (!active.length) return prev

	const was = new Map(prev.map((pick, i) => [recKey(pick.title), i]))
	const queues = [...active].reverse().map((from) =>
		(lists.get(from) ?? [])
			.flatMap((title, order) => {
				const key = recKey(title)
				if (blocked.has(key) || loved.includes(key)) return []
				return [{ title, from, shared: sharedOf(key), order, key }]
			})
			.sort(
				(a, b) =>
					b.shared.length + Number(was.has(b.key)) - (a.shared.length + Number(was.has(a.key))) ||
					Number(was.has(b.key)) - Number(was.has(a.key)) ||
					a.order - b.order,
			),
	)
	const taken = new Set<RecKey>()
	const chosen: (Rec & { key: RecKey })[] = []
	for (let more = true; more && chosen.length < count; ) {
		more = false
		for (const queue of queues) {
			if (chosen.length >= count) break
			let next = queue.shift()
			while (next && taken.has(next.key)) next = queue.shift()
			if (!next) continue
			taken.add(next.key)
			chosen.push({ title: next.title, from: next.from, shared: next.shared, key: next.key })
			more = true
		}
	}
	chosen.sort(
		(a, b) =>
			b.shared.length - a.shared.length ||
			(was.get(a.key) ?? 99) - (was.get(b.key) ?? 99) ||
			b.title.match - a.title.match ||
			a.key.localeCompare(b.key),
	)
	return done(chosen.map(({ title, from, shared }) => ({ title, from, shared })))
}
