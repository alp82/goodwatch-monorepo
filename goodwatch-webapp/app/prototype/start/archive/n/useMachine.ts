// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: which spark is on show (variant h's roll,
// without its one kept part: here the reels keep their own locks, see useReels.ts).
// One spark is on show. A plain roll of the dice goes through the server's deal in order (a member's own sparks
// taking turns with it), then through new deals that leave out everything seen; the next rolls are read ahead and
// their posters fetched ahead. Any other spark can be shown too: one a reel was turned to, one from a reel's list.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import { type Spark, newSeed } from "~/prototype/start/kit"
import { SHORT_MAX, fetchDeal, fetchSpark, rollOrder, warmPosters } from "./model"

/** How the spark on show came: the server's, a roll of the dice, or a reel moved by hand (turned, or its list). */
export type How = "first" | "roll" | "hand"

export interface Machine {
	/** The spark on show; null only while the server has no sparks yet. */
	spark: Spark | null
	/** How many times the spark on show changed: 0 is the server's. */
	turn: number
	how: How
	/** How many of those were rolls of the dice. */
	rolls: number
	/** A roll was asked for and its spark is still on its way. */
	busy: boolean
	/** Every spark shown so far, by id. */
	seen: ReadonlySet<string>
	/** The next spark of the deal. */
	roll(): void
	/** Shows a given spark. One the page knows with its titles is shown with them. */
	show(spark: Spark, how: How): void
	/** A spark's first page arrived: the page knows it with its titles from now on. */
	learn(spark: Spark): void
}

type Shown = { spark: Spark | null; visited: string[]; turn: number; rolls: number; how: How }

export function useMachine(
	deal: readonly Spark[],
	/** The spark the address asks for (`?spark=`). */
	asked: string | null,
): Machine {
	// The first deal only: a later read of the loader doesn't take the page away from under the visitor.
	const [order] = useState(() => rollOrder(deal))
	const [shown, setShown] = useState<Shown>(() => {
		const first = order.find((spark) => spark.id === asked) ?? order[0] ?? null
		return { spark: first, visited: first ? [first.id] : [], turn: 0, rolls: 0, how: "first" }
	})
	const [queue, setQueue] = useState<string[]>(() => order.map((spark) => spark.id))
	const [busy, setBusy] = useState(false)
	const [tick, arrived] = useReducer((n: number) => n + 1, 0)

	const known = useRef(new Map<string, Spark>(order.map((spark) => [spark.id, spark])))
	const asking = useRef(new Set<string>())
	const gone = useRef(new Set<string>())
	const warmed = useRef(new Set<string>())
	const dealing = useRef(false)

	const seen = useMemo(() => new Set(shown.visited), [shown.visited])
	// `tick` moves when a spark arrived or turned out to be gone: the list is read again then.
	const upcoming = useMemo(
		() => queue.filter((id) => !seen.has(id) && !gone.current.has(id)),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[queue, seen, tick],
	)
	const next = upcoming
		.slice(0, 3)
		.flatMap((id) => known.current.get(id) ?? [])
		.slice(0, 2)

	const go = useCallback((spark: Spark, how: How) => {
		setBusy(false)
		setShown((s) => ({
			spark,
			visited: s.visited.includes(spark.id) ? s.visited : [...s.visited.slice(-400), spark.id],
			turn: s.turn + 1,
			rolls: s.rolls + (how === "roll" ? 1 : 0),
			how,
		}))
	}, [])

	// The address may ask for a spark that isn't in the deal (one a reel was turned to, or one from a later deal):
	// the server showed the deal's first, and the page goes to the one asked for.
	useEffect(() => {
		if (!asked || known.current.has(asked)) return
		const controller = new AbortController()
		fetchSpark(asked, controller.signal)
			.then((spark) => {
				if (!spark || controller.signal.aborted || spark.parts.length < 2) return
				known.current.set(spark.id, spark)
				setShown((s) =>
					s.turn > 0 ? s : { spark, visited: [spark.id], turn: 1, rolls: 0, how: "hand" },
				)
			})
			.catch(() => {})
		return () => controller.abort()
	}, [asked])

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
			warmPosters(spark.titles, SHORT_MAX)
		}
	})

	// A new deal before this one runs out, without anything seen or already waiting.
	const waiting = upcoming.length
	useEffect(() => {
		if (waiting >= 4 || dealing.current) return
		dealing.current = true
		fetchDeal({ seed: newSeed(), count: 14, exclude: [...seen, ...queue] })
			.then((sparks) => {
				const fresh = sparks.filter((spark) => !seen.has(spark.id))
				for (const spark of fresh) known.current.set(spark.id, spark)
				if (fresh.length) setQueue((q) => [...q.filter((id) => !seen.has(id)), ...fresh.map((s) => s.id)])
				// Everything has been seen: every spark may come again.
				else setShown((s) => ({ ...s, visited: s.spark ? [s.spark.id] : [] }))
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
		go(next[0], "roll")
	}, [next, go])

	// A roll that waited for its spark (and the first spark of all, when the server had none yet).
	useEffect(() => {
		if ((busy || !shown.spark) && next[0]) roll()
	})

	const show = useCallback(
		(spark: Spark, how: How) => {
			if (spark.id === shown.spark?.id) return
			const full = known.current.get(spark.id)
			if (!full) known.current.set(spark.id, spark)
			go(full?.titles.length ? full : spark, how)
		},
		[shown.spark, go],
	)

	const learn = useCallback((spark: Spark) => {
		if (!spark.titles.length) return
		const was = known.current.get(spark.id)
		if (was?.titles.length) return
		if (known.current.size > 600) known.current.clear()
		// A member's own spark keeps what only the deal says about it.
		known.current.set(spark.id, was ? { ...spark, personal: was.personal, because: was.because } : spark)
	}, [])

	return {
		spark: shown.spark,
		turn: shown.turn,
		how: shown.how,
		rolls: shown.rolls,
		busy,
		seen,
		roll,
		show,
		learn,
	}
}
