// One reel of the roll: a box of fixed height that shows one row. When `id` changes, the row on show rolls up and
// out, a few others flick past, and the new one lands (roll.css `.roll-reel`: transform only; reduced motion fades
// instead). The rows that leave are drawn with `live` false and hidden from screen readers.
import { type CSSProperties, type ReactNode, useEffect, useState } from "react"

type Rolling<T> = { from: T; past: readonly T[] }

/** ms after which a reel settles even if its animation's end never came (a tab in the background). */
const SETTLE_AFTER = 1600

export function TagReel<T>({
	id,
	value,
	past = [],
	row,
	className = "",
}: {
	/** What is on show: a change rolls the reel. */
	id: string
	value: T
	/** What flicks past between the old row and the new one. */
	past?: readonly T[]
	row: (value: T, live: boolean) => ReactNode
	className?: string
}) {
	const [state, setState] = useState<{
		id: string
		value: T
		turn: number
		rolling: Rolling<T> | null
	}>({ id, value, turn: 0, rolling: null })
	// A new id: remember what was on show and roll (state set while rendering, so no frame shows the new row at rest).
	if (state.id !== id)
		setState({ id, value, turn: state.turn + 1, rolling: { from: state.value, past } })
	// The same id with a new value (pass a stable one): what will leave on the next roll is what shows now.
	else if (state.value !== value) setState({ ...state, value })
	const rolling = state.id === id ? state.rolling : { from: state.value, past }
	const turn = state.id === id ? state.turn : state.turn + 1
	const done = () => setState((was) => (was.rolling ? { ...was, rolling: null } : was))
	useEffect(() => {
		if (!state.rolling) return
		const timer = window.setTimeout(done, SETTLE_AFTER)
		return () => window.clearTimeout(timer)
	}, [state.rolling])
	const above = rolling ? 1 + rolling.past.length : 0
	return (
		<div className={`roll-reel ${className}`} {...(rolling ? { "data-rolling": "" } : {})}>
			<div
				key={turn}
				className="roll-reel-strip"
				style={{ "--roll-rows": above } as CSSProperties}
				onAnimationEnd={(event) => {
					if (event.target === event.currentTarget) done()
				}}
			>
				{rolling && (
					<div className="roll-reel-row" aria-hidden>
						{row(rolling.from, false)}
					</div>
				)}
				{rolling?.past.map((item, i) => (
					// oxlint-disable-next-line react/no-array-index-key -- the rows flick past once, in order
					<div key={i} className="roll-reel-row roll-reel-ghost" aria-hidden>
						{row(item, false)}
					</div>
				))}
				<div className="roll-reel-row">{row(value, true)}</div>
			</div>
		</div>
	)
}
