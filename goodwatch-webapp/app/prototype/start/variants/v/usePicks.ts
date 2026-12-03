// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v, "One screen": the picks' state.
// Every loved title is read by itself (the kit's recommendations read, `fetchRecs({ loved: [that one] })`: free and
// read-only), kept for the page's life, and can be read ahead (a pointer resting on a poster). picks.ts arranges the
// places: what is on show stays until the new picks are there, and a pick that still holds is never moved.
import { useEffect, useMemo, useState } from "react"
import { type RecKey, type RecTitle, fetchRecs, recKey } from "~/prototype/start/kit"
import { CORE, NO_SLOTS, READ, SLOTS, type Slots, arrange, loadPosters } from "./picks"

const known = new Map<RecKey, readonly RecTitle[]>()
const asking = new Map<RecKey, Promise<readonly RecTitle[]>>()

/** The recommendations read answers 500 now and then (the shared harness): one more try, a moment later. */
async function twice<T>(read: () => Promise<T>): Promise<T> {
	try {
		return await read()
	} catch {
		await new Promise((resolve) => setTimeout(resolve, 400))
		return read()
	}
}

/** The picks for one loved title; asked once, however often it is called. */
function readPicks(key: RecKey): Promise<readonly RecTitle[]> {
	const had = known.get(key)
	if (had) return Promise.resolve(had)
	let ask = asking.get(key)
	if (!ask) {
		// The read chooses its `count` best by fit and by how well known they are, then answers them best match first:
		// a short answer is the well-known one, a long one puts little-known close fits in front. So the short one
		// leads, and the long one only adds what stands behind it (for when the results above hold some of the first).
		ask = Promise.all([
			twice(() => fetchRecs({ loved: [key], count: CORE })),
			twice(() => fetchRecs({ loved: [key], count: READ })),
		])
			.then(async ([core, more]) => {
				const led = new Set(core.titles.map(recKey))
				const titles = [...core.titles, ...more.titles.filter((title) => !led.has(recKey(title)))]
				// The first posters are fetched before the picks are shown (0.6 s at most).
				await loadPosters(titles.slice(0, SLOTS), 600)
				known.set(key, titles)
				return titles
			})
			.finally(() => asking.delete(key))
		asking.set(key, ask)
	}
	return ask
}

/** Reads a title's picks ahead of the tap that asks for them. */
export function warmPicks(key: RecKey): void {
	readPicks(key).catch(() => {})
}

export interface Picks {
	slots: Slots
	/** How many places hold a pick. */
	count: number
	/** A loved title's picks are still on their way. */
	loading: boolean
	failed: boolean
	retry: () => void
}

export function usePicks(
	/** The loved titles' keys, oldest first. */
	loved: readonly RecKey[],
	/** What stands in the results above: never a pick. */
	blocked: ReadonlySet<RecKey>,
): Picks {
	const lovedKey = loved.join(",")
	const [read, setRead] = useState<ReadonlyMap<RecKey, readonly RecTitle[]>>(() => new Map(known))
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)
	const [slots, setSlots] = useState<Slots>(NO_SLOTS)

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `lovedKey` names `loved`; `tries` asks again after a failure
	useEffect(() => {
		let live = true
		for (const key of loved) {
			if (read.has(key)) continue
			readPicks(key)
				.then((titles) => {
					if (!live) return
					setRead((was) => (was.has(key) ? was : new Map(was).set(key, titles)))
					setFailed((was) => (was === lovedKey ? null : was))
				})
				.catch((error) => {
					if (!live) return
					console.error("Start prototype (v): reading picks failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [lovedKey, tries])

	// biome-ignore lint/correctness/useExhaustiveDependencies: `lovedKey` names `loved`
	useEffect(() => {
		setSlots((was) => arrange(was, loved, read, blocked))
	}, [lovedKey, read, blocked])

	const waiting = loved.some((key) => !read.has(key))
	const broke = failed === lovedKey && waiting
	return useMemo(
		() => ({
			slots,
			count: slots.filter(Boolean).length,
			loading: waiting && !broke,
			failed: broke,
			retry: () => setTries((n) => n + 1),
		}),
		[slots, waiting, broke],
	)
}
