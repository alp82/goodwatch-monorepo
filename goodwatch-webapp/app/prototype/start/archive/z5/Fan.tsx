// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z5 (from y1): "You loved", the visitor's own
// posters. Keepsakes, not suggestions: small, overlapping like a hand of snapshots, a little tilted, an amber heart
// on each. A poster loved in the results flies here from where it was tapped (flight.ts): sideways, out of the grid
// into the taste card beside it, and the fan makes room. A pointer on one lifts and straightens it and turns its heart
// into a cross: a press takes it back. On a touch screen the first tap lifts it, the second takes it back.
// Pointing at a word of the taste lifts the loved posters that have it (`lit`), in the word's color.
// The places are numbers the sheet turns into transforms (z5.css `.z5-keep`), so the fan re-spreads as a glide.
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { takeFlight } from "./flight"
import { reducedMotion, useLayout } from "./model"

/** The dashed places an empty fan shows. */
const GHOSTS = 3

/** A fanned poster's tilt in degrees and its drop in px, by its place among `count`. */
function tilt(at: number, count: number): { turn: number; drop: number } {
	if (count < 2) return { turn: -3, drop: 0 }
	const mid = (count - 1) / 2
	const step = Math.min(6, 12 / (count - 1))
	return { turn: (at - mid) * step, drop: Math.round((at - mid) ** 2 * 1.3) }
}

function Mini({
	title,
	style,
	armed,
	ink,
	onPress,
}: {
	title: SparkTitle
	style: CSSProperties
	/** Lifted by a first tap on a touch screen: the next one takes it back. */
	armed: boolean
	/** Lit by a word of the taste it has: that word's color. */
	ink: string | null
	onPress: (touch: boolean) => void
}) {
	const id = recKey(title)
	const place = useRef<HTMLLIElement>(null)
	const across = useRef<HTMLDivElement>(null)
	const down = useRef<HTMLDivElement>(null)
	const touch = useRef(false)
	const born = useRef(false)
	// Born where its poster was tapped: it flies home, across a little ahead of down, so the way bends.
	useLayout(() => {
		const li = place.current
		const x = across.current
		const y = down.current
		// Once per poster (React runs a new component's effects twice while developing: the second run found no
		// flight and faded the poster in over its own flight).
		if (!li || !x || !y || born.current) return
		born.current = true
		const to = y.getBoundingClientRect()
		// A fan that isn't on the screen (a phone, scrolled away from the card) leaves the flight to the bar's.
		const seen = to.width > 0 && to.bottom > 64 && to.top < window.innerHeight
		const from = seen ? takeFlight(id) : null
		if (!from || reducedMotion() || typeof x.animate !== "function") {
			li.dataset.z5Born = from ? "still" : "fade"
			return
		}
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		const scale = from.width / to.width
		li.dataset.z5Flying = ""
		// Side by side the way is short: a little quicker than a flight down the page.
		const timing = { duration: Math.abs(dy) > 420 ? 680 : 560, fill: "backwards" as const }
		x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
		})
		const landing = y.animate([{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.5, 0, 0.3, 1)",
		})
		const landed = () => delete li.dataset.z5Flying
		landing.onfinish = landed
		landing.oncancel = landed
	}, [id])
	return (
		<li
			ref={place}
			className="z5-keep"
			style={{ ...style, ...(ink ? ({ "--z5-keep-ink": ink } as CSSProperties) : {}) }}
			data-z5-keep=""
			{...(armed ? { "data-z5-armed": "" } : {})}
			{...(ink ? { "data-z5-lit": "" } : {})}
		>
			<div ref={across} className="z5-keep-fly">
				<div ref={down} className="z5-keep-fly">
					<button
						type="button"
						className="z5-keep-one"
						aria-label={`${title.title}, loved. Take it back`}
						title={`Take back ${title.title}`}
						data-z5-loved={id}
						onPointerDown={(event) => {
							touch.current = event.pointerType === "touch"
						}}
						onClick={() => {
							onPress(touch.current)
							touch.current = false
						}}
					>
						<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
						<span aria-hidden className="z5-keep-mark">
							<HeartIcon className="z5-keep-heart" />
							<XMarkIcon className="z5-keep-x" />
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
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	/** The loved titles to lift (the ones that have the word pointed at), and that word's color. */
	lit: { keys: readonly string[]; ink: string } | null
	onRemove: (title: SparkTitle) => void
}) {
	const [armed, setArmed] = useState<RecKey | null>(null)
	useEffect(() => {
		if (!armed) return
		const off = (event: PointerEvent) => {
			if (!(event.target as Element | null)?.closest?.(`[data-z5-loved="${armed}"]`)) setArmed(null)
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [armed])

	const count = loved.length || GHOSTS
	return (
		<ul
			className="z5-fan"
			aria-label="Titles you loved"
			style={{ "--z5-gn": Math.max(0, count - 1) } as CSSProperties}
			data-z5-fan={loved.length}
		>
			{loved.length === 0
				? Array.from({ length: GHOSTS }, (_, at) => {
						const { turn, drop } = tilt(at, GHOSTS)
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: an empty place is its position
								key={at}
								aria-hidden
								className="z5-keep z5-keep-ghost"
								style={{ "--z5-p": at, "--z5-turn": `${turn}deg`, "--z5-drop": `${drop}px` } as CSSProperties}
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
							const { turn, drop } = tilt(at, loved.length)
							return (
								<Mini
									key={id}
									title={title}
									armed={armed === id}
									ink={lit?.keys.includes(id) ? lit.ink : null}
									style={
										{ "--z5-p": at, "--z5-turn": `${turn}deg`, "--z5-drop": `${drop}px`, zIndex: at + 1 } as CSSProperties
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
