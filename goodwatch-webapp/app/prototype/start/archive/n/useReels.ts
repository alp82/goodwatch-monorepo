// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: the reels' state.
// The spark on show stands on two or three reels, one tag each. This says which reel shows which tag (a reel keeps
// its place while the others change: model.ts `seatParts`), which reels are kept, and what the dice does:
// - nothing kept: the next spark of the deal (useMachine), and every reel spins;
// - some kept: each reel that isn't kept lands, left to right, on one of its own stops (the kit's tag choices for
//   that reel, with the kept tags as they are), so the roll is a real spark again and the kept reels never move;
// - all kept: nothing can turn; the dice says so.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type Spark, type SparkPart, type TagPart, sparkOfChoice } from "~/prototype/start/kit"
import type { Spin, Stop } from "./BigReel"
import { fetchChoices, partKey, reducedMotion, seatParts } from "./model"
import type { Machine } from "./useMachine"

/** A roll's first reel lands after this long; every further one this much later (left to right). */
const SPIN_FIRST = 700
const SPIN_NEXT = 230
/** A reel that changed without the dice (its list, or a tag that changed its name): one short spin. */
const NUDGE: Spin = { rows: 3, duration: 460 }

export interface Reels {
	/** The tags in reel order (two or three); empty while there is no spark. */
	seats: SparkPart[]
	locks: readonly boolean[]
	/** How a reel lands when its tag changes from outside. */
	spinOf(seat: number): Spin
	/** A roll's reels are still turning: the words and the posters wait for them. */
	spinning: boolean
	/** ms from a roll to its last reel's landing (0 when nothing spins). */
	landMs: number
	/** A roll is being worked out (its spark is on its way). */
	busy: boolean
	/** Counts the rolls that could turn nothing. */
	stuck: number
	/** A reel was turned by hand to one of its stops. */
	turn(seat: number, stop: Stop): void
	/** A choice from a reel's list (`seat` "add": a third reel). */
	pick(seat: number | "add", spark: Spark, part: TagPart): void
	/** Takes a reel away: the spark the other two make. */
	drop(seat: number, spark: Spark): void
	toggleLock(seat: number): void
	roll(): void
}

type Seated = { id: string | null; parts: SparkPart[]; changed: boolean[]; rolled: boolean }

const NO_PARTS: SparkPart[] = []
const NO_LOCKS: readonly boolean[] = [false, false, false]

export function useReels(machine: Machine): Reels {
	const spark = machine.spark
	/** The seating worked out when a reel was moved, for the spark it leads to. */
	const plan = useRef<{ id: string; keys: string[] } | null>(null)
	const [seated, setSeated] = useState<Seated>(() => ({
		id: spark?.id ?? null,
		parts: spark?.parts ?? NO_PARTS,
		changed: [],
		rolled: false,
	}))
	// A new spark on show: seat it (state set while rendering, so no frame shows the old reels under the new name).
	let now = seated
	if ((spark?.id ?? null) !== seated.id) {
		const planned = spark && plan.current?.id === spark.id ? plan.current.keys : null
		const parts = !spark
			? NO_PARTS
			: planned
				? [...spark.parts].sort((a, b) => planned.indexOf(partKey(a)) - planned.indexOf(partKey(b)))
				: spark.parts
		now = {
			id: spark?.id ?? null,
			parts,
			changed: parts.map((part, i) => !seated.parts[i] || partKey(seated.parts[i]) !== partKey(part)),
			rolled: machine.how === "roll",
		}
		setSeated(now)
	}
	const seats = now.parts

	const [locks, setLocks] = useState<readonly boolean[]>(NO_LOCKS)
	const [chain, setChain] = useState(false)
	const [stuck, setStuck] = useState(0)
	const ticket = useRef(0)

	// How the reels of a roll land: all start at once and stop one after another, left to right.
	const turning = now.rolled ? now.changed.filter(Boolean).length : 0
	const landMs = turning > 0 ? SPIN_FIRST + SPIN_NEXT * (turning - 1) : 0
	const changed = now.changed
	const rolled = now.rolled
	const spinOf = useCallback(
		(seat: number): Spin => {
			if (!rolled) return NUDGE
			const order = changed.slice(0, seat).filter(Boolean).length
			return { rows: 6 + order * 3, duration: SPIN_FIRST + SPIN_NEXT * order }
		},
		[rolled, changed],
	)

	// The words and the posters follow the reels: they wait until the last one is about to land.
	const [settled, setSettled] = useState<string | null>(now.id)
	const id = now.id
	useEffect(() => {
		if (!landMs || reducedMotion()) {
			setSettled(id)
			return
		}
		const timer = window.setTimeout(() => setSettled(id), landMs - 160)
		return () => window.clearTimeout(timer)
	}, [id, landMs])
	const spinning = landMs > 0 && settled !== id

	const show = useCallback(
		(next: Spark, parts: readonly TagPart[], how: "hand" | "roll") => {
			plan.current = { id: next.id, keys: parts.map(partKey) }
			machine.show(next, how)
		},
		[machine],
	)

	const turn = useCallback(
		(seat: number, stop: Stop) =>
			show(stop.spark, seatParts(seats, stop.spark.parts, { reel: seat, key: stop.key }), "hand"),
		[seats, show],
	)

	const pick = useCallback(
		(seat: number | "add", next: Spark, part: TagPart) =>
			show(
				next,
				seatParts(seats, next.parts, { reel: seat === "add" ? seats.length : seat, key: partKey(part) }),
				"hand",
			),
		[seats, show],
	)

	const drop = useCallback(
		(seat: number, next: Spark) => {
			// The reels right of it move up, and take their locks along.
			setLocks((was) => [...was.filter((_, i) => i !== seat), false])
			show(
				next,
				seatParts(
					seats.filter((_, i) => i !== seat),
					next.parts,
					null,
				),
				"hand",
			)
		},
		[seats, show],
	)

	const toggleLock = useCallback(
		(seat: number) => setLocks((was) => was.map((on, i) => (i === seat ? !on : on))),
		[],
	)

	const kept = useMemo(() => seats.map((_, i) => !!locks[i]), [seats, locks])
	const seen = machine.seen
	const plainRoll = machine.roll
	const roll = useCallback(() => {
		if (!spark || !kept.some(Boolean)) {
			plainRoll()
			return
		}
		if (kept.every(Boolean)) {
			setStuck((n) => n + 1)
			return
		}
		const mine = ++ticket.current
		setChain(true)
		const work = async () => {
			let id = spark.id
			let parts: readonly TagPart[] = spark.parts
			let seating: readonly TagPart[] = seats
			let landed: Spark | null = null
			for (let seat = 0; seat < seats.length; seat++) {
				if (kept[seat]) continue
				const key = partKey(seating[seat])
				const slot = parts.findIndex((part) => partKey(part) === key)
				if (slot < 0) continue
				const choices = await fetchChoices(id, slot)
				if (ticket.current !== mine) return
				// The kept tags stay exactly as they are (a choice that would rename one is left out).
				const fits = choices.filter((choice) =>
					seating.every(
						(part, i) => !kept[i] || choice.parts.some((p) => partKey(p) === partKey(part)),
					),
				)
				const unseen = fits.filter((choice) => !seen.has(choice.sparkId))
				const from = unseen.length ? unseen : fits
				if (!from.length) continue
				const choice = from[Math.floor(Math.random() * from.length)]
				seating = seatParts(seating, choice.parts, { reel: seat, key: partKey(choice.part) })
				id = choice.sparkId
				parts = choice.parts
				landed = sparkOfChoice(choice)
			}
			if (ticket.current !== mine) return
			if (landed) show(landed, seating, "roll")
			else setStuck((n) => n + 1)
		}
		work()
			.catch(() => setStuck((n) => n + 1))
			.finally(() => {
				if (ticket.current === mine) setChain(false)
			})
	}, [spark, seats, kept, seen, plainRoll, show])

	// A plain roll lets go of nothing (there is nothing kept); a new spark of two has no third lock.
	const count = seats.length
	useEffect(() => {
		setLocks((was) => (was.some((on, i) => on && i >= count) ? was.map((on, i) => on && i < count) : was))
	}, [count])

	return {
		seats,
		locks: kept,
		spinOf,
		spinning,
		landMs,
		busy: machine.busy || chain,
		stuck,
		turn,
		pick,
		drop,
		toggleLock,
		roll,
	}
}
