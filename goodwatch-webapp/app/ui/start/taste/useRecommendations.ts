// A guest's recommendations on the start page. Every loved title is read by itself (recommendations.ts: what that
// one title brings, the closest first), with the facts of what it brings (taste-facts.ts) and its first posters. A
// title can be read ahead (a pointer resting on its poster), so a tap is answered at once. The row is ranked by
// ranked.ts: what is on show stays until the new recommendations are there.
//
// When a read fails (twice in a row) the row keeps what it has and says so with a way to try again. A loved title
// that brings nothing adds nothing, and is asked once more when the next title is loved.
import { useEffect, useMemo, useRef, useState } from "react"
import { type RollTitle, type TitleRef, titleRef } from "~/domain/start-roll/roll"
import { traitsOf } from "~/domain/taste-read"
import { loadPosters } from "~/ui/start/roll/browser"
import type { SizeRule } from "~/utils/tmdb-image"
import { NO_RECOMMENDATIONS, type Ranked, rank } from "./ranked"
import { createRecommendationReads } from "./recommendations"
import { TASTE_FACTS, ensureTasteFacts } from "./taste-facts"
import type { Taste } from "./useTaste"

/** The recommendations the page holds: a wide screen's row pages through them, a phone's grid by eight. */
export const RECOMMENDATIONS_MOST = 16
/** A recommendation's poster as the page's row draws it, for reading the first ones ahead. */
export const RECOMMENDATION_SIZES: SizeRule[] = [[null, "140px"]]
/** The posters awaited before a loved title's recommendations show, and for how long at most (ms). */
const POSTERS_FIRST = 6
const POSTERS_WAIT_MS = 600

// What each recommendation is like (so the row can be ranked by what it shares), and the first posters, before the
// recommendations are shown.
const reads = createRecommendationReads((ref, titles) =>
	Promise.all([
		ensureTasteFacts([ref, ...titles.map(titleRef)]).catch(() => {}),
		loadPosters(titles.slice(0, POSTERS_FIRST), RECOMMENDATION_SIZES, POSTERS_WAIT_MS),
	]),
)

/** Reads a title's recommendations ahead of the tap that asks for them. */
export function warmRecommendations(title: Pick<RollTitle, "media_type" | "tmdb_id">): void {
	reads.read(titleRef(title)).catch(() => {})
}

export interface RankedRecommendations {
	/** The recommendations, the sharpest first. */
	ranked: Ranked
	/** A loved title's recommendations are still on their way. */
	loading: boolean
	/** A loved title's recommendations couldn't be read. */
	failed: boolean
	retry: () => void
}

const NO_REFS: readonly TitleRef[] = []

export function useRecommendations(
	/** Oldest first. */
	loved: readonly Pick<RollTitle, "media_type" | "tmdb_id">[],
	/** What the results show: never a recommendation. */
	blocked: ReadonlySet<TitleRef>,
	/** The taste: the row is ranked by which of its traits a recommendation has itself. */
	taste: Taste,
): RankedRecommendations {
	const lovedKey = loved.map(titleRef).join(",")
	const refs = useMemo(() => (lovedKey ? lovedKey.split(",") : NO_REFS), [lovedKey])
	const [lists, setLists] = useState<ReadonlyMap<TitleRef, readonly RollTitle[]>>(
		() => new Map(reads.known()),
	)
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)
	const [ranked, setRanked] = useState<Ranked>(NO_RECOMMENDATIONS)
	/** The loved titles as they stood when a title was last asked for. */
	const askedWith = useRef(new Map<TitleRef, string>())

	// One read per loved title; `tries` asks again after a failure.
	useEffect(() => {
		let live = true
		for (const ref of refs) {
			const had = lists.get(ref)
			// Here already; one that brought nothing is asked once more when the loved titles have changed.
			if (had && (had.length > 0 || askedWith.current.get(ref) === lovedKey)) continue
			askedWith.current.set(ref, lovedKey)
			reads
				.read(ref)
				.then((titles) => {
					if (!live) return
					setLists((was) => {
						const before = was.get(ref)
						return before && (before.length > 0 || !titles.length)
							? was
							: new Map(was).set(ref, titles)
					})
					setFailed((was) => (was === lovedKey ? null : was))
				})
				.catch((error) => {
					if (!live) return
					console.error("Start page: reading recommendations failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [refs, lovedKey, lists, tries])

	const waiting = refs.some((ref) => !lists.has(ref))
	const broke = failed === lovedKey && waiting
	// The row is ranked once per tap: when the newly loved title's recommendations and the read of the taste with it
	// are both there (or one of them couldn't be read: then by what is there).
	const { read, reading } = taste
	const settled = (!reading || taste.failed) && (!waiting || broke)
	// Facts arrive for other titles too (a pointer resting on a poster reads its recommendations ahead); the row must
	// not be ranked again for that: a ranking leans on the row before it, so a second one for the same taste could
	// move cards nobody asked to move. So: by what the read says (its traits), not by the object that says it.
	const readIs = read.traits.map((trait) => trait.key).join(",")
	const latest = useRef(read)
	latest.current = read
	useEffect(() => {
		if (!settled) return
		const said = latest.current
		setRanked((was) =>
			rank(
				was,
				RECOMMENDATIONS_MOST,
				refs,
				lists,
				blocked,
				(ref) => traitsOf(said, TASTE_FACTS, ref),
				reads.movieSeriesOf,
			),
		)
	}, [refs, lists, blocked, readIs, settled])

	return {
		ranked,
		loading: waiting && !broke,
		failed: broke,
		retry: () => setTries((n) => n + 1),
	}
}
