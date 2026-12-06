// Which recommendations stand in the row, in what order. Pure.
//
// Every loved title brings its own recommendations, read one loved title at a time (two unrelated loved titles
// blended bring neither's), and they take turns for the places. Of a loved title's recommendations the ones that have
// the most of the taste's traits themselves go first, and the row stands in that order, the most shared first. With
// every loved title the row is ranked again: a recommendation that stays moves to its new place.
import { type RollTitle, type TitleRef, titleRef } from "../../../domain/start-roll/roll.ts"

/** A recommendation: the title, the loved title that brought it, and the taste's traits it has itself. */
export type Recommendation = { title: RollTitle; from: TitleRef; shared: string[] }
export type Ranked = readonly Recommendation[]

export const NO_RECOMMENDATIONS: Ranked = []

const same = (a: Ranked, b: Ranked) =>
	a.length === b.length &&
	a.every(
		(rec, i) =>
			rec.title === b[i].title &&
			rec.from === b[i].from &&
			rec.shared.join() === b[i].shared.join(),
	)

/** A place in the row before, for a title that was not in it. */
const NOT_SHOWN = 99

/**
 * The recommendations after a tap, a read, a roll (`blocked`: what the results show now) or a new `count`.
 * - Nothing loved: none.
 * - Loved, but none of their recommendations read yet: what is on show stays (the row is never emptied between two
 *   taps).
 * - Else the loved titles take turns, the newest first, each giving its next best recommendation: the one that shares
 *   the most traits, where one already on show counts as sharing one more (so the row stays calm: a recommendation
 *   only gives way to one that is clearly closer to the taste), then its list's own order. Never a title of the
 *   results, a loved title or a movie in one of their series, never one twice.
 * - The row's order: the most shared traits first, then what stood further left before, then the closer one in its
 *   loved title's list (of two equally close, the newer loved title's first: the order they were chosen in).
 * Returns `prev` itself when nothing changed.
 */
export function rank(
	prev: Ranked,
	count: number,
	/** Oldest first. */
	loved: readonly TitleRef[],
	/** A loved title's recommendations, the closest first. */
	lists: ReadonlyMap<TitleRef, readonly RollTitle[]>,
	blocked: ReadonlySet<TitleRef>,
	/** The taste's traits a title has itself. */
	sharedOf: (ref: TitleRef) => string[],
	movieSeriesOf: (ref: TitleRef) => number | undefined = () => undefined,
): Ranked {
	const done = (next: Ranked) => (same(prev, next) ? prev : next)
	if (!loved.length) return done(NO_RECOMMENDATIONS)
	const active = loved.filter((ref) => lists.has(ref))
	if (!active.length) return prev
	const lovedSeries = new Set(loved.map(movieSeriesOf))
	lovedSeries.delete(undefined)

	const was = new Map(prev.map((rec, i) => [titleRef(rec.title), i]))
	const queues = [...active].reverse().map((from) =>
		(lists.get(from) ?? [])
			.flatMap((title, order) => {
				const ref = titleRef(title)
				if (blocked.has(ref) || loved.includes(ref) || lovedSeries.has(movieSeriesOf(ref)))
					return []
				return [{ title, from, shared: sharedOf(ref), order, ref }]
			})
			.sort(
				(a, b) =>
					b.shared.length + Number(was.has(b.ref)) - (a.shared.length + Number(was.has(a.ref))) ||
					Number(was.has(b.ref)) - Number(was.has(a.ref)) ||
					a.order - b.order,
			),
	)
	const taken = new Set<TitleRef>()
	const chosen: (Recommendation & { ref: TitleRef; order: number })[] = []
	for (let more = true; more && chosen.length < count;) {
		more = false
		for (const queue of queues) {
			if (chosen.length >= count) break
			let next = queue.shift()
			while (next && taken.has(next.ref)) next = queue.shift()
			if (!next) continue
			taken.add(next.ref)
			chosen.push(next)
			more = true
		}
	}
	chosen.sort(
		(a, b) =>
			b.shared.length - a.shared.length ||
			(was.get(a.ref) ?? NOT_SHOWN) - (was.get(b.ref) ?? NOT_SHOWN) ||
			a.order - b.order,
	)
	return done(chosen.map(({ title, from, shared }) => ({ title, from, shared })))
}
