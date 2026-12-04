// The taste inside the dock's risen tray: the loved posters and the taste as columns, one per trait: the sentence's
// small words above each big trait word in the trait's own color ("You often go for / witty / stories", "just as
// often about / crime"). Read across, the columns say the read's sentence. Each trait's words are a button: pointing
// at it (a tap on a phone) shows which recommendations have the trait; its mark stands under its column, where its
// line starts.
// - A wide screen's tray (`TrayRead`): the posters as a small fan in the middle, and one short line per trait down
//   from the fan to its column. The lines need no measuring: the columns share the block's width evenly, so a
//   column's middle is a fixed share of it. The drawing stretches with the block (its strokes don't).
// - A phone's sheet: the posters small and upright in the heading's own line (`SheetHand`), the columns set left and
//   close under it (`SheetColumns`).
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, Fragment, type PointerEvent } from "react"
import type { RollTitle } from "~/domain/start-roll/roll"
import { LovedFan } from "./LovedFan"
import type { FlightHome } from "./flight"
import { type Segment, trayWordSize } from "./segments"
import type { TraitBinding } from "./useTrait"

type Pointing = {
	/** The trait that is pointed at (useTrait.ts), and what makes a trait's words its button. */
	active: string | null
	bind: (key: string) => TraitBinding
	onLeave: (event: PointerEvent) => void
}

function Columns({
	segments,
	active,
	bind,
	onLeave,
	className = "",
}: Pointing & { segments: readonly Segment[]; className?: string }) {
	return (
		<p
			className={`taste-read-cols ${className}`}
			aria-live="polite"
			style={{ "--roll-tn": segments.length } as CSSProperties}
			data-start-size={trayWordSize(segments)}
			{...(active ? { "data-start-active": active } : {})}
			onPointerLeave={onLeave}
		>
			{segments.map((segment, i) => {
				const on = active === segment.key ? { "data-start-on": "" } : {}
				return (
					<Fragment key={segment.key}>
						<span className="taste-read-pre" style={{ gridColumn: i + 1 }} {...on}>
							{segment.pre}{" "}
						</span>
						<button
							type="button"
							className="taste-read-body taste-read-say"
							style={{ gridColumn: i + 1 }}
							{...on}
							{...bind(segment.key)}
						>
							<b className="taste-read-word font-display" style={{ color: segment.ink }}>
								{segment.word}
							</b>
							{segment.post ? <span className="taste-read-post"> {segment.post}</span> : null}{" "}
						</button>
						{/* The trait's mark, under its column: where its line starts. */}
						<i
							aria-hidden
							className="taste-read-mark"
							style={{ gridColumn: i + 1, background: segment.ink }}
							data-start-mark={segment.key}
							{...on}
						/>
					</Fragment>
				)
			})}
		</p>
	)
}

/** The lines' drawing: 100 wide, this tall; stretched to the block. */
const LINES_HEIGHT = 40

export function TrayRead({
	loved,
	segments,
	reading,
	flight,
	onRemove,
	...pointing
}: Pointing & {
	/** Oldest first. */
	loved: readonly RollTitle[]
	segments: readonly Segment[]
	/** A newly loved title's read is on its way. */
	reading: boolean
	/** The tray is where a loved poster flies to just now. */
	flight: FlightHome | null
	onRemove: (title: RollTitle) => void
}) {
	const n = segments.length
	const mid = (n - 1) / 2
	/** A column's middle, in hundredths of the block's width. */
	const xOf = (i: number) => ((2 * i + 1) / (2 * n)) * 100
	return (
		<div className="taste-read" {...(reading ? { "data-start-reading": "" } : {})}>
			<div className="taste-read-fan">
				<div
					className="taste-read-hand"
					style={{ "--roll-gn": Math.max(0, loved.length - 1) } as CSSProperties}
				>
					<LovedFan loved={loved} flight={flight} onRemove={onRemove} />
					{/* The hand's one heart. */}
					<HeartIcon aria-hidden className="taste-read-heart" />
				</div>
			</div>
			<div className="taste-read-lines" aria-hidden>
				{n > 0 && (
					<svg viewBox={`0 0 100 ${LINES_HEIGHT}`} preserveAspectRatio="none">
						{segments.map((segment, i) => {
							const from = 50 + (i - mid) * 1.6
							const to = xOf(i)
							return (
								<path
									key={segment.key}
									d={`M${from} 0C${from} ${LINES_HEIGHT * 0.62} ${to} ${LINES_HEIGHT * 0.38} ${to} ${LINES_HEIGHT}`}
									stroke={segment.ink}
								/>
							)
						})}
					</svg>
				)}
				{segments.map((segment, i) => (
					<i key={segment.key} style={{ left: `${xOf(i)}%`, background: segment.ink }} />
				))}
			</div>
			{n > 0 ? (
				<Columns segments={segments} {...pointing} />
			) : (
				<p className="taste-read-wait">Reading your taste</p>
			)}
		</div>
	)
}

/** The sheet's loved posters: small and upright, for the heading's own line. */
export function SheetHand({
	loved,
	flight,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly RollTitle[]
	flight: FlightHome | null
	onRemove: (title: RollTitle) => void
}) {
	return (
		<div
			className="taste-compact-hand"
			style={{ "--roll-gn": Math.max(0, loved.length - 1) } as CSSProperties}
		>
			<LovedFan loved={loved} flight={flight} flat onRemove={onRemove} />
			<HeartIcon aria-hidden className="taste-compact-heart" />
		</div>
	)
}

/** The sheet's taste: the same columns, set left and close together, without the fan's lines. */
export function SheetColumns({
	segments,
	reading,
	...pointing
}: Pointing & { segments: readonly Segment[]; reading: boolean }) {
	if (!segments.length)
		return <p className="taste-read-wait taste-compact-wait">Reading your taste</p>
	return (
		<div className="taste-compact" {...(reading ? { "data-start-reading": "" } : {})}>
			<Columns segments={segments} className="taste-compact-cols" {...pointing} />
		</div>
	)
}
