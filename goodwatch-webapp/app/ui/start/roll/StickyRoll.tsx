// The slim bar that sticks under the site's header once the dice has scrolled away while the stage is still there:
// the roll's tags, compact, in their colors (a member's list by its name), and the dice's action.
import { Fragment } from "react"
import type { RollTag } from "~/domain/start-roll/roll"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Die } from "./Dice"
import { tagKey } from "./roll-model"

export function StickyRoll({
	on,
	name,
	tags,
	canRoll,
	rollLabel,
	rollDisabled = false,
	dieFace,
	onRoll,
}: {
	on: boolean
	/** What a member's list is called ("Continue watching"); the roll's name for screen readers. */
	name: string
	/** The roll's tags; none for a member's list. */
	tags: readonly RollTag[]
	/** The dice is out of sight: the bar offers its action. */
	canRoll: boolean
	rollLabel: string
	rollDisabled?: boolean
	dieFace: number
	onRoll: () => void
}) {
	return (
		<div className="roll-sticky" aria-hidden={!on} {...(on ? { "data-on": "" } : {})}>
			<div className="roll-wrap">
				<div className="roll-sticky-in">
					{tags.length ? (
						<span className="roll-sticky-name roll-sticky-tags" aria-label={name}>
							{tags.map((tag, i) => (
								<Fragment key={tagKey(tag)}>
									{i ? <i aria-hidden>+</i> : null}
									<b style={tag.hue ? { color: tag.hue } : undefined}>{tag.name}</b>
								</Fragment>
							))}
						</span>
					) : (
						<span className="roll-sticky-name">{name}</span>
					)}
					{canRoll ? (
						<button
							type="button"
							className={primaryButtonClass("pill", "roll-sticky-roll")}
							onClick={onRoll}
							disabled={rollDisabled}
							tabIndex={on ? undefined : -1}
							aria-label={rollLabel}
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
