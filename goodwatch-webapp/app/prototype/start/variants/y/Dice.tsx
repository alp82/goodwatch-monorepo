// PROTOTYPE (start page, round 5) - throwaway, never merge. variant y: the dice, the page's one amber button, and
// (once the visitor's taste can choose a roll) the quiet control beside it.
import { HeartIcon } from "@heroicons/react/20/solid"
import { PIPS } from "./model"

const AT = [6, 12, 18]

/** A die showing `face` (1 to 6). */
export function Die({ face, className = "y-die" }: { face: number; className?: string }) {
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
			className="y-dice"
			data-y-dice
			onClick={onRoll}
			aria-busy={busy || undefined}
			{...(busy ? { "data-busy": "" } : turn > 0 ? { "data-rolled": turn } : {})}
		>
			<span className="y-dice-disc">
				<Die key={turn} face={face} />
			</span>
			<span className="y-dice-words">
				<span className="y-dice-label">{label}</span>
				{note && <span className="y-dice-sub">{note}</span>}
			</span>
		</button>
	)
}

/**
 * "Roll something for me": the roll chosen by what the loved titles share. Quiet beside the dice (an outline, never
 * a second amber fill); on a narrow screen it says "For me".
 */
export function ForMe({
	busy,
	onRoll,
	className = "",
	tabIndex,
}: {
	/** The spark is on its way. */
	busy: boolean
	onRoll: () => void
	className?: string
	tabIndex?: number
}) {
	return (
		<button
			type="button"
			className={`y-forme ${className}`}
			data-y-forme
			aria-label="Roll something for me"
			title="A roll whose tags fit what you loved"
			aria-busy={busy || undefined}
			tabIndex={tabIndex}
			onClick={onRoll}
		>
			<HeartIcon aria-hidden />
			<span className="y-forme-long">Roll something for me</span>
			<span className="y-forme-short">For me</span>
		</button>
	)
}
