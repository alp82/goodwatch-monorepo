// Which recommendations stand in the row, in what order. Pure.
//
// Every loved title brings its own recommendations, read one loved title at a time (two unrelated loved titles
// blended bring neither's), and they take turns for the places. The newest favorite can bring one distinctive
// match into the first three, even when the visitor's broad taste traits haven't changed.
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

// Only consider the closest eight in the original list. Filtering out blocked titles mustn't make a distant
// match count as close. Three cards fit even in the narrowest desktop tray.
const CLOSE_MATCHES = 8
const FIRST_VISIBLE = 3

type Candidate = Recommendation & { ref: TitleRef; order: number }

/** Give the latest favorite's best exclusive match its first turn, so it survives even a short row. */
function leadWithDistinctiveMatch(queues: Candidate[][]): Candidate | undefined {
	const [latest, ...earlier] = queues
	if (!latest.length || !earlier.some((queue) => queue.length)) return
	const known = new Set(earlier.flatMap((queue) => queue.map((candidate) => candidate.ref)))
	const index = latest.findIndex(
		(candidate) => candidate.order < CLOSE_MATCHES && !known.has(candidate.ref),
	)
	if (index < 0) return
	const [match] = latest.splice(index, 1)
	latest.unshift(match)
	return match
}

/**
 * Keep the row while reads are pending. Once ready, take turns newest first, ranking by shared traits.
 * Previous places only break ties. Keep the two leaders when promoting a distinctive match in a full tray.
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
					b.shared.length - a.shared.length ||
					Number(was.has(b.ref)) - Number(was.has(a.ref)) ||
					a.order - b.order,
			),
	)
	const distinctive = active.length === loved.length ? leadWithDistinctiveMatch(queues) : undefined
	const taken = new Set<TitleRef>()
	const chosen: Candidate[] = []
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
	if (distinctive) {
		const position = chosen.indexOf(distinctive)
		if (position >= FIRST_VISIBLE) {
			chosen.splice(position, 1)
			chosen.splice(FIRST_VISIBLE - 1, 0, distinctive)
		}
	}
	return done(chosen.map(({ title, from, shared }) => ({ title, from, shared })))
}
