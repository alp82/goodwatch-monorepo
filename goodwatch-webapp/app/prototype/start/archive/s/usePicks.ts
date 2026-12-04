// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant s, "Try on a taste": the picks' state.
// A demo taste that stands whole answers from what is kept for it (demo-picks.ts), so the server draws it and a taste
// tried on is there at once. Any other three are read title by title (the kit's free read, `fetchRecs` with one loved
// title), kept for the page's life, and can be read ahead (a pointer over a poster). taste.ts arranges the places:
// what is on screen stays until the new picks are there, and a pick that is still right stays where it is.
import { useEffect, useMemo, useState } from "react"
import { type RecKey, type RecTitle, type SparkTitle, fetchRecs, recKey } from "~/prototype/start/kit"
import { PICK_SIZES, loadPosters } from "./model"
import { CORE, DEMO_LISTS, NO_SLOTS, READ, type Slots, arrange } from "./taste"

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
		// A read that fails is asked once more (the shared dev server answers 500 now and then while it reloads).
		const read = (count: number) =>
			fetchRecs({ loved: [key], count }).catch(
				() =>
					new Promise<Awaited<ReturnType<typeof fetchRecs>>>((resolve, reject) => {
						window.setTimeout(() => fetchRecs({ loved: [key], count }).then(resolve, reject), 500)
					}),
			)
		ask = Promise.all([read(CORE), read(READ)])
			.then(async ([core, more]) => {
				const led = new Set(core.titles.map(recKey))
				const titles = [...core.titles, ...more.titles.filter((title) => !led.has(recKey(title)))]
				// Its first posters are fetched before the picks are shown (0.6 s at most).
				await loadPosters(titles.slice(0, 4), PICK_SIZES, 600)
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

const NO_KEYS: readonly string[] = []

export function usePicks(
	/** The demo taste that stands whole (its source, taste.ts `demoSource`), or null: the loved titles answer. */
	demo: string | null,
	/** The loved titles, in the three's order. */
	loved: readonly SparkTitle[],
	/** What stands elsewhere on the screen (the three, the results above): never a pick. */
	blocked: ReadonlySet<RecKey>,
): Picks {
	const lovedKey = loved.map(recKey).join(",")
	const sources = useMemo(
		() => (demo ? [demo] : lovedKey ? lovedKey.split(",") : NO_KEYS),
		[demo, lovedKey],
	)
	const [lists, setLists] = useState<ReadonlyMap<string, readonly RecTitle[]>>(
		() => new Map([...DEMO_LISTS, ...known]),
	)
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)
	// The server's places and the browser's first ones are the same: a demo taste's, from what is kept.
	const [slots, setSlots] = useState<Slots>(() => arrange(NO_SLOTS, sources, lists, blocked))

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again after a failure
	useEffect(() => {
		let live = true
		for (const key of sources) {
			if (lists.has(key)) continue
			readPicks(key)
				.then((titles) => {
					if (!live) return
					setLists((was) => (was.has(key) ? was : new Map(was).set(key, titles)))
					setFailed((was) => (was === lovedKey ? null : was))
				})
				.catch((error) => {
					if (!live) return
					console.error("Start prototype (s): reading picks failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [sources, lovedKey, tries])

	useEffect(() => {
		setSlots((was) => arrange(was, sources, lists, blocked))
	}, [sources, lists, blocked])

	const waiting = sources.some((key) => !lists.has(key))
	const broke = failed === lovedKey && waiting
	return {
		slots,
		loading: waiting && !broke,
		failed: broke,
		retry: () => setTries((n) => n + 1),
	}
}
