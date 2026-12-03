// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant w: the list on show, kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists, as one grid:
// - two rows of posters, the first standing on the room's floor;
// - under them "Show all" and the list's own page. "Show all" opens the rest right there, under the button: the
//   list goes on from where the two rows stopped and grows as the visitor scrolls. "Show less" folds it away again.
// For a guest every poster of a spark is the kit's LovePoster: a tap anywhere on it says "I loved this" (the small
// "i" opens the title), and the plain prompt on the grid's top edge says so. A member's posters open their titles.
// The server draws two rows of the widest grid, and w.css leaves out what a narrower screen's two rows can't hold;
// once scripts run, the grid counts its own columns.
import { ArrowRightIcon, ChevronDownIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useState } from "react"
import {
	EndlessSentinel,
	LovePoster,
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
import { AUTO_TITLES, type Columns, GRID_MAX, GRID_SIZES, SHORT_ROWS } from "./model"

/** One card of the list on show. `title`: a spark's title, which a guest's tap can love. */
export type Card = { key: string; title?: SparkTitle; draw: (i: number, columns: number) => ReactNode }

export type List = {
	/** What the list shows: a new id is a new list. */
	id: string
	cards: Card[]
	/** A spark's titles as loaded so far (none for a member's list). */
	titles: readonly SparkTitle[]
	hasMore: boolean
	loading: boolean
	failed: boolean
	loadMore: () => void
	/** The spark as the server knows it, once its first page has arrived (null for a member's list). */
	spark: Spark | null
	/** One of a member's own lists. */
	own: boolean
}

/** What makes a guest's posters love toggles. */
export type Love = {
	has: (key: RecKey) => boolean
	toggle: (title: SparkTitle) => void
	/**
	 * The pointer rests on a poster (`now` false: read its picks ahead of the tap after a moment), presses it (`now`:
	 * at once), or has left it (null).
	 */
	warm: (title: SparkTitle | null, now?: boolean) => void
}

// ---------------------------------------------------------------------------------------------------------
// The list on show as cards

const sparkCard = (title: SparkTitle): Card => ({
	key: titleId(title),
	title,
	draw: (i, columns) => (
		<SparkPoster
			title={title}
			sizes={GRID_SIZES}
			maxWidth={GRID_MAX}
			priority={i < columns ? "high" : i < columns * SHORT_ROWS ? "eager" : undefined}
		/>
	),
})

const nothing = () => {}
const NO_TITLES: readonly SparkTitle[] = []

const blankCards = (count: number): Card[] =>
	Array.from({ length: count }, (_, i) => ({
		key: `blank-${i}`,
		draw: () => <div aria-hidden className="w-blank" />,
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
				draw: (i, columns) => (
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
							posterPriority={i < columns ? "eager" : undefined}
							rating={title.card.rating}
						/>
						{title.line ? (
							<p
								className="w-under"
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
				<Link to={door.href} discover="none" className="w-tile">
					<span className="w-tile-arrow">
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
export function useList(spark: Spark | null, door: Door | null, columns: Columns): List {
	const results = useSparkResults(door ? null : (spark?.id ?? null), spark?.titles, { lines: true })
	const sparkId = spark?.id ?? "none"
	const blanks = columns.max * SHORT_ROWS
	return useMemo(
		() =>
			door
				? {
						id: `door:${door.key}:${door.pending ? "wait" : "there"}`,
						cards: doorCards(door),
						titles: NO_TITLES,
						hasMore: false,
						loading: door.pending,
						failed: false,
						loadMore: nothing,
						spark: null,
						own: true,
					}
				: {
						id: sparkId,
						// A spark made by changing a tag is shown before its titles are known: their places wait.
						cards: results.titles.length || !results.loading ? results.titles.map(sparkCard) : blankCards(blanks),
						titles: results.titles,
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
						spark: results.spark,
						own: false,
					},
		[
			door,
			sparkId,
			blanks,
			results.titles,
			results.hasMore,
			results.loading,
			results.failed,
			results.loadMore,
			results.spark,
		],
	)
}

// ---------------------------------------------------------------------------------------------------------
// The grid

/** The grid's columns at this width; null until the browser says (the server's two rows are w.css's). */
function useColumns(columns: Columns): number | null {
	const [count, setCount] = useState<number | null>(null)
	useEffect(() => {
		const read = () => setCount(columns.at.find(([query]) => window.matchMedia(query).matches)?.[1] ?? columns.phone)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [columns])
	return count
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

/** A poster of the grid: a guest's love toggle for a spark's title, else the card as it is. */
function Cell({
	card,
	i,
	columns,
	love,
	style,
}: {
	card: Card
	i: number
	columns: number
	love?: Love
	style?: CSSProperties
}) {
	const title = card.title
	if (!title || !love) return <li style={style}>{card.draw(i, columns)}</li>
	return (
		<li
			style={style}
			onPointerEnter={(event) => event.pointerType === "mouse" && love.warm(title)}
			onPointerLeave={() => love.warm(null)}
			onPointerDown={() => love.warm(title, true)}
		>
			<LovePoster
				title={title}
				loved={love.has(recKey(title))}
				onToggle={() => love.toggle(title)}
				priority={i < columns}
			/>
		</li>
	)
}

export function ShortList({
	list,
	columns: layout,
	turn,
	name,
	open,
	onOpen,
	ask,
	bar,
	link,
	empty,
	note,
	love,
}: {
	list: List
	/** The grid's columns per width: a guest's or a member's. */
	columns: Columns
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** The rest of the list is shown under the two rows. */
	open: boolean
	onOpen: (open: boolean) => void
	/** A guest's prompt on the grid's top edge: what a tap on a poster does. */
	ask?: ReactNode
	/** What stands on the grid's top edge (the rolls so far). */
	bar: ReactNode
	/** The list's own page, beside "Show all". */
	link: ReactNode
	/** What stands on the floor when the list has no titles. */
	empty: ReactNode
	/** What stands between the bar and the grid (what a member's short list says). */
	note?: ReactNode
	/** A guest: a spark's posters are love toggles. */
	love?: Love
}) {
	const columns = useColumns(layout)
	const per = columns ?? layout.max
	const short = per * SHORT_ROWS
	const first = list.cards.slice(0, short)
	const rest = list.cards.slice(short)
	const canOpen = list.hasMore || rest.length > 0

	// Opened, the list grows by itself for a while; then one button asks for more.
	const [more, setMore] = useState({ id: list.id, upTo: AUTO_TITLES })
	const upTo = more.id === list.id ? more.upTo : AUTO_TITLES
	const paused = list.hasMore && rest.length >= upTo
	// While it waits at the button, the grid ends on a whole row.
	const shownRest = paused ? rest.slice(0, Math.floor(rest.length / per) * per) : rest

	return (
		<>
			<div className="w-bar" {...(ask ? { "data-w-ask": "" } : {})}>
				{bar}
			</div>
			{ask}
			{note}
			{first.length > 0 ? (
				<ul
					key={list.id}
					className="w-grid"
					aria-label={name}
					data-w-grid={list.id}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-w-base": "" } : {})}
					{...(list.own ? {} : { "data-w-spark": "" })}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<Cell key={card.key} card={card} i={i} columns={per} love={list.own ? undefined : love} style={at(i)} />
					))}
				</ul>
			) : (
				<div key={list.id} className="w-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}

			<div className="w-more" {...(open ? { "data-open": "" } : {})}>
				{canOpen && (
					<PrimaryButton
						variant="outline"
						className="w-show"
						aria-expanded={open}
						aria-controls="w-rest"
						data-w-show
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
				<div id="w-rest" className="w-rest">
					{shownRest.length > 0 && (
						<ul className="w-grid" aria-label={`More of ${name}`} data-w-rest={list.id}>
							{shownRest.map((card, i) => (
								<Cell key={card.key} card={card} i={short + i} columns={per} love={list.own ? undefined : love} />
							))}
						</ul>
					)}
					{list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
					<div className="w-foot" aria-live="polite">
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
								data-w-more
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
