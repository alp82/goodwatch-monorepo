// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant m: the room's light for the spark on show (from d).
// The room's own color grade (ui/start/lighting: full-size layers over the painting that blend with it and crossfade
// by opacity, placed by start.css's `.start-grade`), with one change: a word that has no tuned grade (a trope's
// color) tints the room more softly than a search's reading does today (the stock strength turns the room hot
// orange). A grade's layers mount at 0 the first time it is used and fade in two frames later; the first one is on
// from the server's HTML.
import { useEffect, useState } from "react"
import { type Grade, type Layer, REST_DIM, layersOf } from "~/ui/start/lighting/grades"

/** A word's own color over the room: soft-light at this strength (grades.ts uses 0.72 for a search). */
const WORD_LIGHT = 0.5
/** The grades kept mounted, the latest last. */
const KEPT = 8

/** Grades that share their layers mount once (mystery looks like crime). */
const keyOf = (grade: Exclude<Grade, null>) => (grade === "mystery" ? "mysterious" : grade)

const layersFor = (grade: Exclude<Grade, null>): readonly Layer[] =>
	grade.startsWith("color:")
		? [{ bg: grade.slice(6), blend: "soft-light", o: WORD_LIGHT }]
		: layersOf(grade)

export function Light({ grade }: { grade: Grade }) {
	const target = grade === null ? null : keyOf(grade)
	// The first spark's light is in the server's HTML: the room is lit in its color from the first paint.
	const [mounted, setMounted] = useState<Exclude<Grade, null>[]>(() => (target ? [target] : []))
	const [on, setOn] = useState<Grade>(target)
	const ready = target !== null && mounted.includes(target)
	useEffect(() => {
		if (target === null) {
			setOn(null)
			return
		}
		if (!ready) {
			setMounted((m) => (m.includes(target) ? m : [...m.slice(1 - KEPT), target]))
			return
		}
		// One paint at 0 first, so the fade runs.
		let second = 0
		const first = requestAnimationFrame(() => {
			second = requestAnimationFrame(() => setOn(target))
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
					style={{ background: layer.bg, mixBlendMode: layer.blend, opacity: on ? 0 : layer.o }}
				/>
			))}
			{mounted.flatMap((g) =>
				layersFor(g).map((layer, i) => (
					<div
						// biome-ignore lint/suspicious/noArrayIndexKey: a grade's layers are fixed
						key={`${g}-${i}`}
						style={{ background: layer.bg, mixBlendMode: layer.blend, opacity: on === g ? layer.o : 0 }}
					/>
				)),
			)}
		</div>
	)
}
