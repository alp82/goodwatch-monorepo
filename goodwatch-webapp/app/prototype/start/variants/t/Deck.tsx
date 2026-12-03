// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant t, "The deck": the pile and its three answers.
// One large poster card on a pile, and beside it the title with three real buttons: Loved it, Not for me, Haven't
// seen it. The card itself is the same answers as gestures: drag it right or left (a mouse can also flick it up for
// "Haven't seen it"; a finger can't, up and down scroll the page), and it follows with a slight tilt while the
// answer's stamp comes up, then flies off as the card under it rises. The arrow keys answer too, only while the deck
// holds the focus (and stop there, so the prototype's switcher doesn't cycle).
// Only transform and opacity move (t.css). With reduced motion the next card is simply there.
import { EyeSlashIcon, HandThumbDownIcon, HeartIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type KeyboardEvent,
	type PointerEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react"
import type { RecKey } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { ScorePill } from "~/ui/poster-card/ScorePill"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import type { Answer, Card } from "./deck"
import { reducedMotion } from "./model"

/** The layout effect, where there is a layout (the server has none and says so). */
const useLayout = typeof window === "undefined" ? useEffect : useLayoutEffect

const STAMP: Record<Answer, string> = { loved: "Loved it", no: "Not for me", unseen: "Haven't seen it" }

type Offset = { x: number; y: number; r: number }
type Ghost = { card: Card; kind: Answer; from: Offset | null }
type Drag = {
	id: number
	el: HTMLElement
	x0: number
	y0: number
	width: number
	touch: boolean
	moved: boolean
	x: number
	y: number
	at: number
	speed: number
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const moved = ({ x, y, r }: Offset) => `translate3d(${x}px, ${y}px, 0) rotate(${r}deg)`
/** How far a card is dragged before letting go answers. */
const reach = (width: number) => Math.min(120, width * 0.5)

function Face({ card, live }: { card: Card; live: boolean }) {
	const path = card.title.poster_path
	return (
		<>
			{path ? (
				<img
					className="t-dcard-img"
					src={tmdbImageUrl(path, "w342")}
					srcSet={`${tmdbImageUrl(path, "w342")} 342w, ${tmdbImageUrl(path, "w500")} 500w`}
					sizes="(min-width: 1200px) 248px, (min-width: 1080px) 220px, (min-width: 640px) 200px, 142px"
					alt=""
					loading="lazy"
					decoding="async"
					draggable={false}
				/>
			) : (
				<span className="t-dcard-blank">{card.title.title}</span>
			)}
			{live && (
				<>
					<span className="t-dcard-score">
						<ScorePill goodwatch={card.title.score} score={null} mark={null} size="L" />
					</span>
					<span className="t-stamp t-stamp-loved" aria-hidden>
						{STAMP.loved}
					</span>
					<span className="t-stamp t-stamp-no" aria-hidden>
						{STAMP.no}
					</span>
					<span className="t-stamp t-stamp-unseen" aria-hidden>
						{STAMP.unseen}
					</span>
				</>
			)}
		</>
	)
}

export function Deck({
	queue,
	canUndo,
	onAnswer,
	onUndo,
	onReset,
}: {
	/** The pile: the card on top, then the one under it. Empty: every title has been dealt. */
	queue: readonly Card[]
	canUndo: boolean
	onAnswer: (kind: Answer) => void
	onUndo: () => void
	onReset: () => void
}) {
	const top = queue[0] ?? null
	const pile = useRef<HTMLDivElement>(null)
	const els = useRef(new Map<RecKey, HTMLElement>())
	const drag = useRef<Drag | null>(null)
	// The cards that were answered and are on their way out.
	const [ghosts, setGhosts] = useState<Ghost[]>([])
	const flying = useRef(new Set<RecKey>())

	const rest = (el: HTMLElement | null) => {
		if (el) {
			el.style.transition = ""
			el.style.transform = ""
			for (const name of ["--t-loved", "--t-no", "--t-unseen"]) el.style.removeProperty(name)
		}
		pile.current?.style.removeProperty("--t-pull")
	}

	const commit = useCallback(
		(kind: Answer, from: Offset | null) => {
			if (!top) return
			pile.current?.style.removeProperty("--t-pull")
			if (!reducedMotion()) setGhosts((was) => [...was.filter((g) => g.card.key !== top.key).slice(-2), { card: top, kind, from }])
			else rest(els.current.get(top.key) ?? null)
			onAnswer(kind)
		},
		// `rest` only touches refs.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[top, onAnswer],
	)

	// A card that was answered flies off from where it was let go (or from the pile, for a button or a key).
	useLayout(() => {
		for (const key of flying.current) if (!ghosts.some((ghost) => ghost.card.key === key)) flying.current.delete(key)
		for (const ghost of ghosts) {
			const key = ghost.card.key
			const el = els.current.get(key)
			if (!el || flying.current.has(key)) continue
			flying.current.add(key)
			const from = ghost.from ?? { x: 0, y: 0, r: 0 }
			const side = el.offsetWidth * 1.1 + 48
			const to: Offset =
				ghost.kind === "loved"
					? { x: side, y: from.y + 18, r: 13 }
					: ghost.kind === "no"
						? { x: -side, y: from.y + 18, r: -13 }
						: { x: from.x, y: -el.offsetHeight * 0.7, r: from.r }
			// From a button the card leans into its answer first, so the stamp is read before it goes.
			const lean: Offset = { x: to.x * 0.07, y: to.y * 0.07, r: to.r * 0.25 }
			const frames = ghost.from
				? [
						{ transform: moved(from), opacity: 1 },
						{ transform: moved(to), opacity: 0 },
					]
				: [
						{ transform: moved(from), opacity: 1, offset: 0 },
						{ transform: moved(lean), opacity: 1, offset: 0.42, easing: "cubic-bezier(0.5, 0, 0.9, 0.5)" },
						{ transform: moved(to), opacity: 0, offset: 1 },
					]
			el.style.transition = "none"
			const gone = () => {
				flying.current.delete(key)
				setGhosts((was) => was.filter((g) => g !== ghost))
			}
			const run = el.animate(frames, {
				duration: ghost.from ? 260 : 480,
				easing: ghost.from ? "cubic-bezier(0.3, 0.6, 0.5, 1)" : "ease-out",
				fill: "forwards",
			})
			run.onfinish = gone
			run.oncancel = gone
		}
	}, [ghosts])

	const undo = () => {
		// A card still on its way out comes straight back.
		for (const ghost of ghosts) {
			const el = els.current.get(ghost.card.key)
			for (const run of el?.getAnimations() ?? []) run.cancel()
			rest(el ?? null)
		}
		flying.current.clear()
		setGhosts([])
		onUndo()
	}

	// ---- The card as a gesture -------------------------------------------------------------------------------

	const follow = (d: Drag) => {
		const r = reducedMotion() ? 0 : clamp((d.x / d.width) * 9, -8, 8)
		d.el.style.transform = moved({ x: d.x, y: d.y, r })
		const far = reach(d.width)
		const up = !d.touch && -d.y > Math.abs(d.x) ? clamp((-d.y - 14) / (far - 14), 0, 1) : 0
		const side = up ? 0 : clamp((Math.abs(d.x) - 14) / (far - 14), 0, 1)
		d.el.style.setProperty("--t-loved", String(d.x > 0 ? side : 0))
		d.el.style.setProperty("--t-no", String(d.x < 0 ? side : 0))
		d.el.style.setProperty("--t-unseen", String(up))
		pile.current?.style.setProperty("--t-pull", String(Math.max(side, up)))
	}

	const onDown = (event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0 || drag.current) return
		const el = event.currentTarget
		drag.current = {
			id: event.pointerId,
			el,
			x0: event.clientX,
			y0: event.clientY,
			width: el.offsetWidth,
			touch: event.pointerType === "touch",
			moved: false,
			x: 0,
			y: 0,
			at: event.timeStamp,
			speed: 0,
		}
		el.setPointerCapture(event.pointerId)
	}
	const onMove = (event: PointerEvent<HTMLDivElement>) => {
		const d = drag.current
		if (!d || d.id !== event.pointerId) return
		const dx = event.clientX - d.x0
		const dy = event.clientY - d.y0
		if (!d.moved) {
			if (Math.hypot(dx, dy) < 6) return
			d.moved = true
			d.el.style.transition = "none"
		}
		const dt = Math.max(1, event.timeStamp - d.at)
		d.speed = 0.6 * d.speed + (0.4 * (dx - d.x)) / dt
		d.at = event.timeStamp
		d.x = dx
		// A finger moves the card sideways only (up and down belong to the page); a mouse can lift it.
		d.y = d.touch ? 0 : dy < 0 ? dy : dy * 0.2
		follow(d)
	}
	const onUp = (event: PointerEvent<HTMLDivElement>) => {
		const d = drag.current
		if (!d || d.id !== event.pointerId) return
		drag.current = null
		if (!d.moved) return
		const far = reach(d.width)
		// A flick: still moving fast when let go (a card held still for a moment was not flicked).
		const flick =
			event.timeStamp - d.at < 80 &&
			Math.abs(d.speed) > 0.45 &&
			Math.abs(d.x) > 28 &&
			Math.sign(d.speed) === Math.sign(d.x)
		const kind: Answer | null =
			!d.touch && -d.y > far && -d.y > Math.abs(d.x)
				? "unseen"
				: d.x > far || (flick && d.x > 0)
					? "loved"
					: d.x < -far || (flick && d.x < 0)
						? "no"
						: null
		if (!kind || event.type === "pointercancel") return rest(d.el)
		commit(kind, { x: d.x, y: d.y, r: clamp((d.x / d.width) * 9, -8, 8) })
	}

	// The arrows, while the deck holds the focus. They stop here: the prototype's switcher cycles on them otherwise.
	const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
		const kind: Answer | null =
			event.key === "ArrowRight" ? "loved" : event.key === "ArrowLeft" ? "no" : event.key === "ArrowDown" ? "unseen" : null
		if (!kind) return
		event.preventDefault()
		if (!event.repeat) commit(kind, null)
	}

	const shown: { card: Card; pos: number | null; kind?: Answer }[] = [
		...ghosts.map((ghost) => ({ card: ghost.card, pos: null, kind: ghost.kind })),
		...queue
			.slice(0, 2)
			.filter((card) => !ghosts.some((ghost) => ghost.card.key === card.key))
			.map((card, pos) => ({ card, pos })),
	]

	return (
		<div className="t-deck" data-t-deck="" onKeyDown={onKey}>
			<div
				ref={pile}
				className="t-pile"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: the pile takes the focus so the arrow keys can answer
				tabIndex={top ? 0 : undefined}
				role="group"
				aria-label={
					top
						? `${top.title.title}, ${top.title.release_year}. Right arrow: loved it. Left arrow: not for me. Down arrow: haven't seen it.`
						: "No cards left"
				}
			>
				<div className="t-plate" aria-hidden />
				{shown.map(({ card, pos, kind }) => (
					<div
						key={card.key}
						ref={(el) => {
							if (el) els.current.set(card.key, el)
							else els.current.delete(card.key)
						}}
						className="t-dcard"
						data-t-dcard={card.key}
						{...(pos === null ? { "data-gone": kind, "aria-hidden": true } : { "data-pos": pos })}
						{...(pos === 0
							? { onPointerDown: onDown, onPointerMove: onMove, onPointerUp: onUp, onPointerCancel: onUp }
							: { "aria-hidden": true })}
					>
						<Face card={card} live={pos !== 1} />
					</div>
				))}
				{!top && !ghosts.length && (
					<div className="t-pile-end">
						<p>That was the whole pile.</p>
					</div>
				)}
			</div>

			<div className="t-ask">
				{top ? (
					<div key={top.key} className="t-ask-text" aria-live="polite" data-t-top={top.key}>
						<p className="t-ask-meta">
							{top.title.media_type === "show" ? "Show" : "Movie"} · {top.title.release_year}
						</p>
						<h3 className="t-ask-title font-display">
							<Link to={top.title.href} discover="none" prefetch="none">
								{top.title.title}
							</Link>
						</h3>
					</div>
				) : (
					<div className="t-ask-text">
						<p className="t-ask-meta">Your picks stay as they are</p>
						<h3 className="t-ask-title font-display">You answered them all</h3>
					</div>
				)}
				<div className="t-answers">
					<button
						type="button"
						className={primaryButtonClass("outline", "t-btn t-btn-loved")}
						disabled={!top}
						data-t-answer="loved"
						onClick={() => commit("loved", null)}
					>
						<HeartIcon aria-hidden />
						Loved it
						<kbd aria-hidden>→</kbd>
					</button>
					<button
						type="button"
						className="t-btn t-btn-no"
						disabled={!top}
						data-t-answer="no"
						onClick={() => commit("no", null)}
					>
						<HandThumbDownIcon aria-hidden />
						Not for me
						<kbd aria-hidden>←</kbd>
					</button>
					<button
						type="button"
						className="t-btn t-btn-unseen"
						disabled={!top}
						data-t-answer="unseen"
						onClick={() => commit("unseen", null)}
					>
						<EyeSlashIcon aria-hidden />
						Haven’t seen it
						<kbd aria-hidden>↓</kbd>
					</button>
				</div>
				{top ? (
					<button type="button" className="t-undo" disabled={!canUndo} data-t-undo="" onClick={undo}>
						Undo
					</button>
				) : (
					<button type="button" className="t-undo" data-t-reset="" onClick={onReset}>
						Start over
					</button>
				)}
			</div>
		</div>
	)
}
