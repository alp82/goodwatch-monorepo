// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant q, "This or that": the module under the list.
// The member page's duel (ui/start/member/ThisOrThat.tsx) brought to guests as the way to show the recommendations:
// - the duel: "Which would you rather watch tonight?" and two posters. The whole poster is the action; the pair hands
//   over to the next with the member component's own motion (start.css `start-duel-view`, `data-duel-side`,
//   `data-nod`: the chosen side nods, the next two slide in from their sides). "Haven't seen either" deals another
//   pair. The arrow keys choose while the keyboard is in the module;
// - "Your picks so far": the kit's recommendations for the choices, with the site's match pill, updated in place
//   (a pick that stays glides to its new place, a new one comes up), and one line that says what the choices share
//   in the fingerprint's own words (pairs.ts `learnedFrom`), or which titles they were;
// - after five choices the module turns into the picks at full width, with today's sign-up nudge
//   (ui/start/spotlight/ForYouPanel.tsx `fy-save`, its button as an outline: the dice is the page's one amber fill)
//   and "Keep going".
// The module's box never changes size (q.css `--q-tot-h`).
import { ArrowPathIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type KeyboardEvent,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react"
import { type RecTitle, SparkPoster, recKey } from "~/prototype/start/kit"
import { getFingerprintMeta } from "~/ui/fingerprint/fingerprintMeta"
import "~/ui/start/spotlight/for-you-accordion.css"
import type { SizeRule } from "~/utils/tmdb-image"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { reducedMotion } from "./model"
import { ENOUGH, type Pair } from "./pairs"
import { type Candidate, DUEL_POSTER, type Duel, PICKS } from "./useDuel"

type Side = "left" | "right"

/** How long the chosen poster nods before the next pair comes (the member duel's 300 ms motion, a little cut). */
const BEAT_MS = 250

const PICK_SIZES: SizeRule[] = [
	["(min-width: 1280px)", "126px"],
	["(min-width: 1024px)", "120px"],
	["(min-width: 640px)", "136px"],
	[null, "120px"],
]
const ENOUGH_SIZES: SizeRule[] = [
	["(min-width: 1024px)", "188px"],
	["(min-width: 640px)", "160px"],
	[null, "180px"],
]

const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

// ---------------------------------------------------------------------------------------------------------
// The duel

function DuelSide({
	candidate,
	side,
	nod,
	onChoose,
}: {
	candidate: Candidate
	side: Side
	nod: boolean
	onChoose: (side: Side) => void
}) {
	const title = candidate.title
	return (
		<button
			type="button"
			className="q-tot-side"
			data-q-side={side}
			aria-label={`${title.title}${title.release_year ? `, ${title.release_year}` : ""}: I'd rather watch this one`}
			onClick={() => onChoose(side)}
		>
			{/* The same button, a new inside: the keyboard's focus stays on the side while its title changes. */}
			<span key={candidate.key} className="q-tot-side-in" data-duel-side={side} data-nod={nod || undefined}>
				<span className="q-tot-art">
					<img src={tmdbImageUrl(title.poster_path, DUEL_POSTER)} alt="" loading="lazy" draggable={false} />
					<span aria-hidden className="q-tot-key">
						{side === "left" ? "←" : "→"}
					</span>
				</span>
				<span className="q-tot-text">
					<span className="q-tot-name">{title.title}</span>
					<span className="q-tot-meta">
						{[title.release_year, title.media_type === "show" ? "Show" : "Movie"].filter(Boolean).join(" · ")}
					</span>
				</span>
			</span>
		</button>
	)
}

function Marks({ step }: { step: number }) {
	return (
		<span className="q-tot-marks" aria-hidden>
			{Array.from({ length: ENOUGH }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: one mark per choice
				<i key={i} data-on={i < step ? "done" : i === step ? "now" : undefined} />
			))}
		</span>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The picks

/** What the choices say so far: the qualities they share, or simply which titles they were. Never made up. */
function LearnedLine({ duel }: { duel: Duel }) {
	if (!duel.chosen.length)
		return (
			<p className="q-tot-learned" data-q-learned="none">
				Every choice tells GoodWatch a little more about your taste. Your first picks land here.
			</p>
		)
	if (duel.failed)
		return (
			<p className="q-tot-learned" data-q-learned="failed">
				Couldn’t read your picks just now. Your next choice tries again.
			</p>
		)
	const { toward, away } = duel.learned
	if (!toward.length) {
		const names = duel.chosen.map((candidate) => candidate.title.title)
		const last = names.slice(-3)
		return (
			<p className="q-tot-learned" data-q-learned="titles">
				<span>
					Because you picked <b>{joinNames(last)}</b>
					{names.length > last.length ? ` and ${names.length - last.length} more` : ""}.
				</span>
			</p>
		)
	}
	// `spare`: the third quality steps aside on a phone when the line also says what the choices lean away from.
	const chip = (key: string, spare: boolean) => {
		const meta = getFingerprintMeta(key)
		return (
			<span
				key={key}
				className="q-tot-chip"
				style={{ "--q-quality": meta.color } as CSSProperties}
				{...(spare ? { "data-q-spare": "" } : {})}
			>
				<i aria-hidden />
				{meta.label}
			</span>
		)
	}
	return (
		<p className="q-tot-learned" data-q-learned="qualities">
			<span>Leaning towards</span>
			{toward.map((key, i) => chip(key, i === 2 && away.length > 0))}
			{away.length > 0 && (
				<span className="q-tot-less">
					less of
					{away.map((key) => chip(key, false))}
				</span>
			)}
		</p>
	)
}

/**
 * The picks, best match first. A pick that stays glides to its new place (measured before and after, moved with a
 * transform), a new one comes up in its place, and the places a first answer hasn't filled yet stand as outlines.
 */
function Picks({
	duel,
	sizes,
	maxWidth,
}: {
	duel: Duel
	sizes: SizeRule[]
	maxWidth: number
}) {
	const row = useRef<HTMLUListElement>(null)
	const places = useRef(new Map<string, { x: number; y: number }>())
	const before = useRef(new Set<string>())
	const keys = duel.picks.map(recKey)
	const order = keys.join(",")
	// Which picks are new with this answer, in order: they come up one after another.
	const fresh = keys.filter((key) => !before.current.has(key))
	useLayoutEffect(() => {
		const list = row.current
		if (!list) return
		const now = new Map<string, { x: number; y: number }>()
		const moved: [HTMLElement, number, number][] = []
		for (const item of list.querySelectorAll<HTMLElement>("[data-q-pick]")) {
			const key = item.dataset.qPick as string
			const at = { x: item.offsetLeft, y: item.offsetTop }
			now.set(key, at)
			const was = places.current.get(key)
			if (was && (was.x !== at.x || was.y !== at.y)) moved.push([item, was.x - at.x, was.y - at.y])
		}
		const changed = places.current.size > 0 && [...now.keys()].some((key) => !places.current.has(key))
		places.current = now
		before.current = new Set(now.keys())
		if (reducedMotion()) return
		for (const [item, dx, dy] of moved)
			item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
				duration: 460,
				easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
			})
		// A row that scrolls sideways shows its start again: that is where the new best picks stand.
		if (changed && list.scrollLeft > 0) list.scrollTo({ left: 0, behavior: "smooth" })
	}, [order])
	const chosen = new Map(duel.chosen.map((candidate) => [candidate.key, candidate.title.title]))
	const several = duel.chosen.length > 1
	const ghosts = Math.max(0, PICKS - duel.picks.length)
	return (
		<ul ref={row} className="q-tot-row" aria-label="Your picks so far" aria-busy={duel.stale || undefined} data-q-picks={duel.picks.length}>
			{duel.picks.map((title: RecTitle) => {
				const key = recKey(title)
				const from = chosen.get(title.becauseKey)
				const at = fresh.indexOf(key)
				return (
					<li
						key={key}
						className="q-tot-pick"
						data-q-pick={key}
						{...(at >= 0 ? { "data-q-new": "", style: { "--i": at } as CSSProperties } : {})}
					>
						<SparkPoster title={title} sizes={sizes} maxWidth={maxWidth} match={title.match} matchReasons={title.reasons} />
						{/* With one choice every pick is close to it: the line under a pick starts with the second. */}
						<span className="q-tot-why" title={from && several ? `Closest to ${from}, which you picked` : undefined}>
							{from && several ? (
								<>
									Close to <b>{from}</b>
								</>
							) : null}
						</span>
					</li>
				)
			})}
			{Array.from({ length: ghosts }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: identical empty places
				<li key={`ghost-${i}`} className="q-tot-ghost" aria-hidden>
					<i />
				</li>
			))}
		</ul>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The module

export function ThisOrThat({ duel }: { duel: Duel }) {
	const panel = useRef<HTMLDivElement>(null)
	// The pair that was just answered stays for a beat (its chosen side nods) while the picks already change.
	const [leaving, setLeaving] = useState<{ pair: Pair; side: Side } | null>(null)
	const timer = useRef(0)
	useEffect(() => () => window.clearTimeout(timer.current), [])
	/** The keyboard was in the module when the view changed: it stays there. */
	const keepFocus = useRef(false)

	const pair = leaving?.pair ?? duel.pair
	const view = leaving ? "duel" : duel.view
	const { choose, skip, keepGoing, restart } = duel

	const noteFocus = () => {
		keepFocus.current = !!panel.current?.contains(document.activeElement)
	}
	const onChoose = useCallback(
		(side: Side) => {
			if (leaving || !duel.pair || duel.view !== "duel") return
			noteFocus()
			choose(side)
			if (reducedMotion()) return
			setLeaving({ pair: duel.pair, side })
			timer.current = window.setTimeout(() => setLeaving(null), BEAT_MS)
		},
		[leaving, duel.pair, duel.view, choose],
	)
	// The focus follows the view: the way on when the duel rests, the duel when it goes on.
	useEffect(() => {
		if (!keepFocus.current) return
		keepFocus.current = false
		if (panel.current?.contains(document.activeElement)) return
		panel.current?.querySelector<HTMLElement>("[data-q-focus]")?.focus({ preventScroll: true })
	}, [view])

	// The arrow keys choose while the keyboard is in the module (and never reach the prototype's switcher then).
	const onKeys = (event: KeyboardEvent<HTMLDivElement>) => {
		if (view !== "duel" || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
		event.preventDefault()
		onChoose(event.key === "ArrowLeft" ? "left" : "right")
	}

	const count = duel.chosen.length
	const said =
		view === "duel"
			? count
				? `${count} ${count === 1 ? "choice" : "choices"}`
				: ""
			: `${count} choices`

	return (
		<section className="q-wrap q-tot" aria-labelledby="q-tot-prompt">
			{/* biome-ignore lint/a11y/noStaticElementInteractions: the arrow keys choose inside the module */}
			<div ref={panel} className="q-tot-panel" data-q-duel={view} onKeyDown={onKeys}>
				{view === "duel" && pair ? (
					<div key="duel" className="q-tot-view start-duel-view">
						<div className="q-tot-duel">
							<h2 id="q-tot-prompt" className="q-tot-prompt" tabIndex={-1} data-q-focus>
								Which would you rather watch tonight?
							</h2>
							<div className="q-tot-sides" data-q-pair={`${pair.left.key},${pair.right.key}`} data-q-kind={pair.kind}>
								<DuelSide candidate={pair.left} side="left" nod={leaving?.side === "left"} onChoose={onChoose} />
								<DuelSide candidate={pair.right} side="right" nod={leaving?.side === "right"} onChoose={onChoose} />
							</div>
							<div className="q-tot-foot">
								<Marks step={duel.step} />
								<span className="q-tot-count" aria-live="polite">
									{said}
								</span>
								{count > 0 && (
									<button
										type="button"
										className="q-tot-quiet q-tot-icon"
										aria-label="Start over"
										title="Start over"
										onClick={() => {
											noteFocus()
											restart()
										}}
									>
										<ArrowPathIcon aria-hidden />
									</button>
								)}
								<button type="button" className="q-tot-quiet" data-q-skip onClick={skip}>
									Haven’t seen either
								</button>
							</div>
						</div>
						<div className="q-tot-picks">
							<div className="q-tot-picks-head">
								<h3 className="q-tot-title">Your picks so far</h3>
								<LearnedLine duel={duel} />
							</div>
							<Picks duel={duel} sizes={PICK_SIZES} maxWidth={160} />
						</div>
					</div>
				) : (
					<div key="enough" className="q-tot-view start-duel-view">
						<div className="q-tot-enough">
							<div className="q-tot-enough-head">
								<h2 id="q-tot-prompt" className="q-tot-prompt">
									{view === "dry"
										? "That’s every pair we had. Here’s what we’d put on for you."
										: "That’s enough to go on. Here’s what we’d put on for you."}
								</h2>
								<LearnedLine duel={duel} />
							</div>
							<div className="q-tot-acts">
								{view === "enough" && (
									<button
										type="button"
										className="q-tot-quiet"
										data-q-keep
										data-q-focus
										onClick={() => {
											noteFocus()
											keepGoing()
										}}
									>
										Keep going
									</button>
								)}
								<button
									type="button"
									className="q-tot-quiet q-tot-icon"
									aria-label="Start over"
									title="Start over"
									{...(view === "dry" ? { "data-q-focus": "" } : {})}
									onClick={() => {
										noteFocus()
										restart()
									}}
								>
									<ArrowPathIcon aria-hidden />
								</button>
							</div>
							<Picks duel={duel} sizes={ENOUGH_SIZES} maxWidth={200} />
							<div aria-hidden className="q-tot-fill" />
							<Link to="/sign-up" discover="none" className="fy-save q-tot-save">
								<div>
									<h3>Make these recommendations yours</h3>
									<p>Save your taste and keep these picks.</p>
								</div>
								<span className="q-tot-save-cta">
									Create an account <span aria-hidden>→</span>
								</span>
							</Link>
						</div>
					</div>
				)}
			</div>
		</section>
	)
}
