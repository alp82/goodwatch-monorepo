// The room's color grade (grades.ts has the tables and what lights the room): full-size color layers inside the
// camera box, between the room and the night, that blend with the painting under them. Only opacity changes (0.6 s,
// start.css), so a change of grade is a crossfade.
//
// The resting dim is in the server's HTML and shows while no grade is on. A grade's layers mount the first time it is
// used (at opacity 0, faded in two frames after they commit) and stay, so going back to it is a crossfade too; only
// the last few grades stay mounted (a visitor can roll through many colors). The layers sit in a wrapper that makes
// no stacking context, so they blend with the room.
import { useEffect, useRef, useState } from "react"
import { type Grade, REST_DIM, layersOf } from "./grades"

/** The grades kept mounted, the latest last. */
const GRADES_KEPT = 8

/** Grades that share their layers mount once (mystery looks like crime). */
const layerKey = (grade: Exclude<Grade, null>) => (grade === "mystery" ? "mysterious" : grade)

export function RoomGrade({ grade }: { grade: Grade }) {
	const target = grade === null ? null : layerKey(grade)
	const [mounted, setMounted] = useState<Exclude<Grade, null>[]>([])
	const [on, setOn] = useState<Grade>(null)
	/** Grades whose layers have painted at 0 at least once, so they can fade in at once. */
	const painted = useRef(new Set<string>())
	const ready = target !== null && mounted.includes(target)
	// Mounting: a grade used for the first time adds its layers at 0; the grade on show stays meanwhile.
	useEffect(() => {
		if (target && !mounted.includes(target))
			setMounted((m) => {
				if (m.includes(target)) return m
				// The oldest grades leave; they fade in from 0 again if they come back.
				const kept = m.slice(1 - GRADES_KEPT)
				for (const grade of m) if (!kept.includes(grade)) painted.current.delete(grade)
				return [...kept, target]
			})
	}, [target, mounted])
	// Activating, once the target's layers have committed: new layers wait two frames (one paint at 0), so the
	// fade runs. Only a change of target cancels the wait.
	useEffect(() => {
		if (target === null) {
			setOn(null)
			return
		}
		if (!ready) return
		if (painted.current.has(target)) {
			setOn(target)
			return
		}
		let second = 0
		const first = requestAnimationFrame(() => {
			second = requestAnimationFrame(() => {
				painted.current.add(target)
				setOn(target)
			})
		})
		return () => {
			cancelAnimationFrame(first)
			cancelAnimationFrame(second)
		}
	}, [target, ready])
	return (
		<div aria-hidden className="start-grade" data-grade={on ?? "none"}>
			{REST_DIM.map((layer, i) => (
				<div
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed layers
					key={`rest-${i}`}
					style={{
						background: layer.bg,
						mixBlendMode: layer.blend,
						opacity: on ? 0 : layer.o,
					}}
				/>
			))}
			{mounted.flatMap((g) =>
				layersOf(g).map((layer, i) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: a grade's layers are fixed
						key={`${g}-${i}`}
						style={{
							background: layer.bg,
							mixBlendMode: layer.blend,
							opacity: on === g ? layer.o : 0,
						}}
					/>
				)),
			)}
		</div>
	)
}
