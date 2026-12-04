// A guest's loved posters, small, in an amber ring: keepsakes, not suggestions. Fanned like a hand of snapshots in
// the dock's wide tray; upright and side by side in the page's taste band and in the sheet's heading (`flat`). A
// poster loved in the results flies here from where it was tapped (flight.ts) and the fan makes room. A pointer on
// one lifts it and shows a cross: a press takes it back. On a touch screen the first tap lifts it, the second takes
// it back. The places are numbers the sheet turns into transforms (taste.css `.taste-loved`), so the fan re-spreads
// as a glide.
import { XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { type RollTitle, type TitleRef, titleRef } from "~/domain/start-roll/roll"
import { reducedMotion, useLayout } from "~/ui/start/roll/browser"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { type FlightHome, takeFlight } from "./flight"

/** The dashed places an empty fan shows. */
const EMPTY_PLACES = 3
/** ms a poster takes to fly home. */
const FLIGHT_MS = 680

/** A fanned poster's tilt in degrees and its drop in px, by its place among `count`. */
export function tilt(at: number, count: number): { turn: number; drop: number } {
	if (count < 2) return { turn: -3, drop: 0 }
	const mid = (count - 1) / 2
	const step = Math.min(6, 12 / (count - 1))
	return { turn: (at - mid) * step, drop: Math.round((at - mid) ** 2 * 1.6) }
}

/**
 * Lets a small poster that has just appeared fly home from where its big one was tapped: across a little ahead of
 * down, so the way bends. `across` and `down` are two nested boxes; `place` is told how it was born.
 */
export function flyHome({
	from,
	place,
	across,
	down,
	duration,
}: {
	from: { left: number; top: number; width: number; height: number } | null
	place: HTMLElement
	across: HTMLElement
	down: HTMLElement
	duration: number
}): void {
	// Not tapped just now (the session's titles are back, or another place caught the flight): it fades in.
	if (!from) {
		place.dataset.startBorn = "fade"
		return
	}
	if (reducedMotion() || typeof across.animate !== "function") return
	const to = down.getBoundingClientRect()
	if (!to.width) return
	const dx = from.left + from.width / 2 - (to.left + to.width / 2)
	const dy = from.top + from.height / 2 - (to.top + to.height / 2)
	const scale = from.width / to.width
	place.dataset.startFlying = ""
	const timing = { duration, fill: "backwards" as const }
	across.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
		...timing,
		easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
	})
	const landing = down.animate(
		[{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }],
		{ ...timing, easing: "cubic-bezier(0.5, 0, 0.3, 1)" },
	)
	const landed = () => delete place.dataset.startFlying
	landing.onfinish = landed
	landing.oncancel = landed
}

function LovedPoster({
	title,
	style,
	armed,
	flight,
	onPress,
}: {
	title: RollTitle
	style: CSSProperties
	/** The place a loved poster flies to that this fan is; null: not this one just now. */
	flight: FlightHome | null
	/** Lifted by a first tap on a touch screen: the next one takes it back. */
	armed: boolean
	onPress: (touch: boolean) => void
}) {
	const ref = titleRef(title)
	const place = useRef<HTMLLIElement>(null)
	const across = useRef<HTMLDivElement>(null)
	const down = useRef<HTMLDivElement>(null)
	const touch = useRef(false)
	// Where it flies from is read once, when it appears.
	const home = useRef(flight)
	useLayout(() => {
		if (!place.current || !across.current || !down.current) return
		flyHome({
			from: home.current ? takeFlight(ref, home.current) : null,
			place: place.current,
			across: across.current,
			down: down.current,
			duration: FLIGHT_MS,
		})
	}, [ref])
	return (
		<li
			ref={place}
			className="taste-loved"
			style={style}
			{...(armed ? { "data-start-armed": "" } : {})}
		>
			<div ref={across} className="taste-loved-fly">
				<div ref={down} className="taste-loved-fly">
					<button
						type="button"
						className="taste-loved-one"
						aria-label={`${title.title}, loved. Take it back`}
						title={`Take back ${title.title}`}
						data-start-loved={ref}
						onPointerDown={(event) => {
							touch.current = event.pointerType === "touch"
						}}
						onClick={() => {
							onPress(touch.current)
							touch.current = false
						}}
					>
						<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
						<span aria-hidden className="taste-loved-mark">
							<XMarkIcon />
						</span>
					</button>
				</div>
			</div>
		</li>
	)
}

export function LovedFan({
	loved,
	flight,
	flat = false,
	places = 0,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly RollTitle[]
	/** Which place a loved poster flies to this fan is (the band, or the dock's tray); null while it isn't the one. */
	flight: FlightHome | null
	/** Upright, side by side: no tilt, no drop. */
	flat?: boolean
	/** The fewest places on show: the ones no loved title stands in yet are dashed. */
	places?: number
	onRemove: (title: RollTitle) => void
}) {
	const [armed, setArmed] = useState<TitleRef | null>(null)
	useEffect(() => {
		if (!armed) return
		const off = (event: PointerEvent) => {
			const on = (event.target as Element | null)?.closest?.("[data-start-loved]")
			if (on?.getAttribute("data-start-loved") !== armed) setArmed(null)
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [armed])

	const empty = places || EMPTY_PLACES
	const count = Math.max(loved.length, places) || EMPTY_PLACES
	const waiting = loved.length > 0 ? Math.max(0, places - loved.length) : 0
	const lean = (at: number, of: number) => (flat ? { turn: 0, drop: 0 } : tilt(at, of))
	return (
		<ul
			className="taste-fan"
			aria-label="Titles you loved"
			style={{ "--roll-gn": count - 1 } as CSSProperties}
		>
			{loved.length === 0
				? Array.from({ length: empty }, (_, at) => {
						const { turn, drop } = lean(at, empty)
						return (
							<li
								// oxlint-disable-next-line react/no-array-index-key -- an empty place is its position
								key={at}
								aria-hidden
								className="taste-loved taste-loved-ghost"
								style={
									{
										"--roll-p": at,
										"--roll-turn": `${turn}deg`,
										"--roll-drop": `${drop}px`,
									} as CSSProperties
								}
							/>
						)
					})
				: // Always in the same order in the page, whatever the fan's order: a poster that moves is never taken out
					// and put back, so its glide is never cut short.
					[...loved]
						.sort((a, b) => titleRef(a).localeCompare(titleRef(b)))
						.map((title) => {
							const ref = titleRef(title)
							const at = loved.indexOf(title)
							const { turn, drop } = lean(at, loved.length)
							return (
								<LovedPoster
									key={ref}
									title={title}
									armed={armed === ref}
									flight={flight}
									style={
										{
											"--roll-p": at,
											"--roll-turn": `${turn}deg`,
											"--roll-drop": `${drop}px`,
											zIndex: at + 1,
										} as CSSProperties
									}
									onPress={(touch) => {
										if (touch && armed !== ref) return setArmed(ref)
										setArmed(null)
										onRemove(title)
									}}
								/>
							)
						})}
			{/* The places still to fill, after the loved ones. */}
			{Array.from({ length: waiting }, (_, i) => (
				<li
					// oxlint-disable-next-line react/no-array-index-key -- an empty place is its position
					key={`place-${i}`}
					aria-hidden
					className="taste-loved taste-loved-ghost"
					style={{ "--roll-p": loved.length + i } as CSSProperties}
				/>
			))}
		</ul>
	)
}
