// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: the row of reels.
// Two or three big reels side by side (rows on a phone), each on its own wheel:
// - a reel's wheel is the tag it shows plus everything the kit's tag choices say it can become with the other reels
//   as they are, read as soon as the spark is on show, so a turn lands at once. The wheel stays as it is while its
//   own reel turns (every stop stays a real spark); when another reel changes, it is read again.
// - a tap on a reel's word (or on its kind) opens that reel's list (Chooser.tsx);
// - a spark of two can take a third reel ("+"); a reel of three can be taken away where the other two make a spark.
// The block is as tall with two reels as with three, so nothing under it moves; on a wide screen the reels glide
// to their new places when one comes or goes (transform only).
import { PlusIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { type Spark, type SparkPart, sparkOfChoice, useTagChoices } from "~/prototype/start/kit"
import { BigReel, type Stop } from "./BigReel"
import { Chooser } from "./Chooser"
import { FLAT_MEDIA, LIST_STOPS, WHEEL_STOPS, partKey, reducedMotion } from "./model"
import type { Reels } from "./useReels"

/** The reel whose list is open: its place, "add" for a third reel, or none. */
export type Open = number | "add" | null

/** A layout effect in the browser; nothing on the server (where there is no layout to read). */
const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

/** Whether the reels lie down (a phone). The server and the first paint say no; n.css lays them out either way. */
function useFlat(): boolean {
	const [flat, setFlat] = useState(false)
	useEffect(() => {
		const media = window.matchMedia(FLAT_MEDIA)
		const read = () => setFlat(media.matches)
		read()
		media.addEventListener("change", read)
		return () => media.removeEventListener("change", read)
	}, [])
	return flat
}

type Wheel = { stops: Stop[]; built: boolean }

function ReelSeat({
	spark,
	part,
	seat,
	count,
	reels,
	flat,
	turn,
	open,
	onOpen,
}: {
	spark: Spark
	part: SparkPart
	seat: number
	count: number
	reels: Reels
	flat: boolean
	turn: number
	open: boolean
	onOpen: (seat: number) => void
}) {
	const key = partKey(part)
	const slot = spark.parts.findIndex((p) => partKey(p) === key)
	// Read as soon as the reel shows the tag: turning it never waits.
	const answer = useTagChoices(spark.id, slot < 0 ? null : slot, { limit: WHEEL_STOPS })
	// biome-ignore lint/correctness/useExhaustiveDependencies: a spark's tag is the same tag for the spark's life
	const here = useMemo<Stop>(() => ({ key, part, sparkId: spark.id, spark }), [key, spark])
	const [wheel, setWheel] = useState<Wheel>(() => ({ stops: [here], built: false }))
	// The wheel holds while the spark on show is one of its stops: the reel was turned along it, nothing else moved.
	const valid = wheel.built && wheel.stops.some((stop) => stop.sparkId === spark.id && stop.key === key)
	const ready = slot >= 0 && !answer.loading && !answer.failed
	let stops = wheel.stops
	if (!valid && ready) {
		const keys = new Set([key])
		stops = [here]
		for (const choice of answer.choices) {
			const k = partKey(choice.part)
			if (keys.has(k)) continue
			keys.add(k)
			stops.push({ key: k, part: choice.part, sparkId: choice.sparkId, spark: sparkOfChoice(choice) })
		}
		setWheel({ stops, built: true })
	}

	// Whether the reel can be taken away: known from the last answer, so the button doesn't blink while one loads.
	const [away, setAway] = useState<{ id: string; can: boolean }>({ id: "", can: false })
	if (ready && away.id !== spark.id) setAway({ id: spark.id, can: answer.remove !== null })
	const canDrop = count === 3 && (ready ? answer.remove !== null : away.can)

	const [born] = useState(turn)
	return (
		<BigReel
			seat={seat}
			stop={here}
			stops={stops}
			fresh={valid || ready}
			flat={flat}
			spin={reels.spinOf(seat)}
			locked={!!reels.locks[seat]}
			open={open}
			isNew={born > 0}
			onTurn={(stop) => reels.turn(seat, stop)}
			onOpen={() => onOpen(seat)}
			onLock={() => reels.toggleLock(seat)}
			onRemove={
				canDrop
					? () => {
							if (ready && answer.remove) reels.drop(seat, sparkOfChoice(answer.remove))
						}
					: null
			}
		/>
	)
}

export function ReelsRow({
	spark,
	reels,
	turn,
	open,
	onOpen,
}: {
	/** The spark on show. */
	spark: Spark
	reels: Reels
	/** 0 for the server's spark: a reel that comes later comes in with motion. */
	turn: number
	open: Open
	onOpen: (open: Open) => void
}) {
	const flat = useFlat()
	const box = useRef<HTMLDivElement>(null)
	const seats = reels.seats
	const count = seats.length
	// Whether a third tag goes with these two (and the list for it, ready before it is asked for).
	const third = useTagChoices(spark.id, count < 3 ? "add" : null, { limit: LIST_STOPS })
	const canAdd = count < 3 && !third.failed && (third.loading || third.choices.length > 0)

	// A reel came or went: the others glide from where they stood.
	const stood = useRef<{ width: number; at: number[] }>({ width: 0, at: [] })
	useLayout(() => {
		const row = box.current
		if (!row) return
		const left = row.getBoundingClientRect().left
		const els = Array.from(row.querySelectorAll<HTMLElement>("[data-n-reel]"))
		const at = els.map((el) => left + el.offsetLeft)
		const was = stood.current
		if (was.width === window.innerWidth && !flat && !reducedMotion())
			els.forEach((el, i) => {
				const dx = was.at[i] === undefined ? 0 : was.at[i] - at[i]
				if (Math.abs(dx) > 1)
					el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
						duration: 420,
						easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
					})
			})
		stood.current = { width: window.innerWidth, at }
	}, [count, flat])

	const toggle = (seat: number | "add") => onOpen(open === seat ? null : seat)
	const openPart = typeof open === "number" ? (seats[open] ?? null) : null
	const openSlot =
		open === "add"
			? count < 3
				? "add"
				: null
			: openPart
				? spark.parts.findIndex((p) => partKey(p) === partKey(openPart))
				: null

	return (
		<div className="n-reels-box" data-start-obstacle="">
			<div ref={box} className="n-reels" data-n-reels={count} style={{ "--n-count": count } as CSSProperties}>
				{seats.map((part, seat) => (
					<ReelSeat
						// biome-ignore lint/suspicious/noArrayIndexKey: a reel is its place
						key={seat}
						spark={spark}
						part={part}
						seat={seat}
						count={count}
						reels={reels}
						flat={flat}
						turn={turn}
						open={open === seat}
						onOpen={toggle}
					/>
				))}
				{count < 3 && (
					<button
						type="button"
						className="n-add"
						aria-haspopup="dialog"
						aria-expanded={open === "add"}
						aria-label={canAdd ? "Add a third tag" : "Nothing more goes with these two tags"}
						title={canAdd ? "Add a third tag" : undefined}
						disabled={!canAdd}
						data-n-add=""
						onClick={() => toggle("add")}
					>
						<i aria-hidden>
							<PlusIcon />
						</i>
						<span className="n-add-long">{canAdd ? "Add a third tag" : "Nothing more goes with these two"}</span>
						<span className="n-add-short">Add</span>
					</button>
				)}
			</div>
			{openSlot !== null && openSlot !== -1 && (
				<Chooser
					key={`${spark.id}:${open}`}
					spark={spark}
					slot={openSlot}
					part={openPart}
					anchor={() =>
						box.current?.querySelector<HTMLElement>(
							open === "add" ? "[data-n-add]" : `[data-n-reel="${open}"]`,
						) ?? null
					}
					onPick={(next, part) => {
						onOpen(null)
						reels.pick(open === "add" ? "add" : (open as number), next, part)
					}}
					onDrop={(next) => {
						onOpen(null)
						reels.drop(open as number, next)
					}}
					onClose={() => onOpen(null)}
				/>
			)}
		</div>
	)
}
