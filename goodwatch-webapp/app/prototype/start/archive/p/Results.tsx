// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant p: the list on show, kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists, as one grid:
// - two rows of posters, the first standing on the room's floor;
// - under them "Show all" and the list's own page. "Show all" opens the rest right there, under the button: the
//   list goes on from where the two rows stopped and grows as the visitor scrolls. "Show less" folds it away again.
// So the page under the list (the quiz, How GoodWatch works, Where to start) is a short scroll away until the
// visitor asks for everything.
// The server draws two rows of the widest grid, and p.css leaves out what a narrower screen's two rows can't hold;
// once scripts run, the grid counts its own columns.
import { ArrowRightIcon, ChevronDownIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react"
import {
	EndlessSentinel,
	MatchBadge,
	type RecKey,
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
import { AUTO_TITLES, COLUMNS, COLUMNS_MAX, COLUMNS_PHONE, GRID_MAX, GRID_SIZES, SHORT_ROWS } from "./model"

/** One card of the list on show. `rec`: a spark's title, which can carry the visitor's match (`draw`'s second). */
export type Card = { key: string; rec?: RecKey; draw: (i: number, match?: number | null) => ReactNode }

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
	/** A spark's titles as loaded so far (none for a member's list). */
	titles: readonly SparkTitle[]
}

// ---------------------------------------------------------------------------------------------------------
// The list on show as cards

// The card stays the same element with and without a match (the pill is laid over it), so a first loved title
// doesn't draw the two rows again.
const sparkCard = (title: SparkTitle): Card => ({
	key: titleId(title),
	rec: recKey(title),
	draw: (i, match) => (
		<div className="p-cardbox">
			<SparkPoster
				title={title}
				sizes={GRID_SIZES}
				maxWidth={GRID_MAX}
				priority={i < COLUMNS_MAX ? "high" : i < COLUMNS_MAX * SHORT_ROWS ? "eager" : undefined}
			/>
			<MatchBadge match={match} />
		</div>
	),
})

const nothing = () => {}
const NO_TITLES: readonly SparkTitle[] = []

const blankCards = (count: number): Card[] =>
	Array.from({ length: count }, (_, i) => ({
		key: `blank-${i}`,
		draw: () => <div aria-hidden className="p-blank" />,
	}))

/** One of a member's own lists: the site's cards, the line under each, and the list's page as the last card. */
function doorCards(door: Door): Card[] {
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
							posterSizes={GRID_SIZES}
							posterPriority={i < COLUMNS_MAX ? "eager" : undefined}
							rating={title.card.rating}
						/>
						{title.line ? (
							<p
								className="p-under"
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
				<Link to={door.href} discover="none" className="p-tile">
					<span className="p-tile-arrow">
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
						spark: null,
						own: true,
						titles: NO_TITLES,
					}
				: {
						id: sparkId,
						// A spark made by changing a tag is shown before its titles are known: their places wait.
						cards:
							results.titles.length || !results.loading
								? results.titles.map(sparkCard)
								: blankCards(COLUMNS_MAX * SHORT_ROWS),
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
						spark: results.spark,
						own: false,
						titles: results.titles,
					},
		[door, sparkId, results.titles, results.hasMore, results.loading, results.failed, results.loadMore, results.spark],
	)
}

// ---------------------------------------------------------------------------------------------------------
// The grid

/** The grid's columns at this width; null until the browser says (the server's two rows are p.css's). */
function useColumns(): number | null {
	const [columns, setColumns] = useState<number | null>(null)
	useEffect(() => {
		const read = () =>
			setColumns(COLUMNS.find(([query]) => window.matchMedia(query).matches)?.[1] ?? COLUMNS_PHONE)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	return columns
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

export function ShortList({
	list,
	turn,
	name,
	open,
	onOpen,
	bar,
	link,
	empty,
	note,
	matchOf,
}: {
	list: List
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** The rest of the list is shown under the two rows. */
	open: boolean
	onOpen: (open: boolean) => void
	/** What stands on the grid's top edge (the rolls so far). */
	bar: ReactNode
	/** The list's own page, beside "Show all". */
	link: ReactNode
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands between the bar and the grid (what a member's short list says). */
	note?: ReactNode
	/** A spark title's match for what the visitor loved, once anything is loved. */
	matchOf?: (rec: RecKey) => number | null
}) {
	const columns = useColumns()
	const short = (columns ?? COLUMNS_MAX) * SHORT_ROWS
	const first = list.cards.slice(0, short)
	const rest = list.cards.slice(short)
	const canOpen = list.hasMore || rest.length > 0

	// Opened, the list grows by itself for a while; then one button asks for more.
	const [more, setMore] = useState({ id: list.id, upTo: AUTO_TITLES })
	const upTo = more.id === list.id ? more.upTo : AUTO_TITLES
	const paused = list.hasMore && rest.length >= upTo
	// While it waits at the button, the grid ends on a whole row.
	const per = columns ?? COLUMNS_MAX
	const shownRest = paused ? rest.slice(0, Math.floor(rest.length / per) * per) : rest

	return (
		<>
			<div className="p-bar">{bar}</div>
			{note}
			{first.length > 0 ? (
				<ul
					key={list.id}
					className="p-grid"
					aria-label={name}
					data-p-grid={list.id}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-p-base": "" } : {})}
					{...(list.own ? {} : { "data-p-spark": "" })}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<li key={card.key} style={at(i)}>
							{card.draw(i, card.rec && matchOf ? matchOf(card.rec) : null)}
						</li>
					))}
				</ul>
			) : (
				<div key={list.id} className="p-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}

			<div className="p-more" {...(open ? { "data-open": "" } : {})}>
				{canOpen && (
					<PrimaryButton
						variant="outline"
						className="p-show"
						aria-expanded={open}
						aria-controls="p-rest"
						data-p-show
						onClick={() => {
							if (!open && !rest.length) list.loadMore()
							onOpen(!open)
						}}
					>
						{open ? "Show less" : "Show all"}
						<ChevronDownIcon aria-hidden />
					</PrimaryButton>
				)}
				{link}
			</div>

			{open && (
				<div id="p-rest" className="p-rest">
					{shownRest.length > 0 && (
						<ul className="p-grid" aria-label={`More of ${name}`} data-p-rest={list.id}>
							{shownRest.map((card, i) => (
								<li key={card.key}>{card.draw(short + i, card.rec && matchOf ? matchOf(card.rec) : null)}</li>
							))}
						</ul>
					)}
					{list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
					<div className="p-foot" aria-live="polite">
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
								data-p-more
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
					</div>
				</div>
			)}
		</>
	)
}
