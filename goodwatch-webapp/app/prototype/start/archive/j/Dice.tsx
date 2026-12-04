// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant j: the dice, the page's one amber button.
import { PIPS } from "./model"

const AT = [6, 12, 18]

/** A die showing `face` (1 to 6). */
export function Die({ face, className = "j-die" }: { face: number; className?: string }) {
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
 * The button. `turn` counts the rolls: each one tumbles the die (the die is keyed by it, so the tumble starts over).
 */
export function Dice({
	face,
	turn,
	busy,
	label = "Roll again",
	onRoll,
}: {
	face: number
	turn: number
	/** The next spark is still on its way. */
	busy: boolean
	label?: string
	onRoll: () => void
}) {
	return (
		<button
			type="button"
			className="j-dice"
			data-j-dice
			onClick={onRoll}
			aria-busy={busy || undefined}
			{...(busy ? { "data-busy": "" } : turn > 0 ? { "data-rolled": turn } : {})}
		>
			<span className="j-dice-disc">
				<Die key={turn} face={face} />
			</span>
			<span className="j-dice-label">{label}</span>
		</button>
	)
}
