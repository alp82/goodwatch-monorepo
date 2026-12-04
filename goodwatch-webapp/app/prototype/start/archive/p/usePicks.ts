// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant p, "One tap": the answer's state.
// Every loved title is read by itself (the kit's recommendations read, `fetchRecs({ loved: [that one] })`, free and
// read-only), kept for the page's life, and can be read ahead (a pointer over a poster). The places are arranged by
// taste.ts: what is on screen stays until the new picks are there, so the row is never empty between two answers.
// `?recs=blend` asks one answer for all loved titles together instead (the kit's `useRecs`), to compare.
import { useEffect, useMemo, useState } from "react"
import { type RecKey, type RecTitle, type SparkTitle, fetchRecs, recKey, useRecs } from "~/prototype/start/kit"
import { PICK_SIZES, loadPosters } from "./model"
import { CORE, NO_SLOTS, READ, SLOTS, type Slots, arrange, arrangeBlend } from "./taste"

export type PicksMode = "each" | "blend"

const known = new Map<RecKey, readonly RecTitle[]>()
const asking = new Map<RecKey, Promise<readonly RecTitle[]>>()

/** The picks for one loved title; asked once, however often it is called. */
export function readPicks(key: RecKey): Promise<readonly RecTitle[]> {
	const had = known.get(key)
	if (had) return Promise.resolve(had)
	let ask = asking.get(key)
	if (!ask) {
		// The read chooses its `count` best by fit and by how well known they are, then answers them best match first:
		// a short answer is the well-known one, a long one puts little-known close fits in front. So the short one
		// leads, and the long one only adds what stands behind it.
		ask = Promise.all([fetchRecs({ loved: [key], count: CORE }), fetchRecs({ loved: [key], count: READ })])
			.then(async ([core, more]) => {
				const led = new Set(core.titles.map(recKey))
				const titles = [...core.titles, ...more.titles.filter((title) => !led.has(recKey(title)))]
				// The first row's posters are fetched before the picks are shown (0.7 s at most).
				await loadPosters(titles.slice(0, 8), PICK_SIZES, 700)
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
	slots: Slots
	/** A loved title's picks are still on their way. */
	loading: boolean
	failed: boolean
	retry: () => void
}

const NO_KEYS: readonly RecKey[] = []

export function usePicks(
	/** Oldest first. */
	loved: readonly SparkTitle[],
	/** What stands elsewhere on the screen: never a pick. */
	blocked: ReadonlySet<RecKey>,
	mode: PicksMode,
): Picks {
	const lovedKey = loved.map(recKey).join(",")
	const keys = useMemo(() => (lovedKey ? lovedKey.split(",") : NO_KEYS), [lovedKey])
	const [lists, setLists] = useState<ReadonlyMap<RecKey, readonly RecTitle[]>>(() => new Map(known))
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)
	const [slots, setSlots] = useState<Slots>(NO_SLOTS)

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again after a failure
	useEffect(() => {
		if (mode !== "each") return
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
					console.error("Start prototype (p): reading picks failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [keys, lovedKey, mode, tries])

	// To compare: one answer for the loved titles together.
	const blend = useRecs({ loved: mode === "blend" ? keys : NO_KEYS, count: SLOTS + 4, debounce: 0 })
	const answer = blend.titles
	const answered = mode === "blend" && !blend.loading

	useEffect(() => {
		setSlots((was) => {
			if (mode === "each") return arrange(was, keys, lists, blocked)
			// The earlier answer stays while the new one loads.
			return answered || keys.length === 0 ? arrangeBlend(was, keys, answer, blocked) : was
		})
	}, [mode, keys, lists, blocked, answer, answered])

	const waiting = mode === "each" ? keys.some((key) => !lists.has(key)) : blend.loading
	const broke = mode === "each" ? failed === lovedKey && waiting : blend.failed
	return {
		slots,
		loading: waiting && !broke,
		failed: broke,
		retry: () => setTries((n) => n + 1),
	}
}
