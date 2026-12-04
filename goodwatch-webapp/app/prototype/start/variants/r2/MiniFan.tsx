// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2: the loved posters in tiny, each in an amber
// ring, ONE heart on the fan's corner (round 8: not one on every poster).
// The same hand of snapshots as the taste section's fan (Fan.tsx), at the size of a line of text, in the dock's slim
// pill at the foot of the screen (Dock.tsx). In the pill (`home`) a poster that is loved flies here from where it was
// tapped (flight.ts), so the tap is answered where the dock stands. Decoration only: no poster here is a control
// (the dock's tray and the taste section are where a poster is taken back).
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useRef } from "react"
import { type SparkTitle, recKey } from "~/prototype/start/kit"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { tilt } from "./Fan"
import { takeFlight } from "./flight"
import { reducedMotion, useLayout } from "./model"

function Tiny({ title, style, home }: { title: SparkTitle; style: CSSProperties; home: boolean }) {
	const id = recKey(title)
	const place = useRef<HTMLSpanElement>(null)
	const across = useRef<HTMLSpanElement>(null)
	const down = useRef<HTMLSpanElement>(null)
	useLayout(() => {
		const el = place.current
		const x = across.current
		const y = down.current
		if (!el || !x || !y) return
		const from = home ? takeFlight(id, "dock") : null
		if (!from || reducedMotion() || typeof x.animate !== "function") {
			el.dataset.r2Born = "fade"
			return
		}
		const to = y.getBoundingClientRect()
		if (!to.width) return
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		const scale = from.width / to.width
		el.dataset.r2Flying = ""
		const timing = { duration: 720, fill: "backwards" as const }
		x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
		})
		const landing = y.animate([{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.5, 0, 0.3, 1)",
		})
		const landed = () => delete el.dataset.r2Flying
		landing.onfinish = landed
		landing.oncancel = landed
	}, [id])
	return (
		<span ref={place} className="r2-tiny" style={style}>
			<span ref={across} className="r2-tiny-fly">
				<span ref={down} className="r2-tiny-fly">
					<span className="r2-tiny-one">
						<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
					</span>
				</span>
			</span>
		</span>
	)
}

export function MiniFan({
	loved,
	home = false,
	className = "",
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	/** The dock's pill, while it is what shows: where a loved poster flies to. */
	home?: boolean
	className?: string
}) {
	return (
		<span
			aria-hidden
			className={`r2-tinies ${className}`}
			style={{ "--r2-tn": Math.max(0, loved.length - 1) } as CSSProperties}
			data-r2-tinies={loved.length}
		>
			{[...loved]
				.sort((a, b) => recKey(a).localeCompare(recKey(b)))
				.map((title) => {
					const at = loved.indexOf(title)
					const { turn } = tilt(at, loved.length)
					return (
						<Tiny
							key={recKey(title)}
							title={title}
							home={home}
							style={{ "--r2-p": at, "--r2-turn": `${turn * 0.8}deg`, zIndex: at + 1 } as CSSProperties}
						/>
					)
				})}
			{loved.length > 0 && <HeartIcon key="heart" aria-hidden className="r2-tiny-heart" />}
		</span>
	)
}
