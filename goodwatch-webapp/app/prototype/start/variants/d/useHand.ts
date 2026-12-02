// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant d: the hand on show and the deals after it.
//
// The loader's deal is the first hand and the next two (16 sparks, five a hand), so "Deal again" answers at once;
// more are fetched in the background before they run out. A member's own sparks lead every hand, two at a time,
// taking turns. Nothing is dealt twice.
import { useCallback, useEffect, useRef, useState } from "react"
import { type Spark, newSeed } from "~/prototype/start/kit"
import { HAND, fetchSparks, firstHand, ownFor, withSpark } from "./model"

export interface Hand {
	sparks: Spark[]
	/** Counts the deals: 0 is the server's. */
	turn: number
	/** A deal is waiting for sparks that are still on their way. */
	busy: boolean
	failed: boolean
	deal(): void
	/** Puts a spark that isn't in the hand into it (a shared address). */
	put(spark: Spark): void
}

export function useHand(initial: Spark[], seed: string): Hand {
	const [state, setState] = useState(() => ({ sparks: firstHand(initial).hand, turn: 0 }))
	const [busy, setBusy] = useState(false)
	const [failed, setFailed] = useState(false)
	const box = useRef<{
		own: Spark[]
		reserve: Spark[]
		seen: string[]
		turn: number
		filling: Promise<void> | null
		request: AbortController | null
	} | null>(null)
	if (box.current === null) {
		const first = firstHand(initial)
		box.current = {
			own: first.own,
			reserve: first.reserve,
			seen: initial.map((spark) => spark.id),
			turn: 0,
			filling: null,
			request: null,
		}
	}

	// A new first deal from the loader (another `?seed=`, the Guest | Member toggle) replaces the hand.
	const shown = useRef(seed)
	useEffect(() => {
		if (shown.current === seed) return
		shown.current = seed
		const first = firstHand(initial)
		box.current?.request?.abort()
		box.current = {
			own: first.own,
			reserve: first.reserve,
			seen: initial.map((spark) => spark.id),
			turn: 0,
			filling: null,
			request: null,
		}
		setBusy(false)
		setFailed(false)
		setState({ sparks: first.hand, turn: 0 })
	}, [initial, seed])
	useEffect(() => () => box.current?.request?.abort(), [])

	/** Fetches more sparks to deal from; one request at a time. */
	const fill = useCallback((): Promise<void> => {
		const now = box.current
		if (!now) return Promise.resolve()
		if (now.filling) return now.filling
		const controller = new AbortController()
		now.request = controller
		now.filling = fetchSparks(newSeed(), now.seen, controller.signal)
			.then((sparks) => {
				if (box.current !== now) return
				const known = new Set(now.seen)
				for (const spark of sparks) {
					if (known.has(spark.id)) continue
					known.add(spark.id)
					now.seen.push(spark.id)
					now.reserve.push(spark)
				}
			})
			.finally(() => {
				if (box.current === now) now.filling = null
			})
		return now.filling
	}, [])

	const deal = useCallback(() => {
		const now = box.current
		if (!now) return
		const turn = now.turn + 1
		const lead = ownFor(now.own, turn)
		const need = HAND - lead.length
		const take = () => {
			if (box.current !== now || now.reserve.length < need) return false
			now.turn = turn
			const next = now.reserve.splice(0, need)
			setState({ sparks: [...lead, ...next], turn })
			// The hand after this one is fetched ahead.
			if (now.reserve.length < need) fill().catch(() => {})
			return true
		}
		setFailed(false)
		if (take()) return
		setBusy(true)
		fill()
			.then(() => {
				if (box.current === now && !take()) setFailed(true)
			})
			.catch((error) => {
				if (box.current !== now || (error as Error)?.name === "AbortError") return
				console.error("Start prototype: dealing failed", error)
				setFailed(true)
			})
			.finally(() => {
				if (box.current === now) setBusy(false)
			})
	}, [fill])

	const put = useCallback((spark: Spark) => {
		setState((s) => (s.sparks.some((x) => x.id === spark.id) ? s : { ...s, sparks: withSpark(s.sparks, spark) }))
	}, [])

	return { sparks: state.sparks, turn: state.turn, busy, failed, deal, put }
}
