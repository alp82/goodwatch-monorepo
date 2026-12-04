// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r4 (from y1): the recommendations' state.
// Every loved title is read by itself (the kit's recommendations read, `fetchRecs({ loved: [that one] })`: free and
// read-only), with the facts of what it brings (the kit's store), kept for the page's life, and can be read ahead (a pointer
// resting on a poster), so a tap is answered at once. The row is ranked by ranked.ts: what is on show stays until the
// new recommendations are there.
import { useEffect, useMemo, useRef, useState } from "react"
import {
	type RecKey,
	type RecTitle,
	type SparkTitle,
	TASTE_FACTS,
	ensureTasteFacts,
	fetchRecs,
	recKey,
	traitsOf,
} from "~/prototype/start/kit"
import { loadPosters } from "./model"
import { NO_RECS, type Ranked, rank } from "./ranked"
import type { Taste } from "./useTaste"

/** A loved title's recommendations are read twice: the few best known (they lead), and enough to choose the sharpest from. */
const CORE = 9
const READ = 24

const known = new Map<RecKey, readonly RecTitle[]>()
const asking = new Map<RecKey, Promise<readonly RecTitle[]>>()

/** A read that failed is tried once more after a moment (the shared harness answers 500 now and then). */
const twice = <T>(read: () => Promise<T>): Promise<T> =>
	read().catch(() => new Promise<T>((resolve, reject) => setTimeout(() => read().then(resolve, reject), 500)))

/** The recommendations for one loved title; asked once, however often it is called. */
function readRecs(key: RecKey): Promise<readonly RecTitle[]> {
	const had = known.get(key)
	if (had) return Promise.resolve(had)
	let ask = asking.get(key)
	if (!ask) {
		// The read chooses its `count` best by fit and by how well known they are, then answers them best match first:
		// a short answer is the well-known one, a long one puts little-known close fits in front. So the short one
		// leads, and the long one only adds what stands behind it.
		ask = twice(() => Promise.all([fetchRecs({ loved: [key], count: CORE }), fetchRecs({ loved: [key], count: READ })]))
			.then(async ([core, more]) => {
				const led = new Set(core.titles.map(recKey))
				const titles = [...core.titles, ...more.titles.filter((title) => !led.has(recKey(title)))]
				// What each recommendation is like (so the row can be ranked by what it shares), and the first posters (0.6 s at
				// most), before the recommendations are shown.
				await Promise.all([
					ensureTasteFacts([key, ...titles.map(recKey)]).catch(() => {}),
					loadPosters(titles.slice(0, 6), 600),
				])
				known.set(key, titles)
				return titles
			})
			.finally(() => asking.delete(key))
		asking.set(key, ask)
	}
	return ask
}

/** Reads a title's recommendations ahead of the tap that asks for them. */
export function warmRecs(title: Pick<SparkTitle, "media_type" | "tmdb_id">): void {
	readRecs(recKey(title)).catch(() => {})
}

export interface RankedRecs {
	/** The recommendations, the sharpest first. */
	ranked: Ranked
	/** A loved title's recommendations are still on their way. */
	loading: boolean
	failed: boolean
	retry: () => void
}

const NO_KEYS: readonly RecKey[] = []

export function useRanked(
	/** Oldest first. */
	loved: readonly SparkTitle[],
	/** What the results show: never a recommendation. */
	blocked: ReadonlySet<RecKey>,
	/** How many places the panel has at this width. */
	count: number,
	/** The taste (the kit's read): the row is ranked by which of its traits a recommendation has itself. */
	taste: Taste,
): RankedRecs {
	const lovedKey = loved.map(recKey).join(",")
	const keys = useMemo(() => (lovedKey ? (lovedKey.split(",") as RecKey[]) : NO_KEYS), [lovedKey])
	const [lists, setLists] = useState<ReadonlyMap<RecKey, readonly RecTitle[]>>(() => new Map(known))
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)
	const [ranked, setRanked] = useState<Ranked>(NO_RECS)

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again after a failure
	useEffect(() => {
		let live = true
		for (const key of keys) {
			if (lists.has(key)) continue
			readRecs(key)
				.then((titles) => {
					if (!live) return
					setLists((was) => (was.has(key) ? was : new Map(was).set(key, titles)))
					setFailed((was) => (was === lovedKey ? null : was))
				})
				.catch((error) => {
					if (!live) return
					console.error("Start prototype (r4): reading recommendations failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [keys, lovedKey, tries])

	const waiting = keys.some((key) => !lists.has(key))
	const broke = failed === lovedKey && waiting
	// The row is ranked once per tap: when the newly loved title's recommendations and the read of the taste with it are both
	// there (or its recommendations couldn't be read: then by what is there).
	const { read, reading } = taste
	const settled = !reading && (!waiting || broke)
	// Facts arrive for other titles too (a pointer resting on a poster reads its recommendations ahead); the row must
	// not be ranked again for that: a ranking leans on the row before it, so a second one for the same taste could
	// move cards nobody asked to move. So: by what the read says (its traits), not by the object that says it.
	const readIs = read.traits.map((trait) => trait.key).join(",")
	const latest = useRef(read)
	latest.current = read
	// biome-ignore lint/correctness/useExhaustiveDependencies: `readIs` is what the read says
	useEffect(() => {
		if (!settled) return
		const taste = latest.current
		setRanked((was) => rank(was, count, keys, lists, blocked, (key) => traitsOf(taste, TASTE_FACTS, key)))
	}, [count, keys, lists, blocked, readIs, settled])

	return {
		ranked,
		loading: waiting && !broke,
		failed: broke,
		retry: () => setTries((n) => n + 1),
	}
}
