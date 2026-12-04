// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r4: the slim bar that sticks under the site's
// header. In z1 it had two faces (the taste, the roll's name); here the taste lives in the dock at the foot of the
// screen (Dock.tsx), so this is y1's roll bar again and nothing else: the roll's name and "Roll again", once the dice
// and the results' top edge have scrolled away while the stage is still there.
// "Roll again" is the view's amber fill unless something else is (`rollFill`: the dock's cap or the panel's card
// that keeps the taste is on screen): then it is an outline.
// Round 9: the roll's name only repeated its tags, so the bar shows the tags themselves, compact, in their colors (a
// member's own list still stands by its name).
import { Fragment } from "react"
import type { SparkPart } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Die } from "./Dice"

export function Bar({
	on,
	name,
	parts,
	canRoll,
	rollFill,
	rollLabel,
	dieFace,
	onRoll,
}: {
	on: boolean
	/** What a member's list is called ("Continue watching"); the roll's name for screen readers. */
	name: string
	/** The roll's tags; none for a member's list. */
	parts: readonly SparkPart[]
	/** The dice is out of sight: the bar offers the roll. */
	canRoll: boolean
	rollFill: boolean
	rollLabel: string
	dieFace: number
	onRoll: () => void
}) {
	const tab = on ? undefined : -1
	return (
		<div className="t-mini" aria-hidden={!on} data-t-bar={on ? "name" : "off"} {...(on ? { "data-on": "" } : {})}>
			<div className="t-wrap">
				<div className="t-mini-in">
					{parts.length ? (
						<span className="t-mini-name t-mini-tags" aria-label={name}>
							{parts.map((part, i) => (
								<Fragment key={`${part.kind}:${part.key}`}>
									{i ? <i aria-hidden>+</i> : null}
									<b style={part.hue ? { color: part.hue } : undefined}>{part.name}</b>
								</Fragment>
							))}
						</span>
					) : (
						<span className="t-mini-name">{name}</span>
					)}
					{canRoll ? (
						<button
							type="button"
							className={primaryButtonClass(rollFill ? "pill" : "outline", "t-mini-roll")}
							onClick={onRoll}
							tabIndex={tab}
							aria-label={rollLabel}
							data-t-bar-roll={rollFill ? "fill" : "outline"}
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
