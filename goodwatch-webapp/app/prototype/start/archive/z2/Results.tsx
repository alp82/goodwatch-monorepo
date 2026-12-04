// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z2 (from y1): the list on show, kept short.
// A spark's titles (the kit's useSparkResults), or one of a member's own lists, as one short list:
// - a guest, on a wide screen: two rows of smaller posters, 4 or 5 across, in the left column of the band (the taste
//   stands beside them); below 1100 px one rail, scrolled sideways. Every poster is the kit's LovePoster: a tap
//   anywhere on it only says "I loved this" (its small "i" opens the title's page);
// - a member: two rows across the page, as in y1.
// One link, "Show all", leads to the spark's own page (round 7: no expander in place, no second link). For a guest
// it stands on the list's top edge, beside the prompt.
// The server draws what the widest layout shows, and z2.css leaves out what a narrower one can't hold; once scripts
// run, the list counts for itself.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	LovePoster,
	type Spark,
	SparkPoster,
	type SparkTitle,
	recKey,
	titleId,
	useSparkResults,
} from "~/prototype/start/kit"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { noteFlight } from "./flight"
import { GRID_MAX, type Layout, SHORT_ROWS, shortOf } from "./model"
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
			className="z2-love"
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
		draw: () => <div aria-hidden className="z2-blank" />,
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
								className="z2-under"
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
				<Link to={door.href} discover="none" className="z2-tile">
					<span className="z2-tile-arrow">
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
								: blankCards(shortOf(layout, null)),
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

/** The grid's columns at this width (0: the list is a rail); null until the browser says (the server's list is z2.css's). */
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
	bar,
	link,
	empty,
	note,
	after,
}: {
	list: List
	layout: Layout
	/** The grid's columns (`useColumns`; 0: a rail); null on the server. */
	columns: number | null
	/** A guest's list: love toggles, and "Show all" on the list's top edge. */
	guest: boolean
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** What stands on the list's top edge (a member: the rolls so far; a guest: what a tap does). */
	bar: ReactNode
	/** "Show all": the spark's own page. A guest's stands at the top edge's end, a member's under the two rows. */
	link: ReactNode
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands between the bar and the list (what a member's short list says). */
	note?: ReactNode
	/** What stands under a guest's list (the rolls so far). */
	after?: ReactNode
}) {
	const first = list.cards.slice(0, shortOf(layout, columns))
	return (
		<>
			<div className="z2-bar">
				{bar}
				{guest && link ? <span className="z2-bar-end">{link}</span> : null}
			</div>
			{note}
			{first.length > 0 ? (
				<ul
					key={list.id}
					className="z2-grid"
					aria-label={name}
					data-z2-grid={list.id}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-z2-base": "" } : {})}
					{...(list.own ? {} : { "data-z2-spark": "" })}
					{...(guest ? { "data-z2-love": "" } : {})}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<li key={card.key} style={at(i)}>
							{card.draw(i)}
						</li>
					))}
				</ul>
			) : (
				<div key={list.id} className="z2-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}
			{!guest && link ? <div className="z2-more">{link}</div> : null}
			{after}
		</>
	)
}
