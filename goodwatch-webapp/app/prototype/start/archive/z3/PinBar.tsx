// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3, "Row, taste, row": the pinned bar.
// One bar under the site's header, for everything that must stay in reach once it has scrolled away:
// - the dice is gone: the roll's name and "Roll again" at the bar's right end (variant y1's roll bar);
// - the band is gone too, and something is loved: the band itself is pinned here. The loved posters in small at its
//   left (the row they stand in is out of view by then; a press goes back to it), the taste's sentence with its
//   hued words (a phone: the trait words alone), "Keep this taste" once three are loved, and the dice.
// So the taste is always in view, and with it the two things to do next. The dice stays the one amber fill; the
// sign-up is the site's light button.
// It hangs from the page's body (the painted stage is a container, where a fixed box would be the stage's own).
import { ArrowRightIcon, HeartIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { Fragment, useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { type SparkTitle, recKey } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { type BandTaste, piecesOf } from "./Band"
import { Die } from "./Dice"

export type PinMode = "off" | "roll" | "taste"

export function PinBar({
	mode,
	name,
	face,
	rollLabel,
	onRoll,
	loved,
	taste,
	traits,
	enough,
	lit,
	onHot,
	onBack,
}: {
	mode: PinMode
	/** The roll's name. */
	name: string
	face: number
	rollLabel: string
	onRoll: () => void
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: BandTaste
	/** The read's traits as short standalone words, for a phone. */
	traits: readonly { key: string; label: string; hue: string }[]
	/** Three are loved: the sign-up is offered. */
	enough: boolean
	lit: readonly string[]
	onHot: (word: string | null) => void
	/** Back to the rows. */
	onBack: () => void
}) {
	const [body, setBody] = useState<HTMLElement | null>(null)
	useEffect(() => setBody(document.body), [])
	const pieces = useMemo(() => piecesOf(taste.parts), [taste.parts])
	if (!body) return null
	const on = mode !== "off"
	// Once a taste is there the bar keeps showing it, also while it slides away.
	const showTaste = mode === "taste" || (mode === "off" && loved.length > 0 && pieces.length > 0)
	const tab = on ? undefined : -1
	return createPortal(
		<div className="z3-pin" aria-hidden={!on} data-z3-pin={mode} {...(on ? { "data-on": "" } : {})}>
			<div className="z3-pin-wrap">
				<div className="z3-pin-in" data-z3-pin-shows={showTaste ? "taste" : "roll"}>
					{showTaste ? (
						<>
							<button
								type="button"
								className="z3-pin-loved"
								aria-label={`${loved.length} loved. Back to them`}
								title="Back to what you loved"
								tabIndex={tab}
								onClick={onBack}
							>
								{loved.slice(-5).map((title) => (
									<img key={recKey(title)} src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
								))}
								<span aria-hidden className="z3-pin-heart">
									<HeartIcon />
								</span>
							</button>
							<p className="z3-pin-say">
								{pieces.map((piece) => (
									<Fragment key={piece.id}>
										{piece.trait ? (
											<>
												<b
													className="z3-pin-q font-display"
													style={{ color: taste.inks.get(piece.trait) }}
													// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the word is tied to
													tabIndex={on ? 0 : -1}
													{...(lit.includes(piece.trait) ? { "data-z3-lit": "" } : {})}
													onPointerEnter={(event) => event.pointerType === "mouse" && onHot(piece.trait ?? null)}
													onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
													onFocus={() => onHot(piece.trait ?? null)}
													onBlur={() => onHot(null)}
												>
													{piece.text}
												</b>
												{piece.tail}
											</>
										) : (
											piece.text
										)}{" "}
									</Fragment>
								))}
							</p>
							<p className="z3-pin-traits" aria-hidden>
								{traits.map((trait) => (
									<b key={trait.key} className="font-display" style={{ color: trait.hue }}>
										{trait.label}
									</b>
								))}
							</p>
							{enough ? (
								<Link to="/sign-up" discover="none" className="z3-keep-btn z3-pin-keep" tabIndex={tab} data-z3-signup>
									<span className="z3-pin-keep-long">Keep this taste</span>
									<span className="z3-pin-keep-short">Keep</span>
									<ArrowRightIcon aria-hidden />
								</Link>
							) : null}
						</>
					) : (
						<span className="z3-pin-name">{name}</span>
					)}
					<button type="button" className={primaryButtonClass("pill", "z3-pin-roll")} onClick={onRoll} tabIndex={tab} data-z3-pin-roll>
						<Die face={face} />
						<span>{rollLabel}</span>
					</button>
				</div>
			</div>
		</div>,
		body,
	)
}
