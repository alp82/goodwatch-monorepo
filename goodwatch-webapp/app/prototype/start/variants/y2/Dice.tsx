// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y2: the dice, the page's one amber button. It
// just rolls (round 6: no second roll control anywhere).
import { PIPS } from "./model"

const AT = [6, 12, 18]

/** A die showing `face` (1 to 6). */
export function Die({ face, className = "y2-die" }: { face: number; className?: string }) {
	return (
		<svg viewBox="0 0 24 24" aria-hidden className={className}>
			<rect x="1.5" y="1.5" width="21" height="21" rx="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
			{(PIPS[face] ?? PIPS[5]).map((cell) => (
				<circle key={cell} cx={AT[cell % 3]} cy={AT[Math.floor(cell / 3)]} r="1.9" fill="currentColor" />
			))}
		</svg>
	)
}

/**
 * The big button. `turn` counts the rolls: each one tumbles the die (the button is keyed by it, so the tumble starts
 * over). `note` says what the next roll keeps.
 */
export function Dice({
	face,
	turn,
	busy,
	note,
	label = "Roll again",
	onRoll,
}: {
	face: number
	turn: number
	/** The next spark is still on its way. */
	busy: boolean
	note: string | null
	label?: string
	onRoll: () => void
}) {
	return (
		<button
			type="button"
			className="y2-dice"
			data-y2-dice
			onClick={onRoll}
			aria-busy={busy || undefined}
			{...(busy ? { "data-busy": "" } : turn > 0 ? { "data-rolled": turn } : {})}
		>
			<span className="y2-dice-disc">
				<Die key={turn} face={face} />
			</span>
			<span className="y2-dice-words">
				<span className="y2-dice-label">{label}</span>
				{note && <span className="y2-dice-sub">{note}</span>}
			</span>
		</button>
	)
}
