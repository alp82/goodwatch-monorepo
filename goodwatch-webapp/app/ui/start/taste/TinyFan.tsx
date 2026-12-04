// The loved posters in tiny, in amber rings, with one heart for the whole hand: the same hand as the tray's fan
// (LovedFan.tsx) at the size of a line of text, in the dock's pill. While the pill is what shows (`home`), a poster
// that is loved flies here from where it was tapped (flight.ts), so the tap is answered where the dock stands.
// Decoration only: no poster here is a control (the tray is where a poster is taken back).
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useRef } from "react"
import { type RollTitle, titleRef } from "~/domain/start-roll/roll"
import { useLayout } from "~/ui/start/roll/browser"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { flyHome, tilt } from "./LovedFan"
import { takeFlight } from "./flight"

/** ms a poster takes to fly into the pill. */
const FLIGHT_MS = 720

function TinyPoster({
	title,
	style,
	home,
}: {
	title: RollTitle
	style: CSSProperties
	home: boolean
}) {
	const ref = titleRef(title)
	const place = useRef<HTMLSpanElement>(null)
	const across = useRef<HTMLSpanElement>(null)
	const down = useRef<HTMLSpanElement>(null)
	// Whether it flies is read once, when it appears.
	const isHome = useRef(home)
	useLayout(() => {
		if (!place.current || !across.current || !down.current) return
		flyHome({
			from: isHome.current ? takeFlight(ref, "dock") : null,
			place: place.current,
			across: across.current,
			down: down.current,
			duration: FLIGHT_MS,
		})
	}, [ref])
	return (
		<span ref={place} className="taste-tiny" style={style}>
			<span ref={across} className="taste-tiny-fly">
				<span ref={down} className="taste-tiny-fly">
					<span className="taste-tiny-one">
						<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
					</span>
				</span>
			</span>
		</span>
	)
}

export function TinyFan({
	loved,
	home = false,
	className = "",
}: {
	/** Oldest first. */
	loved: readonly RollTitle[]
	/** The dock's pill, while it is what shows: where a loved poster flies to. */
	home?: boolean
	className?: string
}) {
	return (
		<span
			aria-hidden
			className={`taste-tinies ${className}`}
			style={{ "--roll-tn": Math.max(0, loved.length - 1) } as CSSProperties}
		>
			{/* Always in the same order in the page, so a poster that moves glides. */}
			{[...loved]
				.sort((a, b) => titleRef(a).localeCompare(titleRef(b)))
				.map((title) => {
					const at = loved.indexOf(title)
					const { turn } = tilt(at, loved.length)
					return (
						<TinyPoster
							key={titleRef(title)}
							title={title}
							home={home}
							style={
								{
									"--roll-p": at,
									"--roll-turn": `${turn * 0.8}deg`,
									zIndex: at + 1,
								} as CSSProperties
							}
						/>
					)
				})}
			{/* The hand's one heart: these are the ones you loved. */}
			{loved.length > 0 && <HeartIcon aria-hidden className="taste-tinies-heart" />}
		</span>
	)
}
