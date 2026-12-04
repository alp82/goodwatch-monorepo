// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": the recommendations'
// state (variant y's; the code calls a recommendation a "pick", the page never does). Round 6: a recommendation's
// still is loaded ahead of the hero that shows it (stills.ts), and a poor or missing one steps back among its equals.
// Every loved title is read by itself (the kit's recommendations read, `fetchRecs({ loved: [that one] })`: free and
// read-only), with the facts of what it brings (facts.ts), kept for the page's life, and can be read ahead (a pointer
// resting on a poster), so a tap is answered at once. The row is ranked by picks.ts: what is on show stays until the
// new picks are there.
import { useEffect, useMemo, useState } from "react"
import { type RecKey, type RecTitle, type SparkTitle, fetchRecs, recKey } from "~/prototype/start/kit"
import { FACTS, ensureFacts, useFactsVersion } from "./facts"
import { NO_PICKS, type Ranked, rank } from "./picks"
import { loadStills, stillOf } from "./stills"
import { sharedBy, sharedWithOne } from "./taste"
import type { Taste } from "./useTaste"

/** A loved title's picks are read twice: the few best known (they lead), and enough to choose the sharpest from. */
const CORE = 9
const READ = 24
/** This many of a loved title's picks have their still loaded before any card shows. */
const STILLS = 6
/** A poor still lets up to this many equals pass; a missing one twice as many. */
const POOR = 3

const known = new Map<RecKey, readonly RecTitle[]>()
const asking = new Map<RecKey, Promise<readonly RecTitle[]>>()

/** A read that failed is tried once more after a moment (the shared harness answers 500 now and then). */
const twice = <T>(read: () => Promise<T>): Promise<T> =>
	read().catch(() => new Promise<T>((resolve, reject) => setTimeout(() => read().then(resolve, reject), 500)))

/** The picks for one loved title; asked once, however often it is called. */
function readPicks(key: RecKey): Promise<readonly RecTitle[]> {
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
				// What each pick is like (so the row can be ranked by what it shares), and the stills of the ones most
				// likely to be shown (0.7 s at most), before the cards are.
				await Promise.all([
					ensureFacts([key, ...titles.map(recKey)]).catch(() => {}),
					loadStills(titles.slice(0, STILLS), 700),
				])
				known.set(key, titles)
				return titles
			})
			.finally(() => asking.delete(key))
		asking.set(key, ask)
	}
	return ask
}

/** Reads a title's picks ahead of the tap that asks for them. */
export function warmPicks(title: Pick<SparkTitle, "media_type" | "tmdb_id">): void {
	readPicks(recKey(title)).catch(() => {})
}

export interface Picks {
	/** The picks, the sharpest first. */
	ranked: Ranked
	/** A loved title's picks are still on their way. */
	loading: boolean
	failed: boolean
	retry: () => void
}

const NO_KEYS: readonly RecKey[] = []

export function usePicks(
	/** Oldest first. */
	loved: readonly SparkTitle[],
	/** What the results show: never a pick. */
	blocked: ReadonlySet<RecKey>,
	/** How many places the panel has at this width. */
	count: number,
	/** What the loved titles share: the row is ranked by it. */
	taste: Taste,
): Picks {
	const lovedKey = loved.map(recKey).join(",")
	const keys = useMemo(() => (lovedKey ? lovedKey.split(",") : NO_KEYS), [lovedKey])
	const [lists, setLists] = useState<ReadonlyMap<RecKey, readonly RecTitle[]>>(() => new Map(known))
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)
	const [ranked, setRanked] = useState<Ranked>(NO_PICKS)
	const version = useFactsVersion()

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again after a failure
	useEffect(() => {
		let live = true
		for (const key of keys) {
			if (lists.has(key)) continue
			readPicks(key)
				.then((titles) => {
					if (!live) return
					setLists((was) => (was.has(key) ? was : new Map(was).set(key, titles)))
					setFailed((was) => (was === lovedKey ? null : was))
				})
				.catch((error) => {
					if (!live) return
					console.error("Start prototype (y4): reading picks failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [keys, lovedKey, tries])

	const waiting = keys.some((key) => !lists.has(key))
	const broke = failed === lovedKey && waiting
	// The row is ranked once per tap: when the newly loved title's picks and the read of the taste with it are both
	// there (or its picks couldn't be read: then by what is there).
	const { learned, reading } = taste
	const settled = !reading && (!waiting || broke)
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	useEffect(() => {
		if (!settled) return
		// With one loved title a pick's line is its own (taste.ts `sharedWithOne`); from two, what it has of the read.
		const one = keys.length === 1
		setRanked((was) =>
			rank(
				was,
				count,
				keys,
				lists,
				blocked,
				(key, from) => (one ? sharedWithOne(FACTS, key, from, learned.keys) : sharedBy(FACTS, key, learned)),
				(title) => {
					const still = stillOf(title.backdrop_path)
					return still === "good" ? 0 : still === "poor" ? POOR : POOR * 2
				},
			),
		)
	}, [count, keys, lists, blocked, learned, settled, version])

	return {
		ranked,
		loading: waiting && !broke,
		failed: broke,
		retry: () => setTries((n) => n + 1),
	}
}
