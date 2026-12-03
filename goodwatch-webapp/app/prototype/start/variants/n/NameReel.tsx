// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: the name and the line roll like a reel
// (variant h's reel of words). A box of fixed height that shows one row. When `id` changes, the row on show rolls up
// and out, a few others flick past, and the new one lands (n.css `n-roll`: transform only; reduced motion fades
// instead). The rows that leave are drawn with `live` false and hidden from screen readers, so the page keeps one H1.
import { type CSSProperties, type ReactNode, useEffect, useState } from "react"

type Rolling<T> = { from: T; past: readonly T[] }

export function NameReel<T>({
	id,
	value,
	past = [],
	row,
	className = "",
	delay,
	quick = false,
}: {
	/** What is on show: a change rolls the reel. */
	id: string
	value: T
	/** What flicks past between the old row and the new one. */
	past?: readonly T[]
	row: (value: T, live: boolean) => ReactNode
	className?: string
	/** ms before this reel starts (after a roll of the dice the words follow the reels). */
	delay?: number
	/** A reel was turned by hand: the words follow at once, in one short step. */
	quick?: boolean
}) {
	const [state, setState] = useState<{ id: string; value: T; turn: number; rolling: Rolling<T> | null }>({
		id,
		value,
		turn: 0,
		rolling: null,
	})
	// A new id: remember what was on show and roll (state set while rendering, so no frame shows the new row at rest).
	if (state.id !== id)
		setState({ id, value, turn: state.turn + 1, rolling: { from: state.value, past } })
	// The same id with a new value (pass a stable one): what will leave on the next roll is what shows now.
	else if (state.value !== value) setState({ ...state, value })
	const rolling = state.id === id ? state.rolling : { from: state.value, past }
	const turn = state.id === id ? state.turn : state.turn + 1
	const done = () => setState((s) => (s.rolling ? { ...s, rolling: null } : s))
	// Should the animation's end never come (a tab in the background), the reel still settles.
	useEffect(() => {
		if (!state.rolling) return
		const timer = window.setTimeout(done, 2400)
		return () => window.clearTimeout(timer)
	}, [state.rolling])
	const above = rolling ? 1 + rolling.past.length : 0
	return (
		<div
			className={`n-roll ${className}`}
			{...(rolling ? { "data-rolling": "" } : {})}
			{...(quick ? { "data-quick": "" } : {})}
		>
			<div
				key={turn}
				className="n-roll-strip"
				style={
					{
						"--n-rows": above,
						...(delay !== undefined ? { "--n-delay": `${delay}ms` } : {}),
					} as CSSProperties
				}
				onAnimationEnd={(event) => {
					if (event.target === event.currentTarget) done()
				}}
			>
				{rolling && (
					<div className="n-roll-row" aria-hidden>
						{row(rolling.from, false)}
					</div>
				)}
				{rolling?.past.map((item, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the rows flick past once, in order
					<div key={i} className="n-roll-row n-roll-ghost" aria-hidden>
						{row(item, false)}
					</div>
				))}
				<div className="n-roll-row">{row(value, true)}</div>
			</div>
		</div>
	)
}
