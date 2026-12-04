// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1 (from y1): "You loved", the visitor's own
// posters. Keepsakes, not suggestions: small, overlapping like a hand of snapshots, a little tilted in the dock's
// tray, a tidy straight row in the taste row (`flat`). Round 8: ONE amber heart for the whole hand, on its newest
// poster (the amber ring says "loved" on every one); the others show their mark only as the cross that takes them back. A poster loved in the results flies here from where it was tapped (flight.ts) and the fan makes room.
// The fan stands twice: in the panel, and smaller in the dock's risen tray (Dock.tsx); `flight` says which of the
// two is the place a loved poster flies to just now (the dock's while the dock is on show). A pointer on one lifts and
// straightens it and turns its heart into a cross: a press takes it back. On a touch screen the first tap lifts it,
// the second takes it back.
// Round 7: the read names traits that some of the loved titles have (the kit's read is a cover, not what all of them
// share), so nobody steps out of the fan any more; pointing at a word of the taste lifts the posters that have it.
// The places are numbers the sheet turns into transforms (r1.css `.r1-keep`), so the fan re-spreads as a glide.
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { type FlightHome, takeFlight } from "./flight"
import { reducedMotion, useLayout } from "./model"

/** The dashed places an empty fan shows. */
const GHOSTS = 3
const FLAT = { turn: 0, drop: 0 }

/** A fanned poster's tilt in degrees and its drop in px, by its place among `count`. */
export function tilt(at: number, count: number): { turn: number; drop: number } {
	if (count < 2) return { turn: -3, drop: 0 }
	const mid = (count - 1) / 2
	const step = Math.min(6, 12 / (count - 1))
	return { turn: (at - mid) * step, drop: Math.round((at - mid) ** 2 * 1.6) }
}

function Mini({
	title,
	style,
	lit,
	armed,
	newest,
	flight,
	onPress,
}: {
	title: SparkTitle
	style: CSSProperties
	/** The hand's newest poster: it carries the hand's one heart. */
	newest: boolean
	/** The place a loved poster flies to that this fan is; null: not this one just now. */
	flight: FlightHome | null
	/** The word of the taste that is pointed at is said of this one. */
	lit: boolean
	/** Lifted by a first tap on a touch screen: the next one takes it back. */
	armed: boolean
	onPress: (touch: boolean) => void
}) {
	const id = recKey(title)
	const place = useRef<HTMLLIElement>(null)
	const across = useRef<HTMLDivElement>(null)
	const down = useRef<HTMLDivElement>(null)
	const touch = useRef(false)
	// Born where its poster was tapped: it flies home, across a little ahead of down, so the way bends.
	useLayout(() => {
		const from = flight ? takeFlight(id, flight) : null
		const li = place.current
		const x = across.current
		const y = down.current
		if (!li || !x || !y) return
		if (!from || reducedMotion() || typeof x.animate !== "function") {
			li.dataset.r1Born = from ? "still" : "fade"
			return
		}
		const to = y.getBoundingClientRect()
		if (!to.width) return
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		const scale = from.width / to.width
		li.dataset.r1Flying = ""
		const timing = { duration: 680, fill: "backwards" as const }
		x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
		})
		const landing = y.animate([{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.5, 0, 0.3, 1)",
		})
		const landed = () => delete li.dataset.r1Flying
		landing.onfinish = landed
		landing.oncancel = landed
	}, [id])
	return (
		<li
			ref={place}
			className="r1-keep"
			style={style}
			data-r1-keep=""
			{...(lit ? { "data-r1-lit": "" } : {})}
			{...(armed ? { "data-r1-armed": "" } : {})}
			{...(newest ? { "data-r1-newest": "" } : {})}
		>
			<div ref={across} className="r1-keep-fly">
				<div ref={down} className="r1-keep-fly">
					<button
						type="button"
						className="r1-keep-one"
						aria-label={`${title.title}, loved. Take it back`}
						title={`Take back ${title.title}`}
						data-r1-loved={id}
						onPointerDown={(event) => {
							touch.current = event.pointerType === "touch"
						}}
						onClick={() => {
							onPress(touch.current)
							touch.current = false
						}}
					>
						<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
						<span aria-hidden className="r1-keep-mark">
							{newest && <HeartIcon className="r1-keep-heart" />}
							<XMarkIcon className="r1-keep-x" />
						</span>
					</button>
				</div>
			</div>
		</li>
	)
}

export function Fan({
	loved,
	lit,
	flight = "panel",
	flat = false,
	onRemove,
}: {
	/** A straight row (the taste row); else a tilted hand (the dock's tray). */
	flat?: boolean
	/** Oldest first. */
	loved: readonly SparkTitle[]
	/** Which place a loved poster flies to this fan is ("panel", or the dock's tray); null while it isn't the one. */
	flight?: FlightHome | null
	/** The loved titles the word that is pointed at is said of; null: no word is pointed at. */
	lit: ReadonlySet<RecKey> | null
	onRemove: (title: SparkTitle) => void
}) {
	const [armed, setArmed] = useState<RecKey | null>(null)
	useEffect(() => {
		if (!armed) return
		const off = (event: PointerEvent) => {
			if (!(event.target as Element | null)?.closest?.(`[data-r1-loved="${armed}"]`)) setArmed(null)
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [armed])

	const count = loved.length || GHOSTS
	return (
		<ul
			className="r1-fan"
			aria-label="Titles you loved"
			style={{ "--r1-gn": count - 1 } as CSSProperties}
			data-r1-fan={loved.length}
			{...(flat ? { "data-r1-flat": "" } : {})}
		>
			{loved.length === 0
				? Array.from({ length: GHOSTS }, (_, at) => {
						const { turn, drop } = flat ? FLAT : tilt(at, GHOSTS)
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: an empty place is its position
								key={at}
								aria-hidden
								className="r1-keep r1-keep-ghost"
								style={{ "--r1-p": at, "--r1-turn": `${turn}deg`, "--r1-drop": `${drop}px` } as CSSProperties}
							/>
						)
					})
				: // Always in the same order in the page, whatever the fan's order: a poster that moves is never taken out
					// and put back, so its glide is never cut short.
					[...loved]
						.sort((a, b) => recKey(a).localeCompare(recKey(b)))
						.map((title) => {
							const id = recKey(title)
							const at = loved.indexOf(title)
							const { turn, drop } = flat ? FLAT : tilt(at, loved.length)
							return (
								<Mini
									key={id}
									title={title}
									lit={!!lit?.has(id)}
									armed={armed === id}
									newest={at === loved.length - 1}
									flight={flight}
									style={
										{
											"--r1-p": at,
											"--r1-turn": `${turn}deg`,
											"--r1-drop": `${drop}px`,
											zIndex: at + 1,
										} as CSSProperties
									}
									onPress={(touch) => {
										if (touch && armed !== id) return setArmed(id)
										setArmed(null)
										onRemove(title)
									}}
								/>
							)
						})}
		</ul>
	)
}
