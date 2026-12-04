// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y1: "You loved", the visitor's own posters.
// Keepsakes, not suggestions: small, overlapping like a hand of snapshots, a little tilted, an amber heart on each.
// A poster loved in the results flies here from where it was tapped (flight.ts) and the fan makes room. A pointer on
// one lifts and straightens it and turns its heart into a cross: a press takes it back. On a touch screen the first
// tap lifts it, the second takes it back.
// When the read speaks of some of the loved titles only ("Two of your three are ..."), the others step out of the
// fan: on a wide screen they stand under it, upright; in the narrow layouts beside it. Nothing is dimmed: where a
// poster stands says it.
// The places are numbers the sheet turns into transforms (y1.css `.y1-keep`), so the fan re-spreads as a glide.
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
	return { turn: (at - mid) * step, drop: Math.round((at - mid) ** 2 * 1.6) }
}

function Mini({
	title,
	style,
	apart,
	armed,
	onPress,
}: {
	title: SparkTitle
	style: CSSProperties
	/** The read doesn't speak of this one. */
	apart: boolean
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
		const from = takeFlight(id)
		const li = place.current
		const x = across.current
		const y = down.current
		if (!li || !x || !y) return
		if (!from || reducedMotion() || typeof x.animate !== "function") {
			li.dataset.y1Born = from ? "still" : "fade"
			return
		}
		const to = y.getBoundingClientRect()
		if (!to.width) return
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		const scale = from.width / to.width
		li.dataset.y1Flying = ""
		const timing = { duration: 680, fill: "backwards" as const }
		x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
		})
		const landing = y.animate([{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.5, 0, 0.3, 1)",
		})
		const landed = () => delete li.dataset.y1Flying
		landing.onfinish = landed
		landing.oncancel = landed
	}, [id])
	return (
		<li
			ref={place}
			className="y1-keep"
			style={style}
			data-y1-keep=""
			{...(apart ? { "data-y1-apart": "" } : {})}
			{...(armed ? { "data-y1-armed": "" } : {})}
		>
			<div ref={across} className="y1-keep-fly">
				<div ref={down} className="y1-keep-fly">
					<button
						type="button"
						className="y1-keep-one"
						aria-label={`${title.title}, loved. Take it back`}
						title={`Take back ${title.title}`}
						data-y1-loved={id}
						onPointerDown={(event) => {
							touch.current = event.pointerType === "touch"
						}}
						onClick={() => {
							onPress(touch.current)
							touch.current = false
						}}
					>
						<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
						<span aria-hidden className="y1-keep-mark">
							<HeartIcon className="y1-keep-heart" />
							<XMarkIcon className="y1-keep-x" />
						</span>
					</button>
				</div>
			</div>
		</li>
	)
}

export function Fan({
	loved,
	within,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	/** The loved titles the read speaks of, when it speaks of some only; null: of all of them. */
	within: ReadonlySet<RecKey> | null
	onRemove: (title: SparkTitle) => void
}) {
	const [armed, setArmed] = useState<RecKey | null>(null)
	useEffect(() => {
		if (!armed) return
		const off = (event: PointerEvent) => {
			if (!(event.target as Element | null)?.closest?.(`[data-y1-loved="${armed}"]`)) setArmed(null)
		}
		document.addEventListener("pointerdown", off)
		return () => document.removeEventListener("pointerdown", off)
	}, [armed])

	const group = loved.filter((title) => !within || within.has(recKey(title)))
	const apart = loved.filter((title) => within && !within.has(recKey(title)))
	const span = { "--y1-gn": Math.max(0, group.length - 1), "--y1-an": Math.max(0, apart.length - 1), "--y1-rows": apart.length ? 2 : 1 }

	return (
		<ul
			className="y1-fan"
			aria-label="Titles you loved"
			style={(loved.length ? span : { "--y1-gn": GHOSTS - 1, "--y1-an": 0, "--y1-rows": 1 }) as CSSProperties}
			data-y1-fan={loved.length}
			{...(apart.length ? { "data-y1-split": "" } : {})}
		>
			{loved.length === 0
				? Array.from({ length: GHOSTS }, (_, at) => {
						const { turn, drop } = tilt(at, GHOSTS)
						return (
							<li
								// biome-ignore lint/suspicious/noArrayIndexKey: an empty place is its position
								key={at}
								aria-hidden
								className="y1-keep y1-keep-ghost"
								style={{ "--y1-p": at, "--y1-q": at, "--y1-row": 0, "--y1-turn": `${turn}deg`, "--y1-drop": `${drop}px` } as CSSProperties}
							/>
						)
					})
				: // Always in the same order in the page, whatever the fan's order: a poster that moves is never taken out
					// and put back, so its glide is never cut short.
					[...loved]
						.sort((a, b) => recKey(a).localeCompare(recKey(b)))
						.map((title) => {
							const id = recKey(title)
							const out = apart.indexOf(title)
							const at = out >= 0 ? out : group.indexOf(title)
							const { turn, drop } = out >= 0 ? { turn: 0, drop: 0 } : tilt(at, group.length)
							return (
								<Mini
									key={id}
									title={title}
									apart={out >= 0}
									armed={armed === id}
									style={
										{
											"--y1-p": at,
											// Its place in one row (the narrow layouts): the ones apart first, then the fan.
											"--y1-q": out >= 0 ? at : apart.length + at,
											"--y1-row": out >= 0 ? 1 : 0,
											"--y1-turn": `${turn}deg`,
											"--y1-drop": `${drop}px`,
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
