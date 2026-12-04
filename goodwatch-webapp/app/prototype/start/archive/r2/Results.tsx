// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r2 (from y1): the list on show, kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists.
// Round 7, for a guest (`love`): ONE row, as a rail. Seven posters are in sight on a wide screen (three on a phone),
// the next one shows at the edge; the site's own rail arrows step a full view (ui/start/browse/Rail), a finger or a
// trackpad scrolls it, and the list loads more of itself as the rail nears its end. Every poster is the kit's
// LovePoster: a tap anywhere on it only says "I loved this" (its small "i" opens the title's page). What a tap does
// stands on the rail's top edge, and at its right the one way to the whole list: "Show all", the spark's own page.
// A member's list is as it was (two rows in a grid), without the expander: one "Show all" link to the spark's page.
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
import { Rail, useRailNav } from "~/ui/start/browse/Rail"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { noteFlight } from "./flight"
import { GRID_MAX, type Layout, SHORT_ROWS } from "./model"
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
			className="r2-love"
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
		draw: () => <div aria-hidden className="r2-blank" />,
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
								className="r2-under"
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
				<Link to={door.href} discover="none" className="r2-tile">
					<span className="r2-tile-arrow">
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

/** The grid's columns at this width; null until the browser says (the server's two rows are r2.css's). */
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

/** A guest's results: one row, a rail that loads more of the list as it nears its end. */
function LoveRail({ list, name, turn }: { list: List; name: string; turn: number }) {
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

	return (
		<div
			className="r2-rail-box"
			data-r2-grid={list.id}
			aria-busy={list.loading || undefined}
			{...(turn > 0 ? { "data-roll": turn } : {})}
		>
			<Rail nav={{ ...nav, ref }} name={name} className="r2-rail-row">
				{list.cards.map((card, i) => (
					<li key={card.key} className="r2-rail-card" style={at(i)}>
						{card.draw(i)}
					</li>
				))}
				{list.failed ? (
					<li className="r2-rail-card r2-rail-note">
						<span>Couldn't load more of these.</span>
						<button type="button" className="r2-pill" onClick={list.loadMore}>
							Try again
						</button>
					</li>
				) : null}
			</Rail>
		</div>
	)
}

export function ShortList({
	list,
	layout,
	columns,
	guest,
	turn,
	name,
	bar,
	link,
	empty,
	note,
}: {
	list: List
	layout: Layout
	/** The grid's columns (`useColumns`); null on the server. */
	columns: number | null
	/** A guest's list: a rail of love toggles. */
	guest: boolean
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** What stands on the list's top edge (a member: the rolls so far; a guest: what a tap does). */
	bar: ReactNode
	/** "Show all": the way to the list's own page. A guest's stands at the top edge's right, a member's under the grid. */
	link: ReactNode
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands between the bar and the grid (what a member's short list says). */
	note?: ReactNode
}) {
	const short = (columns ?? layout.max) * SHORT_ROWS
	const first = list.cards.slice(0, short)

	return (
		<>
			<div className="r2-bar">
				{bar}
				{guest && link ? <span className="r2-bar-link">{link}</span> : null}
			</div>
			{note}
			{guest ? (
				<LoveRail key={list.id} list={list} name={name} turn={turn} />
			) : first.length > 0 ? (
				<ul
					key={list.id}
					className="r2-grid"
					aria-label={name}
					data-r2-grid={list.id}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-r2-base": "" } : {})}
					{...(list.own ? {} : { "data-r2-spark": "" })}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<li key={card.key} style={at(i)}>
							{card.draw(i)}
						</li>
					))}
				</ul>
			) : (
				<div key={list.id} className="r2-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}
			{!guest && link ? <div className="r2-more">{link}</div> : null}
		</>
	)
}
