// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2, "Three columns": the lines from the fan
// down to the columns. Exactly one per trait, thin, gently curved, in the trait's color, ending in a bead at the
// head of its column. Nothing else in the section is tied by a line: the column under the bead is the explanation.
// Nothing is measured. The strip is as wide as the columns plus one gap (r2.css `.r2-lines`), so three columns'
// middles stand at 1/6, 3/6 and 5/6 of it, and two centered columns' at 1/3 and 2/3, whatever the width; the drawing
// stretches to the strip (the strokes keep their width).
import type { CSSProperties } from "react"

/** The drawing's own width and height. */
const W = 600
const H = 100
/** How far apart the lines leave the fan, in the drawing's units (about 2.5% of the strip). */
const SPREAD = 16

/** A column's middle, in the drawing's units. */
export const middleOf = (at: number, count: number) => (W / 6) * (count === 2 ? 2 + at * 2 : 1 + at * 2)

export function Lines({
	lines,
	hot,
}: {
	/** One per column, left to right: its trait and its color; `null`: nothing loved yet, three quiet lines. */
	lines: readonly { key: string; ink: string }[] | null
	/** The trait that is pointed at. */
	hot: string | null
}) {
	const drawn = lines ?? [
		{ key: "ghost-0", ink: "" },
		{ key: "ghost-1", ink: "" },
		{ key: "ghost-2", ink: "" },
	]
	const count = drawn.length
	return (
		<div className="r2-lines" aria-hidden data-r2-lines={lines ? count : "ghost"}>
			<svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" focusable="false">
				{drawn.map((line, at) => {
					const from = W / 2 + (at - (count - 1) / 2) * SPREAD
					const to = middleOf(at, count)
					return (
						<path
							key={line.key}
							className="r2-line-path"
							d={`M${from} 0C${from} 62 ${to} 36 ${to} ${H}`}
							style={{ "--r2-ink": line.ink || undefined, "--i": at } as CSSProperties}
							vectorEffect="non-scaling-stroke"
							{...(hot === line.key ? { "data-r2-hot": "" } : {})}
						/>
					)
				})}
			</svg>
			{drawn.map((line, at) => (
				<i
					key={line.key}
					className="r2-line-bead"
					style={{ left: `${(middleOf(at, count) / W) * 100}%`, "--r2-ink": line.ink || undefined, "--i": at } as CSSProperties}
					{...(hot === line.key ? { "data-r2-hot": "" } : {})}
				/>
			))}
		</div>
	)
}
