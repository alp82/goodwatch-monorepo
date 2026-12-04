// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r4 (from y1): the list on show, kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists.
// Round 7, for a guest (`love`): ONE row, as a rail. Seven posters are in sight on a wide screen (three on a phone),
// the next one shows at the edge; the site's own rail arrows step a full view (ui/start/browse/Rail), a finger or a
// trackpad scrolls it, and the list loads more of itself as the rail nears its end. Every poster is the kit's
// LovePoster: a tap anywhere on it only says "I loved this" (its small "i" opens the title's page). What a tap does
// stands on the rail's top edge, and at its right the one way to the whole list: "Show all", the spark's own page.
// A member's list is as it was (two rows in a grid), without the expander: one "Show all" link to the spark's page.
// Round 9 (point 4): on a phone the same list stands in one of three ways (model.ts `Options.results`; all of it is
// t.css, so the server's HTML is right before scripts start): `grid2` (the owner's choice), two rows of four without
// sideways scrolling; `peek`, one rail of smaller posters; `rail2`, two rows that scroll together.
// Round 10 (point 1): no round blue arrows over the posters, no "Show all". Where "Show all" stood, two quiet pills
// page the row by one full view (Pager.tsx); on a phone's grid they slide the next eight in.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
	LovePoster,
	type Spark,
	SparkPoster,
	type SparkTitle,
	recKey,
	titleId,
	useSparkResults,
} from "~/prototype/start/kit"
import { useRailNav } from "~/ui/start/browse/Rail"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { ScrollCue } from "./Cue"
import { noteFlight } from "./flight"
import { GRID_MAX, type Layout, type Options, SHORT_ROWS, reducedMotion } from "./model"
import { Pager } from "./Pager"
import { warmRecs } from "./useRanked"

/** One card of the list on show. */
export type Card = { key: string; draw: (i: number) => ReactNode }

export type List = {
	/** What the list shows: a new id is a new list. */
	id: string
	cards: Card[]
	hasMore: boolean
	loading: boolean
	failed: boolean
	loadMore: () => void
	/** The spark as the server knows it, once its first page has arrived (null for a member's list). */
	spark: Spark | null
	/** One of a member's own lists. */
	own: boolean
	/** The spark's titles on show, in the cards' order (none for a member's list, or while their places wait). */
	titles: SparkTitle[]
}

/** A guest's posters: the love toggles. */
export type Love = {
	isLoved: (title: SparkTitle) => boolean
	toggle: (title: SparkTitle) => void
}

// ---------------------------------------------------------------------------------------------------------
// The list on show as cards

/** ms a pointer rests on a poster before its recommendations are read ahead. */
const DWELL = 140

/**
 * A guest's poster: the whole of it is the love toggle. Its recommendations are read ahead when a pointer rests on it, or a
 * finger lands, so the tap is answered at once.
 */
function Lovable({ title, love, priority }: { title: SparkTitle; love: Love; priority: boolean }) {
	const timer = useRef(0)
	const box = useRef<HTMLDivElement>(null)
	useEffect(() => () => window.clearTimeout(timer.current), [])
	const loved = love.isLoved(title)
	return (
		<div
			ref={box}
			className="t-love"
			onPointerEnter={(event) => {
				if (event.pointerType !== "mouse") return
				window.clearTimeout(timer.current)
				timer.current = window.setTimeout(() => warmRecs(title), DWELL)
			}}
			onPointerLeave={() => window.clearTimeout(timer.current)}
			onPointerDown={() => warmRecs(title)}
		>
			<LovePoster
				title={title}
				loved={loved}
				onToggle={() => {
					// Where the poster stands now: its small copy flies from here into the fan (flight.ts).
					if (!loved && box.current) noteFlight(recKey(title), box.current.getBoundingClientRect())
					love.toggle(title)
				}}
				priority={priority}
			/>
		</div>
	)
}

const sparkCard = (title: SparkTitle, layout: Layout, love: Love | null): Card => ({
	key: titleId(title),
	draw: (i) =>
		love ? (
			<Lovable title={title} love={love} priority={i < layout.max} />
		) : (
			<SparkPoster
				title={title}
				sizes={layout.sizes}
				maxWidth={GRID_MAX}
				priority={i < layout.max ? "high" : i < layout.max * SHORT_ROWS ? "eager" : undefined}
			/>
		),
})

const nothing = () => {}

const blankCards = (count: number): Card[] =>
	Array.from({ length: count }, (_, i) => ({
		key: `blank-${i}`,
		draw: () => <div aria-hidden className="t-blank" />,
	}))

/** One of a member's own lists: the site's cards, the line under each, and the list's page as the last card. */
function doorCards(door: Door, layout: Layout): Card[] {
	if (door.pending) return blankCards(12)
	if (!door.titles.length) return []
	const tile = tileText(door, door.titles.length)
	return [
		...door.titles.map(
			(title): Card => ({
				key: String(title.card.key),
				draw: (i) => (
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
							posterSizes={layout.sizes}
							posterPriority={i < layout.max ? "eager" : undefined}
							rating={title.card.rating}
						/>
						{title.line ? (
							<p
								className="t-under"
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
				<Link to={door.href} discover="none" className="t-tile">
					<span className="t-tile-arrow">
						<ArrowRightIcon aria-hidden />
					</span>
					<span className="text-sm font-bold leading-tight text-white">{tile.top}</span>
					<span className="text-xs leading-tight text-gray-400">{tile.sub}</span>
				</Link>
			),
		},
	]
}

const NO_TITLES: SparkTitle[] = []

/** The list on show: the spark's full results, or the member's list that is open instead. */
export function useList(spark: Spark | null, door: Door | null, layout: Layout, love: Love | null): List {
	const results = useSparkResults(door ? null : (spark?.id ?? null), spark?.titles, { lines: true })
	const sparkId = spark?.id ?? "none"
	return useMemo(
		() =>
			door
				? {
						id: `door:${door.key}:${door.pending ? "wait" : "there"}`,
						cards: doorCards(door, layout),
						hasMore: false,
						loading: door.pending,
						failed: false,
						loadMore: nothing,
						spark: null,
						own: true,
						titles: NO_TITLES,
					}
				: {
						id: sparkId,
						// A spark made by changing a tag is shown before its titles are known: their places wait.
						cards:
							results.titles.length || !results.loading
								? results.titles.map((title) => sparkCard(title, layout, love))
								: blankCards(layout.max * SHORT_ROWS),
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
						spark: results.spark,
						own: false,
						titles: results.titles,
					},
		[door, sparkId, layout, love, results.titles, results.hasMore, results.loading, results.failed, results.loadMore, results.spark],
	)
}

// ---------------------------------------------------------------------------------------------------------
// The grid

/** The grid's columns at this width; null until the browser says (the server's two rows are t.css's). */
export function useColumns(layout: Layout): number | null {
	const [columns, setColumns] = useState<number | null>(null)
	useEffect(() => {
		const read = () =>
			setColumns(layout.columns.find(([query]) => window.matchMedia(query).matches)?.[1] ?? layout.phone)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [layout])
	return columns
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

/** A phone's grid of results pages by eight: a card's row and column in it (t.css reads them only there). Each page
    is four columns and a spacer, so a page is exactly one view wide. */
const PAGE = 8
const ACROSS = 4
const cell = (i: number) =>
	({
		"--i": i,
		"--t-gr": Math.floor((i % PAGE) / ACROSS) + 1,
		"--t-gc": Math.floor(i / PAGE) * (ACROSS + 1) + (i % ACROSS) + 1,
	}) as CSSProperties

/**
 * A guest's results: the top edge (what a tap does; the two paging pills where "Show all" stood) and one row, a rail
 * that loads more of the list as it nears its end. Round 10: no round arrows over the posters (the site's `Rail`
 * brings them, so the rail's two elements are written here, with its classes); the pills page it by a full view. On
 * a phone the row is the two-row grid of eight, and the pills slide the next eight in (t.css: a row of pages, each
 * one view wide; the same elements, so a loved poster stays loved and nothing changes height).
 */
function LoveRail({
	list,
	name,
	turn,
	options,
	bar,
	href,
}: {
	list: List
	name: string
	turn: number
	options: Options
	bar: ReactNode
	/** The spark's own page: where the forward pill leads without scripts. */
	href: string | null
}) {
	const nav = useRailNav()
	const row = useRef<HTMLUListElement | null>(null)
	const setRow = nav.ref
	const ref = useCallback(
		(el: HTMLUListElement | null) => {
			row.current = el
			setRow(el)
		},
		[setRow],
	)
	const { hasMore, loading, loadMore } = list
	const count = list.cards.length
	// Two views before the end, the next page is asked for: the rail never ends under a finger.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `count` grows when a page arrives; the rail is read again
	useEffect(() => {
		const el = row.current
		if (!el || !hasMore || loading) return
		let frame = 0
		const near = () => {
			frame = 0
			if (el.scrollLeft > 0 && el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth * 2) loadMore()
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(near)
		}
		later()
		el.addEventListener("scroll", later, { passive: true })
		return () => {
			el.removeEventListener("scroll", later)
			cancelAnimationFrame(frame)
		}
	}, [hasMore, loading, loadMore, count])

	const step = useCallback((dir: 1 | -1) => {
		const el = row.current
		if (!el) return
		const behavior = reducedMotion() ? "auto" : "smooth"
		// A phone's grid (t.css says so on the row): one page is one view.
		if (getComputedStyle(el).getPropertyValue("--t-paged").trim() === "1") {
			const view = el.clientWidth
			const page = Math.round(el.scrollLeft / view) + dir
			return el.scrollTo({ left: Math.max(0, page * view), behavior })
		}
		// A rail: as many columns as stand whole in sight, forward and back alike (the site's own rail step lands
		// a card off on the way back), so "Back" shows exactly what "More" left.
		// (Measured by the cards' boxes: their offsets are whole px, and a card's width isn't.)
		const cards = [...el.children].map((card) => card.getBoundingClientRect())
		const next = cards.find((card) => card.left > cards[0].left + 1)
		if (!next) return
		const stride = next.left - cards[0].left
		const style = getComputedStyle(el)
		const view = el.clientWidth - (Number.parseFloat(style.paddingLeft) || 0) - (Number.parseFloat(style.paddingRight) || 0)
		const gap = stride - cards[0].width
		const columns = Math.max(1, Math.floor((view + gap + 1) / stride))
		const at = Math.round(el.scrollLeft / stride)
		el.scrollTo({ left: Math.max(0, (at + dir * columns) * stride), behavior })
	}, [])

	return (
		<>
			<div className="t-bar">
				{bar}
				<span className="t-bar-link">
					<Pager
						labels={options.pager}
						name={name}
						atStart={nav.atStart}
						// More of the list is on its way: the pill stays on.
						atEnd={nav.atEnd && !hasMore}
						onStep={step}
						moreHref={href ?? undefined}
					/>
				</span>
			</div>
			{/* A new list is a new rail: it starts at its first poster. */}
			<div
				key={list.id}
				className="t-rail-box"
				data-t-grid={list.id}
				aria-busy={list.loading || undefined}
				{...(turn > 0 ? { "data-roll": turn } : {})}
			>
				<div className="sb-rail">
					<ul ref={ref} aria-label={name} className="sb-row t-rail-row">
						{list.cards.map((card, i) => (
							<li key={card.key} className="t-rail-card" style={cell(i)}>
								{card.draw(i)}
							</li>
						))}
						{list.failed ? (
							<li className="t-rail-card t-rail-note">
								<span>Couldn't load more of these.</span>
								<button type="button" className="t-pill" onClick={list.loadMore}>
									Try again
								</button>
							</li>
						) : null}
					</ul>
				</div>
				{/* A phone's rail says that it scrolls (the grid doesn't scroll by itself: it has the pills). */}
				{options.results !== "grid2" ? (
					<ScrollCue scroller={row} mode={options.cue} name={name} watch={count} className="t-rail-cue" />
				) : null}
			</div>
		</>
	)
}

export function ShortList({
	list,
	layout,
	columns,
	guest,
	options,
	turn,
	name,
	bar,
	link,
	href,
	empty,
	note,
}: {
	list: List
	layout: Layout
	/** The grid's columns (`useColumns`); null on the server. */
	columns: number | null
	/** A guest's list: a rail of love toggles. */
	guest: boolean
	options: Options
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** What stands on the list's top edge (a member: the rolls so far; a guest: what a tap does). */
	bar: ReactNode
	/** A member's "Show all": the way to the list's own page, under the grid. */
	link: ReactNode
	/** A guest's list: the spark's own page (the forward pill's address without scripts). */
	href: string | null
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands between the bar and the grid (what a member's short list says). */
	note?: ReactNode
}) {
	const short = (columns ?? layout.max) * SHORT_ROWS
	const first = list.cards.slice(0, short)

	return (
		<>
			{guest ? null : <div className="t-bar">{bar}</div>}
			{note}
			{guest ? (
				<LoveRail list={list} name={name} turn={turn} options={options} bar={bar} href={href} />
			) : first.length > 0 ? (
				<ul
					key={list.id}
					className="t-grid"
					aria-label={name}
					data-t-grid={list.id}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-t-base": "" } : {})}
					{...(list.own ? {} : { "data-t-spark": "" })}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<li key={card.key} style={at(i)}>
							{card.draw(i)}
						</li>
					))}
				</ul>
			) : (
				<div key={list.id} className="t-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}
			{!guest && link ? <div className="t-more">{link}</div> : null}
		</>
	)
}
