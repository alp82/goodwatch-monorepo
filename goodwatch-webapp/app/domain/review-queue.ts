// The order of Review more: the member's scored titles that have no review yet. Pure; the page keeps the choice.
import { type ScoredTitle, gapOf, sortName } from "./my-scores.ts"

export const QUEUE_SORTS = [
	{ key: "rated", label: "Last scored" },
	{ key: "rated-oldest", label: "Scored longest ago" },
	{ key: "watched", label: "Last watched" },
	{ key: "score", label: "My highest score" },
	{ key: "score-lowest", label: "My lowest score" },
	{ key: "gap-more", label: "Liked more than GoodWatch" },
	{ key: "gap-less", label: "Liked less than GoodWatch" },
	{ key: "gw", label: "GoodWatch score" },
	{ key: "popular", label: "Popular" },
	{ key: "newest", label: "Newest release" },
	{ key: "oldest", label: "Oldest release" },
	{ key: "title", label: "Title A–Z" },
	{ key: "shuffle", label: "Shuffle" },
] as const
export type QueueSort = (typeof QUEUE_SORTS)[number]["key"]

type Value = number | string | null | undefined
const released = (t: ScoredTitle) => t.released ?? (t.release_year ? `${t.release_year}` : null)
const gap = (t: ScoredTitle) => gapOf(t, t.score)

const ORDER: Record<
	Exclude<QueueSort, "shuffle">,
	[value: (t: ScoredTitle) => Value, sign: 1 | -1]
> = {
	rated: [(t) => t.ratedAt, -1],
	"rated-oldest": [(t) => t.ratedAt, 1],
	watched: [(t) => t.watchedAt, -1],
	score: [(t) => t.score, -1],
	"score-lowest": [(t) => t.score, 1],
	"gap-more": [gap, -1],
	"gap-less": [gap, 1],
	gw: [(t) => t.gw, -1],
	popular: [(t) => t.popularity, -1],
	newest: [released, -1],
	oldest: [released, 1],
	title: [(t) => sortName(t.title), 1],
}

/** A number for a title that only changes with the seed. */
function draw(key: string, seed: number) {
	let h = Math.imul(seed + 1, 0x9e3779b1)
	for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 0x5bd1e995) ^ (h >>> 13)
	h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
	return (h ^ (h >>> 16)) >>> 0
}

/** The titles in the sort's order. A title without the value goes last; ties go to the last scored. */
export function sortQueue<T extends ScoredTitle>(
	titles: readonly T[],
	by: QueueSort,
	seed = 0,
): T[] {
	const [value, sign] =
		by === "shuffle" ? ([(t: ScoredTitle) => draw(t.key, seed), 1] as const) : ORDER[by]
	const compare = (x: Value, y: Value) =>
		typeof x === "string" && typeof y === "string"
			? x.localeCompare(y, "en")
			: Number(x) - Number(y)
	return titles
		.map((t) => ({ t, v: value(t) }))
		.sort((a, b) => {
			if ((a.v == null) !== (b.v == null)) return a.v == null ? 1 : -1
			return (
				(a.v == null ? 0 : compare(a.v, b.v) * sign) ||
				(b.t.ratedAt ?? "").localeCompare(a.t.ratedAt ?? "") ||
				a.t.key.localeCompare(b.t.key)
			)
		})
		.map(({ t }) => t)
}
