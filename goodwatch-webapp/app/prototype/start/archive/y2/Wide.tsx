// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y2, "Different shapes": a recommendation.
// Not a poster: a wide card around a 16:9 still of the title. On the still, at its foot, the title and its year on a
// scrim (the scrim lies on the picture only), and the GoodWatch score in the corner where every card of the site
// carries it. Under the still, the match as one large figure that counts up as the card lands, and the why: the
// taste's own words this title shares, in the colors the read says them in.
// The whole card is one link to the title's page. A pointer over it moves the still a little against the pointer
// and brings it closer (transform only; y2.css). A title without a still, or whose still fails to load, shows its
// poster whole on a film frame instead: never a stretched or cropped poster.
import { Link } from "@remix-run/react"
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react"
import { ScorePill } from "~/ui/poster-card/ScorePill"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { inkOf } from "./hues"
import { reducedMotion } from "./model"
import type { Pick } from "./picks"
import { markStill, stillOf, stillUrl } from "./stills"
import { shortOf } from "./taste"

/** How a card comes: "rise" into an empty place (one after another), "fade" in the place of the one before it. */
export type Arrival = "rise" | "fade"

/** The match counts up from this far below, over this long. */
const CLIMB = 22
const CLIMB_MS = 760

/** The match figure: it counts up to its number once the card has landed. */
function Match({ value, wait }: { value: number; wait: number }) {
	const [shown, setShown] = useState(value)
	// Where the figure stands, so a climb that is cut short (or a new number) goes on from there.
	const at = useRef<number | null>(null)
	useEffect(() => {
		if (reducedMotion()) {
			at.current = value
			return setShown(value)
		}
		const from = at.current ?? Math.max(0, value - CLIMB)
		at.current = from
		setShown(from)
		if (from === value) return
		let frame = 0
		let began = 0
		const tick = (now: number) => {
			if (!began) began = now + wait
			const t = Math.min(1, Math.max(0, (now - began) / CLIMB_MS))
			const next = Math.round(from + (value - from) * (1 - (1 - t) ** 3))
			if (next !== at.current) {
				at.current = next
				setShown(next)
			}
			if (t < 1) frame = requestAnimationFrame(tick)
		}
		frame = requestAnimationFrame(tick)
		return () => cancelAnimationFrame(frame)
	}, [value, wait])
	return (
		<span className="y2-match" role="img" aria-label={`${value}% taste match`}>
			<span aria-hidden className="y2-match-fig font-display">
				{shown}
				<i>%</i>
			</span>
			<span aria-hidden className="y2-match-cap">
				match
			</span>
		</span>
	)
}

export function WideCard({
	pick,
	learned,
	closeTo,
	arrival,
	wait,
	gone,
}: {
	pick: Pick
	/** The read's qualities: a word is said as the read says it. */
	learned: readonly string[]
	/** The loved title that brought it, for a card that shares none of the read's words. */
	closeTo: string | null
	arrival: Arrival
	/** ms before it rises (its turn in the row). */
	wait: number
	/** On its way out: it fades where it stands, under the card that takes its place. */
	gone: boolean
}) {
	const { title, shared } = pick
	const [broken, setBroken] = useState(false)
	const still = !broken && title.backdrop_path && stillOf(title.backdrop_path) !== "none" ? title.backdrop_path : null
	const frame = useRef(0)
	useEffect(() => () => cancelAnimationFrame(frame.current), [])

	// The still leans against the pointer: where the pointer is, as -0.5 to 0.5 of the card, for y2.css to move it by.
	const onMove = (event: PointerEvent<HTMLAnchorElement>) => {
		if (event.pointerType !== "mouse") return
		const card = event.currentTarget
		const { clientX, clientY } = event
		cancelAnimationFrame(frame.current)
		frame.current = requestAnimationFrame(() => {
			const box = card.getBoundingClientRect()
			if (!box.width || !box.height) return
			card.style.setProperty("--y2-px", ((clientX - box.left) / box.width - 0.5).toFixed(3))
			card.style.setProperty("--y2-py", ((clientY - box.top) / box.height - 0.5).toFixed(3))
		})
	}
	const onLeave = (event: PointerEvent<HTMLAnchorElement>) => {
		cancelAnimationFrame(frame.current)
		event.currentTarget.style.removeProperty("--y2-px")
		event.currentTarget.style.removeProperty("--y2-py")
	}

	return (
		<Link
			to={title.href}
			discover="none"
			className="y2-wide"
			style={{ "--y2-wait": `${wait}ms` } as CSSProperties}
			data-y2-arrival={arrival}
			data-y2-rec={gone ? undefined : `${title.media_type}:${title.tmdb_id}`}
			aria-hidden={gone || undefined}
			tabIndex={gone ? -1 : undefined}
			{...(gone ? { "data-gone": "" } : {})}
			{...(still ? {} : { "data-y2-nostill": "" })}
			onPointerMove={onMove}
			onPointerLeave={onLeave}
		>
			<span className="y2-still">
				{still ? (
					<img
						className="y2-still-img"
						src={stillUrl(still)}
						alt=""
						decoding="async"
						draggable={false}
						onError={() => {
							markStill(still, "none")
							setBroken(true)
						}}
					/>
				) : title.poster_path ? (
					<img
						className="y2-still-poster"
						src={tmdbImageUrl(title.poster_path, "w342")}
						alt=""
						decoding="async"
						draggable={false}
					/>
				) : null}
				<span className="y2-still-score">
					<ScorePill goodwatch={title.score} score={null} mark={null} size="L" />
				</span>
				<span className="y2-still-words">
					<b className="y2-still-name font-display">{title.title}</b>
					{title.release_year ? <span className="y2-still-year">{title.release_year}</span> : null}
				</span>
			</span>
			<span className="y2-wide-foot">
				{/* The foot takes its still's color, as a title's page takes its backdrop's (y2.css). */}
				{still ? <img aria-hidden className="y2-wide-tint" src={stillUrl(still)} alt="" decoding="async" draggable={false} /> : null}
				<Match value={title.match} wait={arrival === "rise" ? wait + 260 : 120} />
				<span className="y2-why">
					<span className="y2-why-clip">
						{shared.length > 0 ? (
							<span className="y2-why-words">
								{shared.map((quality, i) => (
									<b key={quality} style={{ color: inkOf(quality, shortOf(quality, learned)) }}>
										{shortOf(quality, learned)}
										{i < shared.length - 1 ? <span className="sr-only">, </span> : null}
									</b>
								))}
							</span>
						) : closeTo ? (
							<>
								Close to <em>{closeTo}</em>
							</>
						) : null}
					</span>
				</span>
			</span>
		</Link>
	)
}
