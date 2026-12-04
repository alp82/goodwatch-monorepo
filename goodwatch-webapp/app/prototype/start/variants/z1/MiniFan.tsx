// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z1: the loved posters in tiny, a heart on each.
// The same hand of snapshots as the panel's fan (Fan.tsx), at the size of a line of text: in the sticky bar under
// the site's header, and on the card that keeps the taste. In the bar (`home`) a poster loved while the panel's
// taste is out of sight flies here from where it was tapped (flight.ts), so the tap is answered where the visitor is
// looking. Decoration only: no poster here is a control (the bar scrolls to the panel, where a poster is taken back).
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
		const from = home ? takeFlight(id, "bar") : null
		if (!from || reducedMotion() || typeof x.animate !== "function") {
			el.dataset.z1Born = "fade"
			return
		}
		const to = y.getBoundingClientRect()
		if (!to.width) return
		const dx = from.left + from.width / 2 - (to.left + to.width / 2)
		const dy = from.top + from.height / 2 - (to.top + to.height / 2)
		const scale = from.width / to.width
		el.dataset.z1Flying = ""
		const timing = { duration: 720, fill: "backwards" as const }
		x.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.2, 0.7, 0.3, 1)",
		})
		const landing = y.animate([{ transform: `translateY(${dy}px) scale(${scale})` }, { transform: "none" }], {
			...timing,
			easing: "cubic-bezier(0.5, 0, 0.3, 1)",
		})
		const landed = () => delete el.dataset.z1Flying
		landing.onfinish = landed
		landing.oncancel = landed
	}, [id])
	return (
		<span ref={place} className="z1-tiny" style={style}>
			<span ref={across} className="z1-tiny-fly">
				<span ref={down} className="z1-tiny-fly">
					<span className="z1-tiny-one">
						<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
						<HeartIcon aria-hidden className="z1-tiny-heart" />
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
	/** The sticky bar's fan: where a poster flies to while the panel's taste is out of sight. */
	home?: boolean
	className?: string
}) {
	return (
		<span
			aria-hidden
			className={`z1-tinies ${className}`}
			style={{ "--z1-tn": Math.max(0, loved.length - 1) } as CSSProperties}
			data-z1-tinies={loved.length}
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
							style={{ "--z1-p": at, "--z1-turn": `${turn * 0.8}deg`, zIndex: at + 1 } as CSSProperties}
						/>
					)
				})}
		</span>
	)
}
