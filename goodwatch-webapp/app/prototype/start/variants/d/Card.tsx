// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant d: a card of the hand, and the dice that deals.
//
// A card is the site's mood tile (ui/start/browse/Rails.tsx: three posters fanned over a wash of the word's color, the
// name with its dot, one line) grown into an object that lies in the room. It is one real link to the spark's Browse
// page: before scripts start, and with a modifier key, it opens that page; otherwise a click chooses it in place.
import type { CSSProperties, MouseEvent } from "react"
import type { Spark, SparkTitle } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { PLAIN, kickerOf, lineOf, wordsOf } from "./model"

/** How each card of the hand lies: a little off straight, as dealt. Degrees. */
const TILT = [-1.4, 0.9, -0.5, 1.2, -0.9]

/** A plain left click without a modifier: the page handles it; anything else is the browser's. */
export const isPlainClick = (event: MouseEvent) =>
	event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

export function Card({
	spark,
	posters,
	index,
	obstacle,
	onChoose,
	onPeek,
}: {
	spark: Spark
	/** Its three posters, the first in front. */
	posters: readonly SparkTitle[]
	index: number
	/** The card lies in the room: the shelf's covers stay out from under it. */
	obstacle: boolean
	onChoose: (spark: Spark, card: HTMLElement) => void
	/** The pointer or the keyboard is on the card (null: it left). */
	onPeek: (spark: Spark | null) => void
}) {
	const line = lineOf(spark)
	const [front, left, right] = posters
	return (
		<a
			href={spark.href}
			className="d-card"
			data-d-card={spark.id}
			{...(obstacle ? { "data-start-obstacle": "" } : {})}
			{...(spark.personal ? { "data-own": "" } : {})}
			style={{ "--d-hue": spark.hue ?? PLAIN, "--d-tilt": `${TILT[index % TILT.length]}deg` } as CSSProperties}
			onClick={(event) => {
				if (!isPlainClick(event)) return
				event.preventDefault()
				onChoose(spark, event.currentTarget)
			}}
			onPointerEnter={(event) => {
				if (event.pointerType === "mouse") onPeek(spark)
			}}
			onPointerLeave={(event) => {
				if (event.pointerType === "mouse") onPeek(null)
			}}
			onFocus={(event) => {
				if (event.currentTarget.matches(":focus-visible")) onPeek(spark)
			}}
			onBlur={() => onPeek(null)}
		>
			<span aria-hidden className="d-fan">
				{left && <FanPoster title={left} side="l" />}
				{right && <FanPoster title={right} side="r" />}
				{front && <FanPoster title={front} side="c" />}
			</span>
			<span className="d-card-words">
				<span className="d-card-kicker">{kickerOf(spark)}</span>
				<b className="d-card-name">{spark.label}</b>
				{line ? (
					<span className="d-card-line">{line}</span>
				) : (
					<span className="d-card-parts">
						{wordsOf(spark).map((part) => (
							<span key={`${part.kind}:${part.key}`} style={{ "--d-hue": part.hue ?? PLAIN } as CSSProperties}>
								<i aria-hidden />
								{part.name}
							</span>
						))}
					</span>
				)}
			</span>
		</a>
	)
}

function FanPoster({ title, side }: { title: SparkTitle; side: "l" | "c" | "r" }) {
	return (
		<img
			className={`d-fan-${side}`}
			src={tmdbImageUrl(title.poster_path, "w185")}
			alt=""
			width={185}
			height={278}
			decoding="async"
			draggable={false}
		/>
	)
}

const PIPS: Record<number, number[]> = {
	1: [4],
	2: [2, 6],
	3: [2, 4, 6],
	4: [0, 2, 6, 8],
	5: [0, 2, 4, 6, 8],
	6: [0, 2, 3, 5, 6, 8],
}
const AT = [6.5, 12, 17.5]

/** A die showing `face` (1 to 6). */
export function Die({ face, className = "d-die" }: { face: number; className?: string }) {
	return (
		<svg viewBox="0 0 24 24" aria-hidden className={className}>
			<rect x="2" y="2" width="20" height="20" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
			{(PIPS[face] ?? PIPS[5]).map((cell) => (
				<circle key={cell} cx={AT[cell % 3]} cy={AT[Math.floor(cell / 3)]} r="1.7" fill="currentColor" />
			))}
		</svg>
	)
}

/** The face a deal shows: it changes with every deal. */
export const faceOf = (turn: number) => ((turn * 2 + 4) % 6) + 1

/** The page's one amber button: deals a fresh hand. The die tumbles on each deal (it is keyed by the turn). */
export function DealButton({
	turn,
	busy,
	onDeal,
	className = "",
	tabIndex,
}: {
	turn: number
	/** The next hand is still on its way. */
	busy: boolean
	onDeal: () => void
	className?: string
	tabIndex?: number
}) {
	return (
		<button
			type="button"
			className={primaryButtonClass("pill", `d-deal ${className}`)}
			data-d-deal=""
			onClick={onDeal}
			aria-busy={busy || undefined}
			tabIndex={tabIndex}
			{...(busy ? { "data-busy": "" } : turn > 0 ? { "data-dealt": "" } : {})}
		>
			<Die key={turn} face={faceOf(turn)} />
			Deal again
		</button>
	)
}
