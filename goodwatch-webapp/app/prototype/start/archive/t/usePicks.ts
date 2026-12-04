// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant t, "The deck": the picks' state.
// Every loved title is read by itself (the kit's recommendations read, `fetchRecs({ loved: [that one] })`: free and
// read-only) and kept for the page's life. A title that was turned down and counts (deck.ts `againstOf`) is not
// sent along as a dislike: looked at with real answers, one loved title minus one disliked one trades The Bourne
// Identity, The Departed and Heat for titles nobody knows. Instead a pick that is close to a turned-down title gives
// way (fits.ts), and the next one of its loved title slides into its place.
import { useEffect, useMemo, useState } from "react"
import { type RecKey, type RecTitle, type SparkTitle, fetchRecs, recKey } from "~/prototype/start/kit"
import { fitOf, useFits } from "./fits"
import { CLOSE, POPULAR, type Pick, type Slots, arrange, loadPosters } from "./picks"

/** A loved title's picks are read twice: the few best known (they lead), and enough to fill every place. */
const CORE = 9
const READ = 24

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
				// The first posters are fetched before the picks are shown (0.6 s at most).
				await loadPosters(titles.slice(0, 6), 600)
				known.set(key, titles)
				return titles
			})
			.finally(() => asking.delete(key))
		asking.set(key, ask)
	}
	return ask
}

/** Reads a title's picks ahead of the answer that asks for them: "Loved it" is then answered at once. */
export function warmPicks(key: RecKey): void {
	readPicks(key).catch(() => {})
}

export interface Picks {
	slots: Slots
	/** The row shows what's popular (nothing loved has been answered yet). */
	popular: boolean
	/** A loved title's picks are still on their way. */
	loading: boolean
	failed: boolean
	retry: () => void
}

const NO_KEYS: readonly RecKey[] = []

export function usePicks(
	/** Oldest first. */
	loved: readonly SparkTitle[],
	/** The titles turned down that count against. */
	against: readonly RecKey[],
	popular: readonly Pick[],
	/** What stands elsewhere on the screen, and what has been answered: never a pick. */
	blocked: ReadonlySet<RecKey>,
): Picks {
	const lovedKey = loved.map(recKey).join(",")
	const keys = useMemo(() => (lovedKey ? lovedKey.split(",") : NO_KEYS), [lovedKey])
	const [read, setRead] = useState<ReadonlyMap<RecKey, readonly RecTitle[]>>(() => new Map(known))
	const [failed, setFailed] = useState<string | null>(null)
	const [tries, setTries] = useState(0)

	// One read per loved title.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again after a failure
	useEffect(() => {
		let live = true
		for (const key of keys) {
			if (read.has(key)) continue
			readPicks(key)
				.then((titles) => {
					if (!live) return
					setRead((was) => (was.has(key) ? was : new Map(was).set(key, titles)))
					setFailed((was) => (was === lovedKey ? null : was))
				})
				.catch((error) => {
					if (!live) return
					console.error("Start prototype (t): reading picks failed", error)
					setFailed(lovedKey)
				})
		}
		return () => {
			live = false
		}
	}, [keys, lovedKey, tries])

	// How close every pick is to the titles turned down.
	const pickKeys = useMemo(
		() => [...new Set(keys.flatMap((key) => (read.get(key) ?? []).map(recKey)))],
		[keys, read],
	)
	const againstId = against.join(",")
	const fits = useFits(against, pickKeys)
	// biome-ignore lint/correctness/useExhaustiveDependencies: `fits.version` says a read arrived; `againstId` names `against`
	const lists = useMemo(() => {
		const out = new Map<RecKey, readonly RecTitle[]>()
		for (const key of keys) {
			const titles = read.get(key)
			if (!titles) continue
			out.set(
				key,
				against.length
					? titles.filter((title) => !against.some((no) => (fitOf(no, recKey(title)) || 0) >= CLOSE))
					: titles,
			)
		}
		return out
	}, [keys, read, againstId, fits.version])

	const [slots, setSlots] = useState<Slots>(() => arrange([], NO_KEYS, new Map(), popular, blocked))
	useEffect(() => {
		setSlots((was) => arrange(was, keys, lists, popular, blocked))
	}, [keys, lists, popular, blocked])

	const waiting = keys.some((key) => !read.has(key))
	const broke = failed === lovedKey && waiting
	return {
		slots,
		popular: !slots.some((slot) => slot && slot.from !== POPULAR),
		loading: waiting && !broke,
		failed: broke,
		retry: () => setTries((n) => n + 1),
	}
}
