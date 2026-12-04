// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: the dice, the page's one amber button.
import { PIPS } from "./model"

const AT = [6, 12, 18]

/** A die showing `face` (1 to 6). */
export function Die({ face, className = "n-die" }: { face: number; className?: string }) {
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
 * The big button under the reels. `turn` counts the rolls: each one tumbles the die (keyed by it, so the tumble
 * starts over). `note` says what the next roll keeps. `stuck` counts the presses that could turn nothing (every reel
 * is kept): the button shakes its head.
 */
export function Dice({
	face,
	turn,
	busy,
	stuck = 0,
	note,
	label = "Roll again",
	onRoll,
}: {
	face: number
	turn: number
	/** The next spark is still on its way. */
	busy: boolean
	stuck?: number
	note: string | null
	label?: string
	onRoll: () => void
}) {
	return (
		<button
			type="button"
			className="n-dice"
			data-n-dice
			onClick={onRoll}
			aria-busy={busy || undefined}
			{...(busy ? { "data-busy": "" } : turn > 0 ? { "data-rolled": turn } : {})}
		>
			<span key={`stuck-${stuck}`} className="n-dice-in" {...(stuck > 0 ? { "data-stuck": "" } : {})}>
				<span className="n-dice-disc">
					<Die key={turn} face={face} />
				</span>
				<span className="n-dice-words">
					<span className="n-dice-label">{label}</span>
					{note && <span className="n-dice-sub">{note}</span>}
				</span>
			</span>
		</button>
	)
}
