// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z5, "Your taste card": the one slim bar under the
// site's header. It is y1's roll bar (the spark's name and the dice, in reach once the big dice has scrolled away)
// and, merged into it, the taste where the taste card can't be seen: once something is loved and the card's fan
// and words are out of view (a phone, where the card stands under the results), the bar's left side becomes the
// loved posters in small and the taste's traits in their colors. A tap on that side goes to the card. So a tap on
// a poster always has its answer in sight: beside it on a wide screen, in the bar on a narrow one. A poster loved
// while the bar shows the taste flies into the bar (flight.ts), since the card's fan is not on the screen.
import { useRef } from "react"
import { type SparkTitle, type TasteTrait, recKey } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { Die } from "./Dice"
import { takeFlight } from "./flight"
import { reducedMotion, useLayout } from "./model"

/** The most loved posters the bar shows (the latest). */
const SHOWN = 4

function BarKeep({ title }: { title: SparkTitle }) {
	const id = recKey(title)
	const box = useRef<HTMLSpanElement>(null)
	// Born where its poster was tapped, when the card's fan left the flight to the bar: it flies up into the bar.
	useLayout(() => {
		const el = box.current
		const from = el ? takeFlight(id) : null
		if (!el || !from || reducedMotion() || typeof el.animate !== "function") return
		const to = el.getBoundingClientRect()
		if (!to.width) return
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		el.dataset.z5Flying = ""
		const flight = el.animate(
			[{ transform: `translate(${dx}px, ${dy}px) scale(${from.width / to.width})` }, { transform: "none" }],
			{ duration: 620, easing: "cubic-bezier(0.3, 0.1, 0.25, 1)", fill: "backwards" },
		)
		const landed = () => delete el.dataset.z5Flying
		flight.onfinish = landed
		flight.oncancel = landed
	}, [id])
	return (
		<span ref={box} className="z5-mini-keep">
			<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
		</span>
	)
}

export function Bar({
	on,
	name,
	face,
	label,
	onRoll,
	roll,
	taste,
	loved,
	traits,
	onTaste,
}: {
	/** The bar is in sight. */
	on: boolean
	/** The spark (or the member's list) on show. */
	name: string
	face: number
	label: string
	onRoll: () => void
	/** The big dice has scrolled away: the bar carries the roll (while the big one is in sight it is the only amber fill). */
	roll: boolean
	/** The left side shows the taste instead of the name. */
	taste: boolean
	/** Oldest first. */
	loved: readonly SparkTitle[]
	traits: readonly TasteTrait[]
	/** Goes to the taste card. */
	onTaste: () => void
}) {
	const shown = loved.slice(-SHOWN)
	return (
		<div className="z5-mini" aria-hidden={!on} {...(on ? { "data-on": "" } : {})} {...(taste ? { "data-z5-taste": "" } : {})}>
			<div className="z5-wrap">
				<div className="z5-mini-in">
					{taste ? (
						<button
							type="button"
							className="z5-mini-taste"
							onClick={onTaste}
							tabIndex={on ? undefined : -1}
							aria-label={`Your taste: ${traits.map((trait) => trait.label).join(", ") || "reading"}. Show it`}
							data-z5-bar-taste
						>
							<span className="z5-mini-fan" aria-hidden>
								{shown.map((title) => (
									<BarKeep key={recKey(title)} title={title} />
								))}
							</span>
							<span className="z5-mini-words font-display" aria-hidden>
								{traits.length ? (
									traits.map((trait, i) => (
										<span key={trait.key}>
											{i ? <i>·</i> : null}
											<b style={{ color: trait.hue }}>{trait.label}</b>
										</span>
									))
								) : (
									<b className="z5-mini-reading">Reading your taste</b>
								)}
							</span>
						</button>
					) : (
						<span className="z5-mini-name">{name}</span>
					)}
					{roll && (
						<button
							type="button"
							className={primaryButtonClass("pill", "z5-mini-roll")}
							onClick={onRoll}
							tabIndex={on ? undefined : -1}
							aria-label={label}
						>
							<Die face={face} />
							<span className="z5-mini-roll-long">{label}</span>
							<span className="z5-mini-roll-short">Roll</span>
						</button>
					)}
				</div>
			</div>
		</div>
	)
}
