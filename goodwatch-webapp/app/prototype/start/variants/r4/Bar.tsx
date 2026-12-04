// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r4: the slim bar that sticks under the site's
// header. In z1 it had two faces (the taste, the roll's name); here the taste lives in the dock at the foot of the
// screen (Dock.tsx), so this is y1's roll bar again and nothing else: the roll's name and "Roll again", once the dice
// and the results' top edge have scrolled away while the stage is still there.
// "Roll again" is the view's amber fill unless something else is (`rollFill`: the dock's cap or the panel's card
// that keeps the taste is on screen): then it is an outline.
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Die } from "./Dice"

export function Bar({
	on,
	name,
	canRoll,
	rollFill,
	rollLabel,
	dieFace,
	onRoll,
}: {
	on: boolean
	/** The roll's name ("Pitch-black comedies"). */
	name: string
	/** The dice is out of sight: the bar offers the roll. */
	canRoll: boolean
	rollFill: boolean
	rollLabel: string
	dieFace: number
	onRoll: () => void
}) {
	const tab = on ? undefined : -1
	return (
		<div className="r4-mini" aria-hidden={!on} data-r4-bar={on ? "name" : "off"} {...(on ? { "data-on": "" } : {})}>
			<div className="r4-wrap">
				<div className="r4-mini-in">
					<span className="r4-mini-name">{name}</span>
					{canRoll ? (
						<button
							type="button"
							className={primaryButtonClass(rollFill ? "pill" : "outline", "r4-mini-roll")}
							onClick={onRoll}
							tabIndex={tab}
							aria-label={rollLabel}
							data-r4-bar-roll={rollFill ? "fill" : "outline"}
						>
							<Die face={dieFace} />
							<span>{rollLabel}</span>
						</button>
					) : null}
				</div>
			</div>
		</div>
	)
}
