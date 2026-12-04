// PROTOTYPE (start page, round 10) - throwaway, never merge. Variants t1 to t5: a phone's recommendations (ROUND10
// point 3: "something that looks better and is more compact. Seeing just 3 recs is not good. Maybe it could be a slow
// marquee. Or smaller posters. Or a grid."). One component for the dock's sheet and for the page's own section, so the
// two speak one language. Three layouts (model.ts `Options.recs`), all of small posters with the thin trait bar under
// each:
// - `grid`: four across, two rows: eight in sight, no sideways scrolling. More than eight: the place's two pills page
//   to the next eight (the page is the caller's: `usePages`), and the new cards come up in the same places.
// - `rail`: one rail, 4.5 posters in sight, with round 9's scroll cue (the cut poster, the edge fade, Cue.tsx).
// - `marquee`: one row (or two, the second half a card along and a little slower) drifting slowly to the left, without
//   end (the row stands twice in its track; the track glides by a transform). A finger or a mouse on it, or the
//   keyboard's focus in it, stops it where it is and it is a plain rail that scrolls by hand; a moment after they
//   have gone it drifts on from there. With reduced motion it never drifts: a plain rail.
// A trait that is pointed at (a tap on its word): its cards rise on a short drop from the wire's bus, as in round 9
// (useTrait.ts; nothing is dimmed). In the grid the wire runs over both rows. In the marquee the drift stops and that
// trait's cards come to the front of each row, side by side under the bus, until the trait is let go.
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { SparkPoster, recKey } from "~/prototype/start/kit"
import type { SizeRule } from "~/utils/tmdb-image"
import { ScrollCue } from "./Cue"
import { GRID_MAX, type Options, RECS_PAGE, reducedMotion, useLayout } from "./model"
import type { Rec } from "./ranked"
import { type Bus, type Wire, wireOf } from "./useTrait"

/** ms between two recommendations coming up, left to right. */
const STAGGER = 45
/** A small poster's drawn width, for the image file choice. */
const SIZES: SizeRule[] = [[null, "92px"]]
/** px from a row's top edge up to its bus (t.css `--t-sh-air` leaves the room). */
const BUS_UP = 9
/** The places a rail or a marquee shows before the recommendations are there. */
const WAITING = 6
/** The marquee: px a second (the second row a little slower), and how long it waits before it drifts on. */
const DRIFT = [16, 12]
const AFTER_TOUCH = 2600
const AFTER_MOUSE = 500

export type Trait = { key: string; ink: string }

/** A grid's pages: which one is on show, and the pills' two ends. A new ranking starts at its first page. */
export function usePages(order: string, total: number, size: number) {
	const [state, setState] = useState({ order, page: 0 })
	if (state.order !== order) setState({ order, page: 0 })
	const pages = Math.max(1, Math.ceil(total / size))
	const page = state.order === order ? Math.min(state.page, pages - 1) : 0
	return {
		page,
		pages,
		atStart: page === 0,
		atEnd: page >= pages - 1,
		step: (dir: 1 | -1) => setState({ order, page: Math.max(0, Math.min(pages - 1, page + dir)) }),
	}
}

type Draw = (pick: Rec | undefined, at: number, copy?: boolean) => ReactNode

/** One row of the marquee: a scroller whose track holds the row twice and glides (see the file's head). */
function Drift({
	row,
	picks,
	still,
	draw,
	buses,
	labelledBy,
	busy,
	fresh,
}: {
	row: number
	picks: readonly Rec[]
	/** A trait is pointed at, or the cards aren't drawn: it stands. */
	still: boolean
	draw: Draw
	buses: readonly Bus[]
	labelledBy: string
	busy: boolean
	/** Changes when the row is set anew (a trait pointed at or let go): it comes in softly. */
	fresh: string
}) {
	const scroller = useRef<HTMLDivElement>(null)
	const track = useRef<HTMLUListElement>(null)
	const keys = picks.map((pick) => recKey(pick.title)).join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: `keys` and `fresh` say the row's cards changed
	useEffect(() => {
		const sc = scroller.current
		const tr = track.current
		if (still || !sc || !tr || reducedMotion()) return
		const own = tr.querySelectorAll<HTMLElement>("[data-t-sh-item]:not([data-t-copy])")
		if (own.length < 2) return
		const stride = own[1].offsetLeft - own[0].offsetLeft
		const half = stride * own.length
		// Too few to go round without a hole: a plain rail.
		if (half < sc.clientWidth + stride) return
		const seconds = half / (DRIFT[row] ?? DRIFT[0])
		tr.style.setProperty("--t-mq-half", `${half}px`)
		tr.style.setProperty("--t-mq-dur", `${seconds}s`)
		tr.dataset.tLoop = ""
		// The copies are out of the keyboard's way (a screen reader has the row once).
		for (const link of tr.querySelectorAll<HTMLElement>("[data-t-copy] a, [data-t-copy] button")) link.tabIndex = -1

		let drifting = false
		let over = false
		let touching = false
		let timer = 0
		/** It stops where it is: the glide becomes the scroller's own position, so a hand can take it from there. */
		const hold = () => {
			window.clearTimeout(timer)
			if (!drifting) return
			const x = new DOMMatrixReadOnly(getComputedStyle(tr).transform).m41
			delete tr.dataset.tDrift
			sc.scrollLeft = -x
			drifting = false
		}
		/** It drifts on from where the scroller stands. */
		const go = () => {
			if (drifting) return
			const from = ((sc.scrollLeft % half) + half) % half
			tr.style.animationDelay = `${(-from / half) * seconds}s`
			tr.dataset.tDrift = ""
			sc.scrollLeft = 0
			drifting = true
		}
		const soon = (ms: number) => {
			window.clearTimeout(timer)
			timer = window.setTimeout(() => {
				if (over || touching || sc.querySelector(":focus-visible")) return
				go()
			}, ms)
		}
		const onEnter = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return
			over = true
			hold()
		}
		const onLeave = (event: PointerEvent) => {
			if (event.pointerType !== "mouse") return
			over = false
			soon(AFTER_MOUSE)
		}
		const onTouch = () => {
			touching = true
			hold()
		}
		const onTouchEnd = () => {
			touching = false
			soon(AFTER_TOUCH)
		}
		// A scroll by hand (and its glide after the finger has gone) puts the drift off again.
		const onScroll = () => {
			if (!drifting && !over) soon(AFTER_TOUCH)
		}
		const onFocusOut = () => soon(900)
		sc.addEventListener("pointerenter", onEnter)
		sc.addEventListener("pointerleave", onLeave)
		sc.addEventListener("touchstart", onTouch, { passive: true })
		sc.addEventListener("touchend", onTouchEnd, { passive: true })
		sc.addEventListener("touchcancel", onTouchEnd, { passive: true })
		sc.addEventListener("scroll", onScroll, { passive: true })
		sc.addEventListener("focusin", hold)
		sc.addEventListener("focusout", onFocusOut)
		// The second row starts half a card along.
		sc.scrollLeft = row % 2 ? stride / 2 : 0
		timer = window.setTimeout(go, 500)
		return () => {
			window.clearTimeout(timer)
			sc.removeEventListener("pointerenter", onEnter)
			sc.removeEventListener("pointerleave", onLeave)
			sc.removeEventListener("touchstart", onTouch)
			sc.removeEventListener("touchend", onTouchEnd)
			sc.removeEventListener("touchcancel", onTouchEnd)
			sc.removeEventListener("scroll", onScroll)
			sc.removeEventListener("focusin", hold)
			sc.removeEventListener("focusout", onFocusOut)
			delete tr.dataset.tDrift
			delete tr.dataset.tLoop
			tr.style.animationDelay = ""
			sc.scrollLeft = 0
		}
	}, [still, keys, row, fresh])

	// It stands from its first card (before the wire is measured: a child's layout effect runs first).
	// biome-ignore lint/correctness/useExhaustiveDependencies: when the row is set anew
	useLayout(() => {
		if (still && scroller.current) scroller.current.scrollLeft = 0
	}, [still, fresh])

	const places = picks.length ? picks : Array.from({ length: WAITING }, () => undefined)
	return (
		<div ref={scroller} className="t-sh-mq" data-t-sh-row={row}>
			<ul
				key={fresh}
				ref={track}
				className="t-sh-list t-sh-track"
				aria-labelledby={labelledBy}
				aria-busy={busy || undefined}
				data-t-sh-list={row}
			>
				{places.map((pick, i) => draw(pick, i))}
				{/* The row once more, so the drift has no end (shown only while it drifts: t.css). */}
				{still ? null : picks.map((pick, i) => draw(pick, i, true))}
				{buses.map((bus) => (
					<li
						key={`bus-${bus.top}`}
						aria-hidden
						role="presentation"
						className="t-sh-bus"
						style={{ left: bus.left, top: bus.top, width: bus.width }}
					/>
				))}
			</ul>
		</div>
	)
}

export function Shelf({
	where,
	options,
	picks,
	page,
	traits,
	has,
	active,
	busy,
	drawn = true,
	base,
	labelledBy,
}: {
	/** The dock's sheet, or the page's own section. */
	where: "page" | "sheet"
	options: Options
	/** Every recommendation that was read, the sharpest first. */
	picks: readonly Rec[]
	/** The grid's page on show (`usePages`). */
	page: number
	/** The taste's traits, in the sentence's order: a card's bar has a place for each. */
	traits: readonly Trait[]
	/** Which of the traits each recommendation has itself. */
	has: ReadonlyMap<string, ReadonlySet<string>>
	/** The trait that is pointed at. */
	active: string | null
	/** A loved title's recommendations are on their way. */
	busy: boolean
	/** The sheet draws its cards while it is risen only. */
	drawn?: boolean
	/** The positioned box the wire's run and riser are drawn in (it holds the traits' marks). */
	base: RefObject<HTMLElement | null>
	labelledBy: string
}) {
	const layout = options.recs
	const rows = layout === "marquee" && options.drift === "two" ? 2 : 1
	const root = useRef<HTMLDivElement>(null)
	const rail = useRef<HTMLUListElement>(null)
	const hitOf = (pick: Rec | undefined) => !!pick && !!active && !!has.get(recKey(pick.title))?.has(active)

	// What each list shows, in its order.
	const lists = useMemo<(readonly (Rec | undefined)[])[]>(() => {
		if (layout === "grid") {
			const from = page * RECS_PAGE
			return [Array.from({ length: RECS_PAGE }, (_, i) => picks[from + i])]
		}
		if (layout === "rail")
			return [picks.length ? picks : Array.from({ length: WAITING }, () => undefined)]
		return Array.from({ length: rows }, (_, row) => {
			const own = picks.filter((_, i) => i % rows === row)
			if (!active) return own
			// The marquee, a trait pointed at: that trait's cards stand first.
			const hit = (pick: Rec) => !!has.get(recKey(pick.title))?.has(active)
			return [...own.filter(hit), ...own.filter((pick) => !hit(pick))]
		})
	}, [layout, rows, picks, page, active, has])

	const shownKey = lists.map((list) => list.map((pick) => (pick ? recKey(pick.title) : "-")).join(",")).join("|")
	const hitKey = lists.map((list) => list.map((pick) => (hitOf(pick) ? "x" : ".")).join("")).join("|")

	// Which cards are new with this change: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const waits = new Map<string, number>()
	for (const list of lists)
		for (const pick of list) {
			if (!pick) continue
			const key = recKey(pick.title)
			waits.set(key, before.current.has(key) ? 0 : Math.min(turn++, 8) * STAGGER)
		}
	useEffect(() => {
		before.current = new Set(drawn ? shownKey.split(/[,|]/).filter((key) => key !== "-") : [])
	}, [shownKey, drawn])

	// The wire from the pointed trait's mark to its cards.
	const [wire, setWire] = useState<Wire | null>(null)
	// biome-ignore lint/correctness/useExhaustiveDependencies: `shownKey` and `hitKey` say what the lists show
	useLayout(() => {
		const read = () => {
			const box = root.current
			const frame = base.current
			const mark = active && drawn ? frame?.querySelector<HTMLElement>(`[data-t-mark="${active}"]`) : null
			// Not on show (a wide screen has its own row): no wire.
			if (!box || !frame || !mark || !box.offsetParent) return setWire(null)
			setWire(wireOf(frame, mark, [...box.querySelectorAll<HTMLElement>("[data-t-sh-list]")], BUS_UP))
		}
		read()
		if (!active) return
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [active, drawn, layout, shownKey, hitKey])
	// The rail: the first card that has the trait comes into sight.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per trait that is pointed at
	useEffect(() => {
		const list = rail.current
		if (!active || layout !== "rail" || !list) return
		const first = list.querySelector<HTMLElement>("[data-t-hit]")
		if (!first) return
		const pad = Number.parseFloat(getComputedStyle(list).paddingLeft) || 0
		const seen = first.offsetLeft >= list.scrollLeft && first.offsetLeft + first.offsetWidth <= list.scrollLeft + list.clientWidth
		if (!seen) list.scrollTo({ left: Math.max(0, first.offsetLeft - pad), behavior: reducedMotion() ? "auto" : "smooth" })
	}, [active, layout])
	// A new order starts at its first card.
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: when the recommendations change
	useLayout(() => {
		if (rail.current?.scrollLeft) rail.current.scrollLeft = 0
	}, [order])

	const draw: Draw = (pick, at, copy = false) => {
		const key = pick ? recKey(pick.title) : null
		const own = key ? has.get(key) : undefined
		const hit = !copy && hitOf(pick)
		return (
			// A card that stays keeps its element whatever its place, so only a new card comes up.
			<li
				key={copy ? `copy-${key}` : (key ?? `place-${at}`)}
				className="t-sh-item"
				data-t-sh-item=""
				{...(pick ? { "data-on": "" } : {})}
				{...(hit ? { "data-t-hit": "" } : {})}
				{...(copy ? { "data-t-copy": "", "aria-hidden": true } : {})}
			>
				<i aria-hidden className="t-sh-drop" />
				<div className="t-sh-card">
					<i aria-hidden className="t-sh-ghost" />
					{pick && key && drawn ? (
						<div
							key={key}
							className="t-sh-pick"
							style={{ "--t-wait": `${copy ? 0 : (waits.get(key) ?? 0)}ms` } as CSSProperties}
							{...(copy ? {} : { "data-t-sh-pick": key })}
						>
							<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
						</div>
					) : null}
				</div>
				{/* What the card has of the taste: a thin bar with one place per trait, in the trait's color where the
				    card has it. */}
				<span className="t-sh-bar" aria-hidden data-t-bar={pick ? (own?.size ?? 0) : "none"}>
					{pick
						? traits.map((trait) => (
								<i
									key={trait.key}
									style={own?.has(trait.key) ? { background: trait.ink } : undefined}
									{...(own?.has(trait.key) ? { "data-t-has": "" } : {})}
									{...(trait.key === active ? { "data-t-on": "" } : {})}
								/>
							))
						: null}
				</span>
			</li>
		)
	}
	const busesOf = (list: number) => wire?.buses.filter((bus) => bus.list === list) ?? []
	const busItems = (list: number) =>
		busesOf(list).map((bus) => (
			<li
				key={`bus-${active}-${bus.top}`}
				aria-hidden
				role="presentation"
				className="t-sh-bus"
				style={{ left: bus.left, top: bus.top, width: bus.width }}
				data-t-bus={active}
			/>
		))

	return (
		<div
			ref={root}
			className="t-sh"
			data-t-sh={layout}
			data-t-sh-where={where}
			data-t-sh-rows={rows}
			data-t-sh-recs={picks.length}
			{...(active ? { "data-t-sh-active": active } : {})}
		>
			{layout === "marquee" ? (
				lists.map((list, row) => (
					<Drift
						// biome-ignore lint/suspicious/noArrayIndexKey: the marquee's rows, in their order
						key={row}
						row={row}
						picks={list as readonly Rec[]}
						still={!!active || !drawn}
						draw={draw}
						buses={busesOf(row)}
						labelledBy={labelledBy}
						busy={busy}
						fresh={active ?? "drift"}
					/>
				))
			) : (
				<ul
					ref={rail}
					className="t-sh-list"
					aria-labelledby={labelledBy}
					aria-busy={busy || undefined}
					data-t-sh-list={0}
				>
					{lists[0].map((pick, i) => draw(pick, i))}
					{busItems(0)}
				</ul>
			)}
			{/* The rail says that it scrolls. */}
			{layout === "rail" ? (
				<ScrollCue scroller={rail} mode={options.cue} watch={`${order}:${drawn}`} className="t-sh-cue" />
			) : null}
			{/* The wire from the trait's mark, along its line and down the gutter, to the cards' rows. */}
			{wire && base.current
				? createPortal(
						<>
							<i
								key={`run-${active}`}
								aria-hidden
								className="t-wire t-wire-run"
								style={{ left: wire.run.left, top: wire.run.top, width: wire.run.width }}
								data-t-wire={active}
							/>
							<i
								key={`riser-${active}`}
								aria-hidden
								className="t-wire t-wire-riser"
								style={{ left: wire.riser.left, top: wire.riser.top, height: wire.riser.height }}
							/>
						</>,
						base.current,
					)
				: null}
		</div>
	)
}
