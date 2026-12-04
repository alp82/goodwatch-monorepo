// PROTOTYPE (start page, round 5) - throwaway, never merge. variant y: the roll's state.
// One spark is on show. The rolls go through the server's deal in order (a member's own sparks taking turns with it),
// then through new deals that leave out everything seen. While a tag is kept, the rolls come from the pool's sparks
// that share it. A spark can also be shown by hand: one the visitor made by changing a tag, or one of the trail.
// Every spark here has two or three tags (the kit's round 3 deal).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { type Spark, type SparkPart, newSeed } from "~/prototype/start/kit"
import {
	type PoolIndex,
	fetchDeal,
	fetchPool,
	fetchSpark,
	rollOrder,
	shuffled,
	tokenOfPart,
	tokensOf,
	warmPosters,
} from "./model"

export type Hold = {
	/** The kept tag's id token: "mood-funny". */
	token: string
	part: SparkPart
	/** The pool's sparks that share it, in the order they will be rolled. */
	queue: string[]
}

export interface Roll {
	/** The spark on show; null only while the server has no sparks yet. */
	spark: Spark | null
	/** Every spark shown so far, in the order it first came up (the one on show among them). */
	visited: Spark[]
	/** How many times the spark on show changed: 0 is the server's. */
	turn: number
	hold: Hold | null
	/** A tag is kept and the spark on show is the last one with it: the next roll lets it go. */
	lastKept: boolean
	/** A roll was asked for and its spark is still on its way. */
	busy: boolean
	/** Other sparks share this tag, so the rolls can keep it. */
	canKeep(part: SparkPart): boolean
	/** The pool's index has arrived: which tags can be kept is known. */
	ready: boolean
	/** Every spark of the pool by tag, once it has arrived (a roll for the visitor's taste chooses from it). */
	pool: PoolIndex | null
	roll(): void
	/** Shows a spark picked by hand: a tag's choice, or one of the trail. */
	show(spark: Spark): void
	/** A spark shown before its titles were known (a tag's choice) has arrived whole. */
	fill(spark: Spark): void
	toggleKeep(part: SparkPart): void
}

export const samePart = (a: Pick<SparkPart, "kind" | "key">, b: Pick<SparkPart, "kind" | "key">) =>
	a.kind === b.kind && a.key === b.key

type Shown = { spark: Spark | null; visited: Spark[]; turn: number }

export function useRoll(
	deal: readonly Spark[],
	/** The spark the address asks for (`?spark=`). */
	asked: string | null,
): Roll {
	// The first deal only: a later read of the loader doesn't take the page away from under the visitor.
	const [order] = useState(() => rollOrder(deal))
	const [shown, setShown] = useState<Shown>(() => {
		const first = order.find((spark) => spark.id === asked) ?? order[0] ?? null
		return { spark: first, visited: first ? [first] : [], turn: 0 }
	})
	const [queue, setQueue] = useState<string[]>(() => order.map((spark) => spark.id))
	const [hold, setHold] = useState<Hold | null>(null)
	const [pool, setPool] = useState<PoolIndex | null>(null)
	const [busy, setBusy] = useState(false)
	const [tick, arrived] = useReducer((n: number) => n + 1, 0)

	const known = useRef(new Map<string, Spark>(order.map((spark) => [spark.id, spark])))
	const asking = useRef(new Set<string>())
	const gone = useRef(new Set<string>())
	const warmed = useRef(new Set<string>())
	const dealing = useRef(false)

	const seen = useMemo(() => new Set(shown.visited.map((spark) => spark.id)), [shown.visited])
	// `tick` moves when a spark arrived or turned out to be gone: the lists are read again then.
	const fromHold = useMemo(
		() => (hold ? hold.queue.filter((id) => !seen.has(id) && !gone.current.has(id)) : []),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[hold, seen, tick],
	)
	const fromDeal = useMemo(
		() => queue.filter((id) => !seen.has(id) && !gone.current.has(id)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[queue, seen, tick],
	)
	// The kept tag's sparks while there are any; after the last one, the deal goes on.
	const lastKept = hold !== null && fromHold.length === 0
	const upcoming = hold && !lastKept ? fromHold : fromDeal
	const next = upcoming
		.slice(0, 3)
		.flatMap((id) => known.current.get(id) ?? [])
		.slice(0, 2)

	const go = useCallback((spark: Spark) => {
		setBusy(false)
		setShown((s) => ({
			spark,
			visited: s.visited.some((v) => v.id === spark.id) ? s.visited : [...s.visited, spark],
			turn: s.turn + 1,
		}))
	}, [])

	// The address may ask for a spark that isn't in the deal (one made by changing a tag, a roll made while keeping
	// a tag, or one from a later deal): the server showed the deal's first, and the page rolls to the one asked for.
	useEffect(() => {
		if (!asked || known.current.has(asked)) return
		const controller = new AbortController()
		fetchSpark(asked, controller.signal)
			.then((spark) => {
				if (!spark || controller.signal.aborted) return
				// Only sparks of two or three tags stand on this page.
				if (spark.parts.length < 2 || spark.parts.length > 3) return
				known.current.set(spark.id, spark)
				setShown((s) => (s.turn > 0 ? s : { spark, visited: [spark], turn: 1 }))
			})
			.catch(() => {})
		return () => controller.abort()
	}, [asked])

	// The pool's index (which sparks share a tag), once the page is up.
	useEffect(() => {
		const controller = new AbortController()
		const timer = window.setTimeout(() => {
			fetchPool(controller.signal)
				.then(setPool)
				.catch(() => {})
		}, 400)
		return () => {
			window.clearTimeout(timer)
			controller.abort()
		}
	}, [])

	// The next sparks are read before they are rolled.
	useEffect(() => {
		for (const id of upcoming.slice(0, 3)) {
			if (known.current.has(id) || asking.current.has(id)) continue
			asking.current.add(id)
			fetchSpark(id)
				.then((spark) => {
					if (spark) known.current.set(id, spark)
					else gone.current.add(id)
				})
				.catch(() => gone.current.add(id))
				.finally(() => {
					asking.current.delete(id)
					arrived()
				})
		}
	})

	// Their posters too, so a roll lands on pictures.
	useEffect(() => {
		for (const spark of next) {
			if (warmed.current.has(spark.id)) continue
			warmed.current.add(spark.id)
			warmPosters(spark, 8)
		}
	})

	// A new deal before this one runs out, without anything seen or already waiting.
	const waiting = fromDeal.length
	useEffect(() => {
		if (waiting >= 4 || dealing.current) return
		dealing.current = true
		fetchDeal({ seed: newSeed(), count: 14, exclude: [...seen, ...queue] })
			.then((sparks) => {
				const fresh = sparks.filter((spark) => !seen.has(spark.id))
				for (const spark of fresh) known.current.set(spark.id, spark)
				if (fresh.length) setQueue((q) => [...q.filter((id) => !seen.has(id)), ...fresh.map((s) => s.id)])
				// Everything has been seen: the trail starts over, and every spark may come again.
				else setShown((s) => ({ ...s, visited: s.spark ? [s.spark] : [] }))
			})
			.catch(() => {})
			.finally(() => {
				dealing.current = false
			})
		// eslint-disable-next-line react-hooks/exhaustive-deps -- one deal per shortage
	}, [waiting])

	const roll = useCallback(() => {
		if (!next[0]) {
			setBusy(true)
			return
		}
		// The last spark with the kept tag has been shown: the roll lets it go.
		if (lastKept) setHold(null)
		go(next[0])
	}, [next, lastKept, go])

	// A roll that waited for its spark (and the first spark of all, when the server had none yet).
	useEffect(() => {
		if ((busy || !shown.spark) && next[0]) roll()
	})

	const show = useCallback(
		(spark: Spark) => {
			if (spark.id === shown.spark?.id) return
			// What is known whole stays whole: a spark made from a tag's choice comes without its titles.
			const whole = known.current.get(spark.id)
			const full = whole && whole.titles.length >= spark.titles.length ? whole : spark
			known.current.set(full.id, full)
			// A spark without the kept tag lets it go.
			if (hold && !tokensOf(full.id).includes(hold.token)) setHold(null)
			go(full)
		},
		[shown.spark, hold, go],
	)

	const fill = useCallback((full: Spark) => {
		if (!full.titles.length) return
		const had = known.current.get(full.id)
		if (!had || had.titles.length < full.titles.length) known.current.set(full.id, { ...had, ...full })
		setShown((s) => {
			if (s.spark?.id !== full.id || s.spark.titles.length) return s
			const spark = { ...s.spark, ...full }
			return { ...s, spark, visited: s.visited.map((v) => (v.id === spark.id ? spark : v)) }
		})
	}, [])

	const candidates = useCallback(
		(part: SparkPart): string[] => {
			const token = shown.spark ? tokenOfPart(shown.spark, part) : null
			if (!token || !pool) return []
			return (pool.get(token) ?? []).map((entry) => entry.id).filter((id) => !seen.has(id))
		},
		[shown.spark, pool, seen],
	)

	const canKeep = useCallback((part: SparkPart) => candidates(part).length > 0, [candidates])

	const toggleKeep = useCallback(
		(part: SparkPart) => {
			const spark = shown.spark
			if (!spark) return
			if (hold && samePart(hold.part, part)) {
				setHold(null)
				return
			}
			const token = tokenOfPart(spark, part)
			const ids = candidates(part)
			if (!token || !ids.length) return
			setBusy(false)
			setHold({ token, part, queue: shuffled(ids) })
		},
		[shown.spark, hold, candidates],
	)

	return {
		spark: shown.spark,
		visited: shown.visited,
		turn: shown.turn,
		hold,
		lastKept,
		busy,
		canKeep,
		ready: pool !== null,
		pool,
		roll,
		show,
		fill,
		toggleKeep,
	}
}
