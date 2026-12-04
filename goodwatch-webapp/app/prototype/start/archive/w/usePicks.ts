// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant w, "Because you loved": the lanes' picks.
// Every loved title is read by itself (the kit's recommendations read, `fetchRecs({ loved: [that one] })`, free and
// read-only), kept for the page's life, and can be read ahead (a pointer resting on a poster). loved.ts arranges the
// places: what a lane shows stays until its new picks are there, and a pick that stays is never moved.
import { useCallback, useEffect, useMemo, useState } from "react"
import { type RecKey, type RecTitle, type SparkTitle, fetchRecs, recKey } from "~/prototype/start/kit"
import { CORE, type Lanes, NO_ROWS, READ, type Row, SLOTS, arrange } from "./loved"
import { PICK_SIZES, loadPosters } from "./model"

const known = new Map<RecKey, readonly RecTitle[]>()
const asking = new Map<RecKey, Promise<readonly RecTitle[]>>()

/** The recommendations read answers 500 now and then (the harness): one more try, a moment later. */
async function twice<T>(read: () => Promise<T>): Promise<T> {
	try {
		return await read()
	} catch {
		await new Promise((resolve) => setTimeout(resolve, 350))
		return read()
	}
}

/** The picks for one loved title; asked once, however often it is called. */
export function readPicks(key: RecKey): Promise<readonly RecTitle[]> {
	const had = known.get(key)
	if (had) return Promise.resolve(had)
	let ask = asking.get(key)
	if (!ask) {
		// The read chooses its `count` best by fit and by how well known they are, then answers them best match first:
		// a short answer is the well-known one, a long one puts little-known close fits in front. So the short one
		// leads, and the long one only adds what stands behind it (for when the results above or another lane hold
		// some of the first).
		ask = Promise.all([
			twice(() => fetchRecs({ loved: [key], count: CORE })),
			twice(() => fetchRecs({ loved: [key], count: READ })),
		])
			.then(async ([core, more]) => {
				const led = new Set(core.titles.map(recKey))
				const titles = [...core.titles, ...more.titles.filter((title) => !led.has(recKey(title)))]
				// The lane's first posters are fetched before the picks are shown (0.7 s at most).
				await loadPosters(titles.slice(0, SLOTS), PICK_SIZES, 700)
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

export type LaneState = "empty" | "loading" | "there" | "none" | "failed"

export interface Picks {
	/** What each lane's places show. */
	rows: readonly Row[]
	/** Each lane: nothing loved, its picks on their way, there, none found, or the read failed. */
	states: readonly LaneState[]
	retry: () => void
}

export function usePicks(
	lanes: Lanes,
	/** What stands elsewhere on the screen (the results above): never a pick. */
	blocked: ReadonlySet<RecKey>,
): Picks {
	const keys = useMemo(() => lanes.map((lane) => (lane ? recKey(lane.title) : null)), [lanes])
	const asked = keys.filter(Boolean).join(",")
	const [lists, setLists] = useState<ReadonlyMap<RecKey, readonly RecTitle[]>>(() => new Map(known))
	const [failed, setFailed] = useState<ReadonlySet<RecKey>>(() => new Set())
	const [tries, setTries] = useState(0)
	const [rows, setRows] = useState<readonly Row[]>(NO_ROWS)

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `asked` is the keys; `tries` asks again after a failure
	useEffect(() => {
		let live = true
		for (const key of keys) {
			if (!key || lists.has(key)) continue
			readPicks(key)
				.then((titles) => {
					if (!live) return
					setLists((was) => (was.has(key) ? was : new Map(was).set(key, titles)))
					setFailed((was) => {
						if (!was.has(key)) return was
						const next = new Set(was)
						next.delete(key)
						return next
					})
				})
				.catch((error) => {
					if (!live) return
					console.error("Start prototype (w): reading picks failed", error)
					setFailed((was) => (was.has(key) ? was : new Set(was).add(key)))
				})
		}
		return () => {
			live = false
		}
	}, [asked, tries])

	useEffect(() => {
		setRows((was) => arrange(was, lanes, lists, blocked))
	}, [lanes, lists, blocked])

	const states = keys.map((key, i): LaneState => {
		if (!key) return "empty"
		if (!lists.has(key)) return failed.has(key) ? "failed" : "loading"
		// The places are arranged an effect after the picks arrive.
		if (rows[i]?.from !== key) return "loading"
		return rows[i].slots.some(Boolean) ? "there" : "none"
	})
	const retry = useCallback(() => {
		setFailed(new Set())
		setTries((n) => n + 1)
	}, [])
	return { rows, states, retry }
}
