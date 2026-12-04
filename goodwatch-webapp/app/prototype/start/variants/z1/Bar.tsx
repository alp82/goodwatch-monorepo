// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z1: the one slim bar that sticks under the
// site's header. It has two faces and never shows both:
// - "taste": whenever something is loved and the panel's "You loved / Your taste" part is out of sight (the visitor
//   is up at the title card, or down in the sections under the stage). The loved posters as a tiny fan with hearts,
//   the taste as its trait words in their colors on one line, and a quiet "See recommendations" that scrolls to the
//   panel. A poster loved while the bar is the place in sight flies into this fan (MiniFan.tsx `home`), and the words
//   change here, so nothing is missed.
// - "name": y1's roll bar (the roll's name), for when the dice and the results' top edge have scrolled away and the
//   taste is in sight anyway (or nothing is loved yet, or the page is a member's).
// "Roll again" lives at the bar's right end on both faces, whenever the dice itself is out of sight. It is the
// view's amber fill unless the card that keeps the taste is on screen (`rollFill`): then it is an outline.
import { ArrowDownIcon } from "@heroicons/react/20/solid"
import { Fragment } from "react"
import type { SparkTitle } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { Die } from "./Dice"
import { MiniFan } from "./MiniFan"
import type { Word } from "./useTaste"

export type BarFace = "taste" | "name"

export function Bar({
	on,
	face,
	name,
	loved,
	words,
	reading,
	canRoll,
	rollFill,
	rollLabel,
	dieFace,
	onRoll,
	onSee,
}: {
	on: boolean
	face: BarFace
	/** The roll's name ("Pitch-black comedies"). */
	name: string
	/** Oldest first. */
	loved: readonly SparkTitle[]
	/** The taste's traits, in the sentence's order. */
	words: readonly Word[]
	/** A loved title's read is still on its way. */
	reading: boolean
	/** The dice is out of sight: the bar offers the roll. */
	canRoll: boolean
	rollFill: boolean
	rollLabel: string
	dieFace: number
	onRoll: () => void
	onSee: () => void
}) {
	const tab = on ? undefined : -1
	const said = words.map((word) => word.words).join(", ")
	return (
		<div className="z1-mini" aria-hidden={!on} data-z1-bar={on ? face : "off"} {...(on ? { "data-on": "" } : {})}>
			<div className="z1-wrap">
				<div className="z1-mini-in">
					{face === "taste" ? (
						<>
							{/* The fan is a picture of what the button beside it says; a press on it does the same. */}
							{/* biome-ignore lint/a11y/useKeyWithClickEvents: the button beside it is the control */}
							<span className="z1-mini-fan" onClick={onSee}>
								<MiniFan loved={loved} home />
							</span>
							<button
								type="button"
								className="z1-mini-taste"
								tabIndex={tab}
								aria-label={`Your taste${said ? `: ${said}` : ""}. See recommendations`}
								data-z1-see
								onClick={onSee}
							>
								<span className="z1-mini-words" aria-live="polite" {...(reading ? { "data-z1-reading": "" } : {})}>
									{words.length ? (
										words.map((word, i) => (
											<Fragment key={word.key}>
												{i ? <i aria-hidden>·</i> : null}
												<b style={{ color: word.ink }} data-z1-barword={word.key}>
													<span className="z1-mini-long">{word.words}</span>
													<span className="z1-mini-short">{word.label}</span>
												</b>
											</Fragment>
										))
									) : (
										<span className="z1-mini-wait">Reading your taste</span>
									)}
								</span>
								<span className="z1-mini-see">
									<span>See recommendations</span>
									<ArrowDownIcon aria-hidden />
								</span>
							</button>
						</>
					) : (
						<span className="z1-mini-name">{name}</span>
					)}
					{canRoll ? (
						<button
							type="button"
							className={primaryButtonClass(rollFill ? "pill" : "outline", "z1-mini-roll")}
							onClick={onRoll}
							tabIndex={tab}
							aria-label={rollLabel}
							data-z1-bar-roll={rollFill ? "fill" : "outline"}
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
