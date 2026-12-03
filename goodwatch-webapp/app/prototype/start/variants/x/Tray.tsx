// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant x, "The tray".
// In variant u the picks panel starts under the screen's foot on arrival, so the first tap's answer lands out of
// sight. Here the panel's top edge is always in reach: while the real panel (Panel.tsx) is under the foot, a tray
// stands at the foot of the screen in the panel's own column, on the panel's own surface.
// - Slim, nothing loved: "Your picks so far", the one line, a few small dashed places. So on arrival a guest already
//   sees where picks will land.
// - The first loved title: the tray rises. The first picks as real poster cards with their match pills (122 px wide
//   from 768 px; on a phone a rail that scrolls sideways), "Because you loved ...", the loved titles as small posters
//   that take a tap back, "See all picks" (to the whole panel), and from three loved "Keep these picks" (to the
//   panel's foot, where the sign-up nudge stands). Where the risen tray would stand over the poster just tapped, the
//   page moves up by that much, once (as a phone's keyboard keeps the field in sight).
// - The chevron folds it back to the slim bar, which then names the loved titles; that choice is kept for the session.
// - The hand-over: the tray shows exactly as long as it covers what the screen shows of the real panel. The moment
//   the panel's top edge reaches the tray's, the tray fades and the panel is what stands there. Never both.
// It overlays (position: fixed, x.css): nothing in the page moves when it changes its height. Only transform and
// opacity animate. It is a complementary region after the stage in the document; while it is away or a layer of it
// is, that part is inert.
import { ArrowDownIcon, ChevronDownIcon, ChevronUpIcon, HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { type CSSProperties, type MouseEvent, useEffect, useRef, useState } from "react"
import { type ProtoState, SparkPoster, type SparkTitle, recKey, useProtoState } from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { LOVED_ENOUGH, shortTitle } from "./loved"
import { GRID_MAX, reducedMotion } from "./model"
import { lastTap } from "./tap"
import type { Picks } from "./usePicks"

/** The fold is kept for the browser session. */
const STORE = "gw-proto-start-x:tray"
/** The small dashed places of the slim bar. */
const SLIM_PLACES = [0, 1, 2, 3, 4]
/** A pick's card in the risen tray from 768 px (x.css `--x-tray-card`), and the gap between two. */
const CARD = 122
const CARD_GAP = 10
/** ms between two picks coming up, left to right. */
const STAGGER = 60
const SIZES: SizeRule[] = [
	["(min-width: 768px)", `${CARD}px`],
	[null, "92px"],
]
/** The tray's heights before the browser has measured them (x.css). */
const HEIGHTS = { slim: 44, tall: 203 }

const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/** A layer (or the whole tray) that is not on show: out of the tab order and of a screen reader's way. */
const away = (off: boolean) => (off ? ({ inert: "", "aria-hidden": true } as object) : {})

/** How far above the screen's foot the tray stands (a phone: on the dock). */
const footOf = (tray: Element) => Number.parseFloat(getComputedStyle(tray).bottom) || 0

const panelBox = () => document.querySelector<HTMLElement>("[data-x-panel-box]")

/** To the whole panel: all of it on screen where it fits, else its head (or its foot) in sight. */
function toPanel(tray: Element | null, part: "head" | "foot") {
	const panel = panelBox()
	if (!panel) return
	const rect = panel.getBoundingClientRect()
	const room = window.innerHeight - (tray ? footOf(tray) : 0)
	// Its head under the site's header and the bar with the roll (136 px), its foot clear of the screen's own.
	const by = rect.height + 136 + 72 <= room || part === "foot" ? rect.bottom - room + 72 : rect.top - 136
	window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
	const target =
		(part === "foot" ? panel.querySelector<HTMLElement>("[data-x-foot='nudge']") : null) ??
		document.getElementById("x-picks-title")
	target?.focus({ preventScroll: true })
}

/** The switcher's readout; it starts a moment after the page has (index.tsx `Readout`). */
function Readout({ state }: { state: ProtoState }) {
	useProtoState(state)
	return null
}

function Loved({ loved, onRemove }: { loved: readonly SparkTitle[]; onRemove: (title: SparkTitle) => void }) {
	return (
		<ul className="x-tray-loved" aria-label="Titles you loved">
			{loved.map((title) => (
				<li key={recKey(title)}>
					<button
						type="button"
						className="x-loved-one x-tray-mini"
						aria-label={`${title.title}: take it back`}
						title={`Take back ${title.title}`}
						data-x-tray-loved={recKey(title)}
						onClick={() => onRemove(title)}
					>
						<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
						<span aria-hidden className="x-loved-x">
							<XMarkIcon />
						</span>
					</button>
				</li>
			))}
		</ul>
	)
}

export function Tray({
	loved,
	picks,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	picks: Picks
	onRemove: (title: SparkTitle) => void
}) {
	const box = useRef<HTMLElement>(null)
	const slimBox = useRef<HTMLDivElement>(null)
	const tallBox = useRef<HTMLDivElement>(null)
	const row = useRef<HTMLUListElement>(null)
	const openButton = useRef<HTMLButtonElement>(null)
	const foldButton = useRef<HTMLButtonElement>(null)

	// Folded by the visitor: kept for the session, whatever they love next.
	const [folded, setFolded] = useState(false)
	useEffect(() => {
		try {
			if (window.sessionStorage.getItem(STORE) === "slim") setFolded(true)
		} catch {}
	}, [])
	const focusNext = useRef<"open" | "fold" | null>(null)
	const fold = (on: boolean) => {
		focusNext.current = on ? "open" : "fold"
		setFolded(on)
		try {
			if (on) window.sessionStorage.setItem(STORE, "slim")
			else window.sessionStorage.removeItem(STORE)
		} catch {}
	}
	// The button that was pressed is in the layer that leaves: its counterpart takes the focus.
	// biome-ignore lint/correctness/useExhaustiveDependencies: after a fold or an unfold
	useEffect(() => {
		const next = focusNext.current
		focusNext.current = null
		if (next) (next === "open" ? openButton : foldButton).current?.focus({ preventScroll: true })
	}, [folded])

	const size: "slim" | "tall" = loved.length > 0 && !folded ? "tall" : "slim"

	// Both layers' heights, and how many cards the row holds (from 768 px; a phone's rail holds them all).
	const [heights, setHeights] = useState(HEIGHTS)
	const [fit, setFit] = useState(5)
	useEffect(() => {
		if (typeof ResizeObserver === "undefined") return
		const read = () => {
			const slim = slimBox.current?.offsetHeight ?? 0
			const tall = tallBox.current?.offsetHeight ?? 0
			if (slim && tall) setHeights((was) => (was.slim === slim && was.tall === tall ? was : { slim, tall }))
			const width = row.current?.clientWidth ?? 0
			if (width) setFit(Math.max(2, Math.floor((width + CARD_GAP) / (CARD + CARD_GAP))))
		}
		const watch = new ResizeObserver(read)
		for (const part of [slimBox.current, tallBox.current, row.current]) if (part) watch.observe(part)
		read()
		return () => watch.disconnect()
	}, [])
	const height = heights[size]

	// The hand-over. The tray is on show while the real panel's top edge is under the tray's own top edge: then the
	// tray covers all the screen shows of the panel. Once the panel's edge has reached it, the panel takes over (and
	// stays, when it has scrolled away upwards: the sections under it are not the picks').
	const [on, setOn] = useState(true)
	useEffect(() => {
		const tray = box.current
		const panel = panelBox()
		if (!tray || !panel) return
		let frame = 0
		const read = () => {
			frame = 0
			const edge = window.innerHeight - footOf(tray) - height
			const top = panel.getBoundingClientRect().top
			// A few pixels between away and back, so an edge that rests on the line doesn't flicker.
			setOn((was) => top > edge + (was ? 0 : 8))
		}
		const ask = () => {
			if (!frame) frame = window.requestAnimationFrame(read)
		}
		read()
		window.addEventListener("scroll", ask, { passive: true })
		window.addEventListener("resize", ask)
		// "Show all" and a roll move the panel without a scroll.
		const stage = document.querySelector(".x-stage")
		const watch = typeof ResizeObserver === "undefined" || !stage ? null : new ResizeObserver(ask)
		if (stage) watch?.observe(stage)
		return () => {
			window.cancelAnimationFrame(frame)
			window.removeEventListener("scroll", ask)
			window.removeEventListener("resize", ask)
			watch?.disconnect()
		}
	}, [height])

	// The prototype's switcher steps out of the tray's way (x.css): it needs the tray's height.
	useEffect(() => {
		const root = document.documentElement
		root.style.setProperty("--x-tray-h", `${height}px`)
		return () => {
			root.style.removeProperty("--x-tray-h")
		}
	}, [height])

	// The tray has just risen over the poster that was tapped: the page moves up by that much, so the poster and its
	// heart stay in sight above the picks it brought.
	const sizeWas = useRef(size)
	useEffect(() => {
		const rose = sizeWas.current === "slim" && size === "tall"
		sizeWas.current = size
		const tray = box.current
		const tall = tallBox.current
		const tapped = rose ? lastTap() : null
		if (!tray || !tall || !tapped) return
		const edge = window.innerHeight - footOf(tray) - tall.offsetHeight
		// The real panel is on screen and answers by itself: the tray stays away.
		const panel = panelBox()?.getBoundingClientRect()
		if (panel && panel.top <= edge + 8) return
		const poster = tapped.getBoundingClientRect()
		// Never so far that the poster goes under the site's header and the bar with the roll.
		const by = Math.min(poster.bottom + 10 - edge, poster.top - 136)
		if (by > 4) window.scrollBy({ top: by, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [size])

	// The keyboard's order. In the document the tray comes after the stage (it can't stand fixed inside it), but in
	// the order of the Tab key it comes right after the results and before the panel: a door (index.tsx, an empty
	// stop between the results and the panel) hands the focus to the tray while the tray has something to press, and
	// the tray's own ends lead on to the panel and back to the results.
	const reach = on && loved.length > 0
	useEffect(() => {
		const tray = box.current
		const door = document.querySelector<HTMLElement>("[data-x-tray-door]")
		if (!tray || !door) return
		door.tabIndex = reach ? 0 : -1
		if (!reach) return
		const tabbable = (root: Element) =>
			[...root.querySelectorAll<HTMLElement>("a[href], button, [tabindex]")].filter(
				(stop) => stop.tabIndex >= 0 && !stop.closest("[inert]") && stop.getClientRects().length > 0,
			)
		const onDoor = (event: FocusEvent) => {
			const from = event.relatedTarget instanceof Node ? event.relatedTarget : null
			// Reached backwards (from the panel): the tray's last stop.
			const back = !!from && (door.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
			const stops = tabbable(tray)
			stops[back ? stops.length - 1 : 0]?.focus({ preventScroll: true })
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return
			const stops = tabbable(tray)
			const at = stops.indexOf(document.activeElement as HTMLElement)
			const edge = event.shiftKey ? at === 0 : at === stops.length - 1
			const stage = door.closest(".x-stage")
			if (!edge || !stage) return
			const side = event.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING
			const around = tabbable(stage).filter((stop) => stop !== door && (door.compareDocumentPosition(stop) & side) !== 0)
			const next = event.shiftKey ? around[around.length - 1] : around[0]
			if (!next) return
			event.preventDefault()
			next.focus()
		}
		door.addEventListener("focus", onDoor)
		tray.addEventListener("keydown", onKey)
		return () => {
			door.removeEventListener("focus", onDoor)
			tray.removeEventListener("keydown", onKey)
			door.tabIndex = -1
		}
	}, [reach])

	const names = joinNames(loved.map((title) => shortTitle(title.title)))
	const filled = picks.slots.filter(Boolean).length
	const enough = loved.length >= LOVED_ENOUGH

	// Which picks are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	const keys = picks.slots.map((slot) => (slot ? recKey(slot.title) : ""))
	const order = keys.join(",")
	let turn = 0
	const delays = keys.map((key) => (key && !before.current.has(key) ? turn++ * STAGGER : 0))
	useEffect(() => {
		before.current = new Set(order.split(",").filter(Boolean))
	}, [order])

	const [settled, setSettled] = useState(false)
	useEffect(() => {
		const timer = window.setTimeout(() => setSettled(true), 1600)
		return () => window.clearTimeout(timer)
	}, [])

	const go = (part: "head" | "foot") => (event: MouseEvent) => {
		event.preventDefault()
		toPanel(box.current, part)
	}

	return (
		<>
			{/* Without scripts nothing can be loved and the tray could never hand over: the panel alone is the page's. */}
			<noscript>
				<style>{".x-tray{display:none}"}</style>
			</noscript>
			<aside
				ref={box}
				className="x-tray"
				aria-label="Your picks, kept in reach"
				data-x-tray={size}
				data-x-tray-loved={loved.length}
				{...(on ? { "data-x-on": "" } : away(true))}
			>
				{settled && (
					<Readout
						state={{
							tray: on
								? `${size === "tall" ? "risen" : loved.length ? "folded" : "slim"}, ${height}px`
								: "away (the panel has it)",
						}}
					/>
				)}
				<div className="x-wrap">
					<div className="x-tray-sheet">
						{/* The slim bar. */}
						<div
							ref={slimBox}
							className="x-tray-slim"
							{...(loved.length ? { "data-x-folded": "" } : {})}
							{...away(size !== "slim")}
							onClick={(event) => {
								// Anywhere on the folded bar opens it again (its button says so to the keyboard).
								if (loved.length && !(event.target as Element).closest("button")) fold(false)
							}}
						>
							<p className="x-tray-title">Your picks so far</p>
							{loved.length === 0 ? (
								<>
									<p className="x-tray-line" data-x-tray-line="empty">
										<span className="x-tray-long">
											Every title you love tells GoodWatch a little more about your taste.{" "}
										</span>
										Your first picks land here.
									</p>
									<span className="x-tray-slots" aria-hidden>
										{SLIM_PLACES.map((i) => (
											<i key={i} />
										))}
									</span>
								</>
							) : (
								<>
									<p className="x-tray-line" data-x-tray-line="loved">
										Because you loved <b>{names}</b>
									</p>
									<Loved loved={loved} onRemove={onRemove} />
									<button
										ref={openButton}
										type="button"
										className="x-tray-open"
										aria-expanded={false}
										aria-controls="x-tray-tall"
										data-x-tray-open
										onClick={() => fold(false)}
									>
										Show picks
										<ChevronUpIcon aria-hidden />
									</button>
								</>
							)}
						</div>

						{/* Risen: the first picks. */}
						<div ref={tallBox} id="x-tray-tall" className="x-tray-tall" {...away(size !== "tall")}>
							<div className="x-tray-side">
								<p className="x-tray-title">Your picks so far</p>
								<p className="x-tray-line" data-x-tray-line="loved">
									Because you loved <b>{names}</b>
								</p>
								<Loved loved={loved} onRemove={onRemove} />
								{/* The panel's own count to three (from 768 px, where the words stand beside the cards). */}
								{!enough && !picks.failed && (
									<p className="x-tray-count">
										<span className="x-hearts" aria-hidden>
											{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
												// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
												i < loved.length ? <HeartIcon key={i} data-on="" /> : <HeartOutline key={i} />,
											)}
										</span>
										{LOVED_ENOUGH - loved.length === 1 ? "One more makes a good start." : "Two more make a good start."}
									</p>
								)}
								<div className="x-tray-acts">
									{picks.failed ? (
										<button type="button" className="x-tray-retry" onClick={picks.retry}>
											Couldn’t read your picks. Try again
										</button>
									) : (
										<>
											{enough && (
												<a href="#x-picks-foot" className="x-tray-keep" data-x-tray-keep onClick={go("foot")}>
													Keep these picks
												</a>
											)}
											<a href="#x-picks" className="x-tray-all" data-x-tray-all onClick={go("head")}>
												<span className="x-tray-all-long">See all picks</span>
												<span className="x-tray-all-short">See all</span>
												<ArrowDownIcon aria-hidden />
											</a>
										</>
									)}
								</div>
							</div>
							<ul
								ref={row}
								className="x-tray-row"
								aria-label="Your first picks"
								aria-busy={picks.loading || undefined}
								data-x-tray-picks={filled}
							>
								{picks.slots.map((slot, i) => (
									<li
										// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
										key={i}
										className="x-tray-place"
										{...(slot ? { "data-on": "" } : {})}
										{...(i >= fit ? { "data-x-over": "" } : {})}
									>
										<i aria-hidden className="x-tray-ghost" />
										{/* The cards are drawn while the tray is risen only: folded, the real panel has them. */}
										{slot && size === "tall" && (
											<div
												key={recKey(slot.title)}
												className="x-tray-pick"
												style={{ "--x-wait": `${delays[i]}ms` } as CSSProperties}
											>
												<SparkPoster
													title={slot.title}
													sizes={SIZES}
													maxWidth={GRID_MAX}
													match={slot.title.match}
													matchReasons={slot.title.reasons}
												/>
											</div>
										)}
									</li>
								))}
							</ul>
							<button
								ref={foldButton}
								type="button"
								className="x-tray-fold"
								aria-label="Fold your picks away"
								title="Fold away"
								aria-expanded
								aria-controls="x-tray-tall"
								data-x-tray-fold
								onClick={() => fold(true)}
							>
								<ChevronDownIcon aria-hidden />
							</button>
						</div>
					</div>
				</div>
			</aside>
		</>
	)
}
