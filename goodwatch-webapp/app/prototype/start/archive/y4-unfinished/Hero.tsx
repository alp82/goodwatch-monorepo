// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": the hero.
// What the visitor loved are several small posters; what GoodWatch recommends is ONE title at a time, big, like an
// answer. The hero shows it on its 16:9 still: on a desktop the still stands whole at the right and fades into the
// panel at its left edge (the fade lies on the picture only), with a soft light of the still's own colors behind
// everything; on a phone it is the top of a tall card. In front stands the title's poster at card size (a plain white
// hairline around it: no heart, no amber ring), under the label "Recommended for you". Then the title, large, what
// is known of it (year, a film's runtime, genres), the taste match as a large figure, the GoodWatch score, the why
// written out in the read's own colors, and one link to the title's page.
// "Next" (or a thumbnail of "Up next for you", Queue.tsx) hands the hero over: the still before it dissolves while
// the new one comes in from a little closer and a little to the right, and the words rise in turn (transform and
// opacity only; y4.css). The new still is loaded before the handover begins. The hero never advances by itself.
// Nothing here changes the hero's height: every part has its room (y4.css).
import { ArrowRightIcon, ChevronRightIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { FingerPrintIcon } from "@heroicons/react/24/solid"
import { Link } from "@remix-run/react"
import { Fragment, useEffect, useRef, useState } from "react"
import gwLogo from "~/img/goodwatch-logo.webp?no-inline"
import { recKey } from "~/prototype/start/kit"
import ScoreRing from "~/ui/details/hero/ScoreRing"
import { assetUrl } from "~/utils/asset-url"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { inkOf } from "./hues"
import { shortTitle } from "./loved"
import { reducedMotion } from "./model"
import type { Pick } from "./picks"
import { STILL_SIZES, markStill, stillOf, stillSet, stillUrl, thumbUrl } from "./stills"
import { type WhyPiece, whyText } from "./why"

/** What the hero shows of one recommendation. A new object for the same title only changes its words. */
export type Lead = { pick: Pick; why: WhyPiece[]; meta: string; tagline: string | null }

/** Why the hero is empty: nothing loved yet, the recommendations are on their way, or there are none to give. */
export type Idle = "empty" | "wait" | "none"

/** How long the face before it takes to dissolve once the new one is ready (y4.css `y4-face-out`). */
const LEAVE_MS = 760
/** A still that hasn't loaded by then is handed over anyway, and shows as it arrives. */
const READY_MS = 1100
/** The match counts up from this far below, over this long. */
const CLIMB = 24
const CLIMB_MS = 900

/** The match figure: it counts up to its number as the face lands. */
function Match({ value, go }: { value: number; go: boolean }) {
	const [shown, setShown] = useState(value)
	// Where the figure stands, so a climb that is cut short (or a new number) goes on from there.
	const at = useRef<number | null>(null)
	useEffect(() => {
		if (!go) return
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
			if (!began) began = now + 260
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
	}, [value, go])
	return (
		<span className="y4-match" role="img" aria-label={`${value}% taste match`}>
			<span aria-hidden className="y4-match-fig font-display">
				{shown}
				<i>%</i>
			</span>
			<span aria-hidden className="y4-match-cap">
				<FingerPrintIcon />
				taste match
			</span>
		</span>
	)
}

/** One recommendation as the hero shows it. Two stand over each other while one hands over to the next. */
function Face({
	lead,
	ready,
	gone,
	onReady,
}: {
	lead: Lead
	/** Its still is loaded: it may come in. */
	ready: boolean
	/** On its way out: it dissolves where it stands. */
	gone: boolean
	onReady: () => void
}) {
	const { title } = lead.pick
	const [broken, setBroken] = useState(false)
	const state = broken ? "none" : stillOf(title.backdrop_path)
	// A small or oddly shaped still would be soft or cut at this size: it only lends the hero its colors.
	const still = state === "good" ? title.backdrop_path : null
	const light = state !== "none" && title.backdrop_path ? thumbUrl(title.backdrop_path) : null
	const picture = useRef<HTMLImageElement>(null)
	const told = useRef(false)
	const tell = () => {
		if (told.current) return
		told.current = true
		onReady()
	}
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per still
	useEffect(() => {
		if (!still || (picture.current?.complete && picture.current.naturalWidth > 0)) return tell()
		const timer = window.setTimeout(tell, READY_MS)
		return () => window.clearTimeout(timer)
	}, [still])

	const name = title.title
	const why = whyText(lead.why)
	return (
		<div
			className="y4-face"
			data-y4-face={gone ? undefined : recKey(title)}
			{...(ready ? { "data-y4-ready": "" } : {})}
			{...(gone ? { "data-y4-gone": "", inert: "", "aria-hidden": true } : {})}
			{...(still ? {} : { "data-y4-nostill": "" })}
		>
			{/* The still's own colors as a soft light behind everything (the poster's, without a still). */}
			<img
				aria-hidden
				className="y4-face-light"
				src={light ?? tmdbImageUrl(title.poster_path, "w154")}
				alt=""
				decoding="async"
				draggable={false}
			/>
			<span aria-hidden className="y4-face-still">
				{still ? (
					<img
						ref={picture}
						className="y4-face-img"
						src={stillUrl(still)}
						srcSet={stillSet(still)}
						sizes={STILL_SIZES}
						alt=""
						decoding="async"
						draggable={false}
						onLoad={tell}
						onError={() => {
							markStill(still, "none")
							setBroken(true)
						}}
					/>
				) : (
					<span className="y4-face-film" />
				)}
			</span>
			{/* The title's own line, where a film poster carries it: on the picture's lower edge (a desktop only). */}
			{still && lead.tagline && lead.tagline.length <= 72 ? <p className="y4-face-tag">{lead.tagline}</p> : null}
			<div className="y4-face-body">
				<Link to={title.href} discover="none" className="y4-face-poster" aria-hidden tabIndex={-1}>
					<img src={tmdbImageUrl(title.poster_path, "w342")} alt="" decoding="async" draggable={false} />
				</Link>
				<div className="y4-face-head">
					<h3
						className="y4-face-title font-display"
						{...(name.length > 34 ? { "data-long": "2" } : name.length > 20 ? { "data-long": "1" } : {})}
					>
						{name}
					</h3>
					<p className="y4-face-meta">{lead.meta}</p>
				</div>
				<div className="y4-face-figs">
					<Match value={title.match} go={ready} />
					<i aria-hidden className="y4-face-rule" />
					<span className="y4-face-score">
						<ScoreRing media={{ details: { goodwatch_overall_score_normalized_percent: title.score } }} size={46} />
					</span>
				</div>
				<div className="y4-face-why">
					<p key={why} className="y4-why" data-y4-why>
						{lead.why.map((piece, i) =>
							piece.key ? (
								<b
									// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
									key={i}
									className="y4-q font-display"
									style={{ color: inkOf(piece.key, piece.text) }}
									data-y4-q={piece.key}
								>
									{piece.text}
								</b>
							) : piece.name ? (
								// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
								<em key={i}>{piece.text}</em>
							) : (
								// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
								<Fragment key={i}>{piece.text}</Fragment>
							),
						)}
					</p>
				</div>
			</div>
		</div>
	)
}

/** The faces as they are drawn: the one on show, and the one dissolving under it. */
type Faces = { now: Lead | null; was: Lead | null; turn: number }

const keyOf = (lead: Lead) => recKey(lead.pick.title)

export function Hero({
	lead,
	at,
	of,
	idle,
	sharper,
	onNext,
	onWarmNext,
}: {
	/** The recommendation on show; null while there is none. */
	lead: Lead | null
	/** Its place among the recommendations, from 1. */
	at: number
	of: number
	idle: Idle
	/** The taste sharpened and brought this one: said quietly for a moment. */
	sharper: boolean
	onNext: () => void
	/** The pointer rests on "Next": the next still may load. */
	onWarmNext: () => void
}) {
	const [faces, setFaces] = useState<Faces>({ now: null, was: null, turn: 0 })
	// The titles whose still has loaded here: a face comes in once its own is among them.
	const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set())
	useEffect(() => {
		setFaces((before) => {
			if (before.now === lead) return before
			if (before.now && lead && keyOf(before.now) === keyOf(lead)) return { ...before, now: lead }
			return { now: lead, was: before.now, turn: before.turn + 1 }
		})
	}, [lead])
	const landed = !!faces.now && loaded.has(keyOf(faces.now))
	// The face before leaves once the new one is ready (or at once, when nothing follows it).
	const leaving = !!faces.was && (landed || !faces.now)
	const turn = faces.turn
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(
			() => setFaces((before) => (before.turn === turn && before.was ? { ...before, was: null } : before)),
			LEAVE_MS,
		)
		return () => window.clearTimeout(timer)
	}, [leaving, turn])

	const { now, was } = faces
	const title = now?.pick.title ?? null
	return (
		<div
			className="y4-hero"
			data-y4-hero={title ? recKey(title) : idle}
			{...(now ? { "data-on": "" } : {})}
			{...(landed ? { "data-y4-landed": "" } : {})}
		>
			{/* The empty hero: a dashed film frame, and one line. */}
			<div aria-hidden={!!now} className="y4-hero-frame" {...(idle === "wait" && !now ? { "data-y4-wait": "" } : {})}>
				<i aria-hidden className="y4-hero-gate" />
				{!now && idle !== "wait" ? (
					<p className="y4-hero-line">
						<HeartOutline aria-hidden />
						{idle === "none"
							? "Nothing close enough yet. Love another and your recommendation appears here."
							: "Tap one you loved above. Your recommendation appears here."}
					</p>
				) : null}
			</div>

			{[was, now].map((face) =>
				face ? (
					<Face
						key={keyOf(face)}
						lead={face}
						ready={face === was || landed}
						gone={face === was && leaving}
						onReady={() => setLoaded((had) => (had.has(keyOf(face)) ? had : new Set(had).add(keyOf(face))))}
					/>
				) : null,
			)}

			<div className="y4-hero-top">
				<h2 id="y4-recs-title" className="y4-hero-label">
					<img aria-hidden src={assetUrl(gwLogo)} alt="" decoding="async" />
					Recommended for you
				</h2>
				{now && of > 1 ? (
					<span className="y4-hero-count" aria-label={`Recommendation ${at} of ${of}`}>
						{at} <i>of</i> {of}
					</span>
				) : null}
				<span className="y4-hero-note" aria-live="polite" {...(sharper && now ? { "data-on": "" } : {})}>
					{sharper && now ? "Sharper now" : ""}
				</span>
			</div>

			<div className="y4-hero-acts" {...(now ? {} : { inert: "", "aria-hidden": true })}>
				{title ? (
					<Link to={title.href} discover="none" className="y4-hero-open" data-y4-open>
						<span>Open {shortTitle(title.title)}</span>
						<ArrowRightIcon aria-hidden />
					</Link>
				) : (
					<span className="y4-hero-open" />
				)}
				<button
					type="button"
					className="y4-hero-next"
					data-y4-next
					disabled={!now || of < 2}
					aria-label="Next recommendation"
					onClick={onNext}
					onPointerEnter={onWarmNext}
					onFocus={onWarmNext}
				>
					Next
					<ChevronRightIcon aria-hidden />
				</button>
			</div>
		</div>
	)
}
