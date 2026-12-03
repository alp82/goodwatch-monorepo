// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant m: the list on show (from h), kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists, is one list of cards:
// - the rail: one row on the room's floor, scrolling sideways (a full view a step), loading more as it goes;
// - "Show all" opens the rest of the same list in place, as a grid under the room, from where the rail has got to.
//   Nothing is on the page twice within sight: the grid starts after the last title the rail has shown, and while
//   the grid is in sight the rail stops growing. Closed, the page under the room starts right after the row.
// When what is on show changes, the row's posters hand over: a copy of the ones in sight leaves upward, one after
// another, while the new ones come up from the floor (m.css).
import { ArrowRightIcon, ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type MutableRefObject,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import {
	EndlessSentinel,
	type Spark,
	SparkPoster,
	type SparkTitle,
	titleId,
	useSparkResults,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { SectionHeading } from "~/ui/heading"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { AUTO_TITLES, GRID_BASE, GRID_MAX, GRID_SIZES, RAIL_SIZES, reducedMotion } from "./model"

/** Called right before the list on show changes: it leaves a copy of the row's posters in sight to move out. */
export type Freeze = MutableRefObject<(() => void) | null>

type Where = "rail" | "grid"

/** One card of the list on show: the rail and the grid draw the same ones. */
export type Card = { key: string; draw: (where: Where, i: number) => ReactNode }

export type List = {
	/** What the list shows: a new id is a new list. */
	id: string
	cards: Card[]
	hasMore: boolean
	loading: boolean
	failed: boolean
	loadMore: () => void
	/** A spark's list: its titles as the kit gives them (the quiz taps among them), and the spark as the server knows it. */
	titles: readonly SparkTitle[]
	spark: Spark | null
}

// ---------------------------------------------------------------------------------------------------------
// The list on show as cards

const sparkCard = (title: SparkTitle): Card => ({
	key: titleId(title),
	draw: (where, i) => (
		<SparkPoster
			title={title}
			sizes={where === "rail" ? RAIL_SIZES : GRID_SIZES}
			maxWidth={GRID_MAX}
			priority={where === "rail" ? (i < 7 ? "high" : i < 14 ? "eager" : undefined) : undefined}
		/>
	),
})

const nothing = () => {}
const NO_TITLES: readonly SparkTitle[] = []

/** A row of blanks while a list is on its way (a member's slow list, a spark made by hand). */
const blanks = (count: number): Card[] =>
	Array.from({ length: count }, (_, i) => ({
		key: `blank-${i}`,
		draw: () => <div aria-hidden className="m-blank" />,
	}))

/** One of a member's own lists: the site's cards, the line under each, and the list's page as the last card. */
function doorCards(door: Door): Card[] {
	if (door.pending) return blanks(12)
	if (!door.titles.length) return []
	const tile = tileText(door, door.titles.length)
	return [
		...door.titles.map(
			(title): Card => ({
				key: String(title.card.key),
				draw: (where, i) => (
					<>
						<MovieTvCard
							details={{
								...title.card,
								streaming_links: title.card.services?.map((service) => ({
									provider_id: service.id,
									provider_name: service.name,
									provider_logo_path: service.logo_path,
								})),
							}}
							mediaType={title.card.media_type}
							discover="none"
							phoneThumbnail
							posterSizes={where === "rail" ? RAIL_SIZES : GRID_SIZES}
							posterPriority={where === "rail" && i < 7 ? "eager" : undefined}
							rating={title.card.rating}
						/>
						{title.line ? (
							<p
								className="m-under"
								title={title.line.text}
								{...(title.line.rank !== undefined ? { "data-why": "" } : {})}
							>
								{title.line.rank !== undefined ? <b>{title.line.rank}</b> : null}
								{title.line.text}
							</p>
						) : null}
					</>
				),
			}),
		),
		{
			key: "page",
			draw: () => (
				<Link to={door.href} discover="none" className="m-tile">
					<span className="m-tile-arrow">
						<ArrowRightIcon aria-hidden />
					</span>
					<span className="text-sm font-bold leading-tight text-white">{tile.top}</span>
					<span className="text-xs leading-tight text-gray-400">{tile.sub}</span>
				</Link>
			),
		},
	]
}

/** The list on show: the spark's full results, or the member's list that is open instead. */
export function useList(spark: Spark | null, door: Door | null): List {
	const results = useSparkResults(door ? null : (spark?.id ?? null), spark?.titles, { lines: true })
	const sparkId = spark?.id ?? "none"
	return useMemo(
		() =>
			door
				? {
						id: `door:${door.key}:${door.pending ? "wait" : "there"}`,
						cards: doorCards(door),
						hasMore: false,
						loading: door.pending,
						failed: false,
						loadMore: nothing,
						titles: NO_TITLES,
						spark: null,
					}
				: {
						id: sparkId,
						// A spark made by hand has no titles yet: blanks hold the row until its first page arrives.
						cards:
							results.titles.length === 0 && results.loading ? blanks(9) : results.titles.map(sparkCard),
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
						titles: results.titles,
						spark: results.spark,
					},
		[
			door,
			sparkId,
			results.titles,
			results.spark,
			results.hasMore,
			results.loading,
			results.failed,
			results.loadMore,
		],
	)
}

// ---------------------------------------------------------------------------------------------------------
// How far the rail has got, and whether the grid is in sight

export type RailWindow = {
	/** How many posters the rail holds across, once measured. */
	per: number | null
	/** How many titles the rail has shown so far (the first view at least); null until it is measured. */
	shown: number | null
	measure: (id: string, per: number, seen: number) => void
}

export function useRailWindow(listId: string): RailWindow {
	const [state, setState] = useState<{ id: string; per: number | null; shown: number | null }>({
		id: listId,
		per: null,
		shown: null,
	})
	// A new list starts over at its first view (set while rendering, so no frame shows the old list's count).
	if (state.id !== listId) setState({ id: listId, per: state.per, shown: state.per })
	const now = state.id === listId ? state : { id: listId, per: state.per, shown: state.per }
	const measure = useCallback((id: string, per: number, seen: number) => {
		setState((s) => {
			if (s.id !== id) return s
			const shown = Math.max(s.shown ?? 0, seen)
			return s.per === per && s.shown === shown ? s : { id, per, shown }
		})
	}, [])
	return { per: now.per, shown: now.shown, measure }
}

/**
 * Whether the part of the page under the room is in sight. Until it is, the rail may go on; once it is, the rail
 * ends where the grid begins.
 */
export function useInSight(): [MutableRefObject<HTMLDivElement | null>, boolean] {
	const mark = useRef<HTMLDivElement | null>(null)
	const [inSight, setInSight] = useState(false)
	useEffect(() => {
		const element = mark.current
		if (!element || typeof IntersectionObserver === "undefined") return
		// In sight: its heading has come up from under the screen's edge (from under the dock, where there is one).
		const dock = window.matchMedia("(min-width: 1024px)").matches ? 0 : 76
		const observer = new IntersectionObserver(([entry]) => setInSight(entry.isIntersecting), {
			rootMargin: `0px 0px -${dock + 56}px 0px`,
		})
		observer.observe(element)
		return () => observer.disconnect()
	}, [])
	return [mark, inSight]
}

/** How many of the list's cards the rail holds. */
export function railCount(list: List, win: RailWindow, gridInSight: boolean): number {
	const all = list.cards.length
	// The server's row, and the first one in the browser: everything there is.
	if (win.shown === null || win.per === null) return all
	// The grid is in sight: the rail ends where the grid begins.
	if (gridInSight) return Math.min(all, win.shown)
	// It goes on in whole views while there is more to come, so every step of the arrows is a full one.
	if (!list.hasMore) return all
	return Math.min(all, Math.max(Math.floor(all / win.per) * win.per, win.shown, win.per))
}

// ---------------------------------------------------------------------------------------------------------
// The rail on the room's floor

const at = (i: number) => ({ "--i": i }) as CSSProperties

type Metrics = { pitch: number; view: number; gap: number; max: number; left: number }

function metricsOf(el: HTMLElement): Metrics | null {
	const first = el.firstElementChild as HTMLElement | null
	if (!first) return null
	const style = getComputedStyle(el)
	const gap = Number.parseFloat(style.columnGap) || 0
	const pad = Number.parseFloat(style.paddingLeft) || 0
	return {
		pitch: first.offsetWidth + gap,
		view: el.clientWidth - pad * 2,
		gap,
		max: Math.max(0, el.scrollWidth - el.clientWidth),
		left: el.scrollLeft,
	}
}

export function FloorRail({
	list,
	count,
	turn,
	name,
	grows,
	freeze,
	onMeasure,
	bar,
	empty,
	instead,
}: {
	list: List
	/** How many of the list's cards the rail holds (railCount). */
	count: number
	/** 0 for the server's list (no motion); later lists come in with the hand-over. */
	turn: number
	/** What the list is called, for the arrows. */
	name: string
	/** The rail may ask for more titles as it nears its end. */
	grows: boolean
	freeze: Freeze
	onMeasure: (id: string, per: number, seen: number) => void
	/** What stands on the rail's top edge, left of the arrows. */
	bar: ReactNode
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands on the floor instead of the row (a guest's quiz). */
	instead?: ReactNode
}) {
	const rail = useRef<HTMLUListElement>(null)
	const leaving = useRef<HTMLDivElement>(null)
	const [ends, setEnds] = useState({ id: list.id, atStart: true, atEnd: false })
	const latest = useRef({ list, grows, onMeasure })
	latest.current = { list, grows, onMeasure }

	const read = useCallback(() => {
		const el = rail.current
		const m = el && metricsOf(el)
		if (!el || !m) return
		const now = latest.current
		const atStart = m.left <= 4
		const atEnd = m.left >= m.max - 4
		setEnds((was) =>
			was.id === now.list.id && was.atStart === atStart && was.atEnd === atEnd
				? was
				: { id: now.list.id, atStart, atEnd },
		)
		const per = Math.max(1, Math.round((m.view + m.gap) / m.pitch))
		const seen = Math.min(el.children.length, Math.ceil((m.left + m.view + m.gap) / m.pitch - 0.08))
		now.onMeasure(now.list.id, per, seen)
		// More titles before the row runs out: two and a half views ahead.
		if (now.grows && now.list.hasMore && !now.list.loading && m.max - m.left < el.clientWidth * 2.5)
			now.list.loadMore()
	}, [])

	// The row is read when it scrolls (once a frame), when its size changes, and when its cards do.
	const listId = list.id
	const off = !!instead
	useEffect(() => {
		const el = rail.current
		if (!el) return
		let frame = 0
		const later = () => {
			if (!frame)
				frame = requestAnimationFrame(() => {
					frame = 0
					read()
				})
		}
		el.addEventListener("scroll", later, { passive: true })
		const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(later)
		resize?.observe(el)
		read()
		return () => {
			el.removeEventListener("scroll", later)
			resize?.disconnect()
			cancelAnimationFrame(frame)
		}
	}, [listId, read, off])
	const loading = list.loading
	useEffect(() => {
		read()
	}, [count, grows, loading, read])

	// One step of an arrow is a full view. What is left before an end is split evenly, so the last step is never
	// a tiny one and no poster is skipped.
	const step = (dir: 1 | -1) => {
		const el = rail.current
		const m = el && metricsOf(el)
		if (!el || !m) return
		const per = Math.max(1, Math.floor((m.view + m.gap) / m.pitch + 0.05))
		const left = (dir > 0 ? m.max - m.left : m.left) / m.pitch
		if (left < 0.05) return
		const steps = Math.ceil(left / per - 0.02)
		const move = Math.ceil(left / steps - 0.02)
		const from = Math.round(m.left / m.pitch)
		const to = Math.min(m.max, Math.max(0, (from + dir * move) * m.pitch))
		el.scrollTo({ left: to, behavior: reducedMotion() ? "auto" : "smooth" })
	}

	useEffect(() => {
		freeze.current = () => {
			const host = leaving.current
			const from = rail.current
			if (!from || !host || reducedMotion()) return
			host.replaceChildren()
			// The room has scrolled away: nothing in sight to hand over.
			if (from.getBoundingClientRect().bottom < 120) return
			const copy = from.cloneNode(false) as HTMLElement
			copy.removeAttribute("data-roll")
			copy.removeAttribute("data-m-rail")
			copy.setAttribute("aria-hidden", "true")
			copy.setAttribute("inert", "")
			// What is in sight: the row's box without its padding, where the posters fade out.
			const pad = Number.parseFloat(getComputedStyle(from).paddingLeft) || 0
			const wide = window.matchMedia("(min-width: 768px)").matches
			const left = from.scrollLeft + (wide ? pad : 0)
			const right = from.scrollLeft + from.clientWidth - (wide ? pad : 0)
			let i = 0
			let shift: number | null = null
			for (const item of Array.from(from.children) as HTMLElement[]) {
				if (item.offsetLeft + item.offsetWidth <= left + 1 || item.offsetLeft >= right - 1) continue
				// Where the first card in sight stands, should the row rest between two cards.
				shift ??= item.offsetLeft - from.scrollLeft - (from.firstElementChild as HTMLElement).offsetLeft
				const twin = item.cloneNode(true) as HTMLElement
				twin.style.setProperty("--i", String(i++))
				copy.appendChild(twin)
			}
			if (shift) copy.style.transform = `translateX(${shift}px)`
			host.appendChild(copy)
			window.setTimeout(() => {
				if (copy.parentNode === host) host.removeChild(copy)
			}, 720)
		}
		return () => {
			freeze.current = null
		}
	}, [freeze])

	const cards = list.cards.slice(0, count)
	const atStart = ends.id === list.id ? ends.atStart : true
	const atEnd = ends.id === list.id ? ends.atEnd : false
	return (
		<>
			<div className="m-bar">
				{bar}
				{cards.length > 0 && !instead && (
					<span className="m-arrows" {...(atStart && atEnd ? { "data-off": "" } : {})}>
						<button
							type="button"
							className="sb-arrow"
							aria-label={`Back in ${name}`}
							disabled={atStart}
							onClick={() => step(-1)}
						>
							<ChevronLeftIcon aria-hidden />
						</button>
						<button
							type="button"
							className="sb-arrow"
							aria-label={`More of ${name}`}
							disabled={atEnd}
							data-m-next
							onClick={() => step(1)}
						>
							<ChevronRightIcon aria-hidden />
						</button>
					</span>
				)}
			</div>
			{instead ? (
				<div className="m-instead">{instead}</div>
			) : (
				<div className="m-rail-box">
					<div ref={leaving} className="m-leaving" />
					{cards.length > 0 ? (
						<ul
							key={list.id}
							ref={rail}
							className="m-rail"
							aria-label={name}
							data-m-rail={list.id}
							aria-busy={list.loading || undefined}
							{...(turn > 0 ? { "data-roll": turn } : {})}
						>
							{cards.map((card, i) => (
								<li key={card.key} style={at(i)}>
									{card.draw("rail", i)}
								</li>
							))}
						</ul>
					) : (
						<div key={list.id} className="m-rail-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
							{empty}
						</div>
					)}
				</div>
			)}
		</>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The grid under the room

/** The grid's columns at this width (m.css `.m-grid`); the widest until the browser says. */
const COLUMNS: [query: string, columns: number][] = [
	["(min-width: 1280px)", 7],
	["(min-width: 1024px)", 6],
	["(min-width: 768px)", 5],
	["(min-width: 640px)", 4],
]
function useColumns(): number {
	const [columns, setColumns] = useState(7)
	useEffect(() => {
		const read = () => setColumns(COLUMNS.find(([query]) => window.matchMedia(query).matches)?.[1] ?? 3)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	return columns
}

/**
 * "Show all", open: the list from where the rail has got to, growing as the visitor scrolls. It is only on the page
 * once asked for, so the rail has been measured by then (`from` null: a phone's first view).
 */
export function GridBelow({
	list,
	from,
	name,
	side,
	above,
}: {
	list: List
	from: number | null
	/** What the list is called: the heading says the grid is the rest of it. */
	name: string
	/** What stands beside the heading: the way to close the grid again. */
	side?: ReactNode
	/** What stands between the heading and the grid. */
	above?: ReactNode
}) {
	const start = from ?? GRID_BASE
	// The list grows by itself for a while; then one button asks for more, so the page under it stays in reach.
	const [more, setMore] = useState({ id: list.id, upTo: AUTO_TITLES })
	const upTo = more.id === list.id ? more.upTo : AUTO_TITLES
	const rest = list.cards.slice(start)
	const paused = list.hasMore && rest.length >= upTo
	// While it waits at the button, the grid ends on a whole row.
	const columns = useColumns()
	const cards = paused ? rest.slice(0, Math.floor(rest.length / columns) * columns) : rest
	return (
		<>
			{cards.length > 0 || side ? (
				<div className="m-rest-head">
					{cards.length > 0 && (
						<SectionHeading id="m-rest" size="group" className="m-rest-name">
							The rest of {name}
						</SectionHeading>
					)}
					{side}
				</div>
			) : null}
			{above}
			{cards.length > 0 && (
				<ul
					key={list.id}
					className="m-grid"
					aria-labelledby="m-rest"
					data-m-grid={list.id}
					aria-busy={list.loading || undefined}
				>
					{cards.map((card, i) => (
						<li key={card.key}>{card.draw("grid", start + i)}</li>
					))}
				</ul>
			)}
			{list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
			<div className="m-foot" aria-live="polite">
				{list.failed ? (
					<>
						<span>Couldn't load more of these.</span>
						<PrimaryButton variant="outline" className="h-10 px-5 text-sm" onClick={list.loadMore}>
							Try again
						</PrimaryButton>
					</>
				) : paused ? (
					<PrimaryButton
						variant="outline"
						className="h-11 px-6 text-sm"
						data-m-more
						onClick={() => {
							setMore({ id: list.id, upTo: upTo + AUTO_TITLES })
							list.loadMore()
						}}
					>
						Show more
					</PrimaryButton>
				) : list.hasMore ? (
					<span>{list.loading ? "Loading more" : ""}</span>
				) : cards.length > 0 && !list.id.startsWith("door:") ? (
					<span>That's all of them.</span>
				) : null}
			</div>
		</>
	)
}
