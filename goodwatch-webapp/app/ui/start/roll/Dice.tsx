// The dice: the page's one loud control. A press rolls a new roll; on a member's list it shuffles the list.
import { useTransition } from "react"
import { PIPS } from "./roll-model"

const AT = [6, 12, 18]

/** A die showing `face` (1 to 6). */
export function Die({ face, className = "roll-die" }: { face: number; className?: string }) {
	return (
		<svg viewBox="0 0 24 24" aria-hidden className={className}>
			<rect
				x="1.5"
				y="1.5"
				width="21"
				height="21"
				rx="5.5"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
			/>
			{(PIPS[face] ?? PIPS[5]).map((cell) => (
				<circle
					key={cell}
					cx={AT[cell % 3]}
					cy={AT[Math.floor(cell / 3)]}
					r="1.9"
					fill="currentColor"
				/>
			))}
		</svg>
	)
}

/**
 * The big button. `turn` counts the rolls: each one tumbles the die (it is keyed by the turn, so the tumble starts
 * over). `note` says what the next roll keeps.
 */
export function Dice({
	face,
	turn,
	busy,
	note,
	label,
	disabled = false,
	onRoll,
}: {
	face: number
	turn: number
	/** The next roll is still on its way. */
	busy: boolean
	note: string | null
	label: string
	/** Nothing to roll (a member's list with fewer than two titles). */
	disabled?: boolean
	onRoll: () => void
}) {
	// Paint just the existing busy face while React prepares the reel and posters.
	const [pending, roll] = useTransition()
	const waiting = busy || pending
	return (
		<button
			type="button"
			className="roll-dice"
			data-start-dice=""
			onClick={() => roll(onRoll)}
			disabled={disabled}
			aria-busy={waiting || undefined}
			{...(waiting ? { "data-busy": "" } : turn > 0 ? { "data-rolled": turn } : {})}
		>
			<span className="roll-dice-disc">
				<Die key={turn} face={face} />
			</span>
			<span className="roll-dice-words">
				<span className="roll-dice-label">{label}</span>
				{note && <span className="roll-dice-sub">{note}</span>}
			</span>
		</button>
	)
}
