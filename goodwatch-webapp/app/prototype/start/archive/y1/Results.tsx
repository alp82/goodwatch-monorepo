// PROTOTYPE (start page, round 5) - throwaway, never merge. variant y: the list on show, kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists, as one grid:
// - two rows of posters, the first standing on the room's floor;
// - "Show all" and the list's own page. "Show all" opens the rest right there, under the two rows: the list goes on
//   from where they stopped and grows as the visitor scrolls. "Show less" folds it away again.
// The server draws two rows of the widest grid, and y1.css leaves out what a narrower screen's two rows can't hold;
// once scripts run, the grid counts its own columns.
//
// Round 5, for a guest (`love`): the posters are a bit bigger, and every one of them is the kit's LovePoster: a tap
// anywhere on it only says "I loved this" (its small "i" opens the title's page). "Show all" and the list's page
// stand as quiet pills on the grid's top edge, beside the prompt, so the panel starts right under the two rows
// (below 768 px, where the edge has no room for them, they stand in a slim row under the grid).
import { ArrowRightIcon, ChevronDownIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	EndlessSentinel,
	LovePoster,
	type Spark,
	SparkPoster,
	type SparkTitle,
	recKey,
	titleId,
	useSparkResults,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { noteFlight } from "./flight"
import { AUTO_TITLES, GRID_MAX, type Layout, SHORT_ROWS } from "./model"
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
			className="y1-love"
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
		draw: () => <div aria-hidden className="y1-blank" />,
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
								className="y1-under"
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
				<Link to={door.href} discover="none" className="y1-tile">
					<span className="y1-tile-arrow">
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

/** The grid's columns at this width; null until the browser says (the server's two rows are y1.css's). */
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

export function ShortList({
	list,
	layout,
	columns,
	guest,
	turn,
	name,
	open,
	onOpen,
	bar,
	link,
	empty,
	note,
}: {
	list: List
	layout: Layout
	/** The grid's columns (`useColumns`); null on the server. */
	columns: number | null
	/** A guest's list: love toggles, and "Show all" as a quiet pill on the grid's top edge. */
	guest: boolean
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** The rest of the list is shown under the two rows. */
	open: boolean
	onOpen: (open: boolean) => void
	/** What stands on the grid's top edge (a member: the rolls so far; a guest: what a tap does). */
	bar: ReactNode
	/** The list's own page, beside "Show all". */
	link: ReactNode
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands between the bar and the grid (what a member's short list says). */
	note?: ReactNode
}) {
	const short = (columns ?? layout.max) * SHORT_ROWS
	const first = list.cards.slice(0, short)
	const rest = list.cards.slice(short)
	const canOpen = list.hasMore || rest.length > 0

	// Opened, the list grows by itself for a while; then one button asks for more.
	const [more, setMore] = useState({ id: list.id, upTo: AUTO_TITLES })
	const upTo = more.id === list.id ? more.upTo : AUTO_TITLES
	const paused = list.hasMore && rest.length >= upTo
	// While it waits at the button, the grid ends on a whole row.
	const per = columns ?? layout.max
	const shownRest = paused ? rest.slice(0, Math.floor(rest.length / per) * per) : rest

	const toggle = () => {
		if (!open && !rest.length) list.loadMore()
		onOpen(!open)
	}
	// Folded from its end, the list would leave the visitor far down the page: they go back to its top edge.
	const fold = () => {
		onOpen(false)
		const grid = document.querySelector("[data-y1-grid]")?.getBoundingClientRect()
		if (grid && grid.top < 168) window.scrollTo({ top: Math.max(0, window.scrollY + grid.top - 168) })
	}

	return (
		<>
			<div className="y1-bar">{bar}</div>
			{note}
			{first.length > 0 ? (
				<ul
					key={list.id}
					className="y1-grid"
					aria-label={name}
					data-y1-grid={list.id}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-y1-base": "" } : {})}
					{...(list.own ? {} : { "data-y1-spark": "" })}
{...(guest ? { "data-y1-love": "" } : {})}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<li key={card.key} style={at(i)}>
							{card.draw(i)}
						</li>
					))}
				</ul>
			) : (
				<div key={list.id} className="y1-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}

			<div className="y1-more" {...(open ? { "data-open": "" } : {})} {...(guest ? { "data-y1-edge": "" } : {})}>
				{canOpen &&
					(guest ? (
						<button
							type="button"
							className="y1-pill y1-show"
							aria-expanded={open}
							aria-controls="y1-rest"
							data-y1-show
							onClick={toggle}
						>
							{open ? "Show less" : "Show all"}
							<ChevronDownIcon aria-hidden />
						</button>
					) : (
						<PrimaryButton
							variant="outline"
							className="y1-show"
							aria-expanded={open}
							aria-controls="y1-rest"
							data-y1-show
							onClick={toggle}
						>
							{open ? "Show less" : "Show all"}
							<ChevronDownIcon aria-hidden />
						</PrimaryButton>
					))}
				{link}
			</div>

			{open && (
				<div id="y1-rest" className="y1-rest">
					{shownRest.length > 0 && (
						<ul className="y1-grid" aria-label={`More of ${name}`} data-y1-rest={list.id} {...(guest ? { "data-y1-love": "" } : {})}>
							{shownRest.map((card, i) => (
								<li key={card.key}>{card.draw(short + i)}</li>
							))}
						</ul>
					)}
					{list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
					<div className="y1-foot" aria-live="polite">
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
								data-y1-more
								onClick={() => {
									setMore({ id: list.id, upTo: upTo + AUTO_TITLES })
									list.loadMore()
								}}
							>
								Show more
							</PrimaryButton>
						) : list.hasMore ? (
							<span>{list.loading ? "Loading more" : ""}</span>
						) : shownRest.length > 0 && !list.own ? (
							<span>That's all of them.</span>
						) : null}
						{guest && shownRest.length > 0 && (paused || !list.hasMore) && (
							<button type="button" className="y1-pill y1-fold" data-y1-fold onClick={fold}>
								Show less
								<ChevronDownIcon aria-hidden />
							</button>
						)}
					</div>
				</div>
			)}
		</>
	)
}
