// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant r: the list on show, kept short.
// A spark's whole list (the kit's useSparkResults), or one of a member's own lists, as one grid:
// - two rows of posters, the first standing on the room's floor;
// - under them "Show all" and the list's own page. "Show all" opens the rest right there, under the button: the
//   list goes on from where the two rows stopped and grows as the visitor scrolls. "Show less" folds it away again.
// The server draws two rows of the widest grid, and r.css leaves out what a narrower screen's two rows can't hold;
// once scripts run, the grid counts its own columns.
//
// Round 4, for a guest (`taste`): the list is where the recommendations show.
// - While the visitor is picking (the heading's switch), every poster is the kit's LovePoster: the whole poster is
//   the toggle.
// - With something loved, every poster carries its match (the site's pill, under the score), and in the visitor's
//   order the spark's best-known titles (its first page, taste.ts RANK_POOL) stand best match first, the loved ones
//   in front. So the two rows hold the best matches of the first 36, not only a reshuffle of the 16 that stood
//   there. The re-sort glides (flip.ts).
// - A roll made with a taste arrives sorted: the ranking is read ahead (index.tsx), and should it be late, the
//   posters' places wait for it instead of landing in one order and moving to another.
import { ArrowRightIcon, ChevronDownIcon, HeartIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	EndlessSentinel,
	LovePoster,
	MatchBadge,
	type Spark,
	SparkPoster,
	type SparkTitle,
	recKey,
	titleId,
	useMatches,
	useSparkResults,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { useFlip } from "./flip"
import { AUTO_TITLES, COLUMNS, COLUMNS_MAX, COLUMNS_PHONE, GRID_MAX, GRID_SIZES, SHORT_ROWS } from "./model"
import { RANK_POOL, type Taste, rankedTitles, useRanked } from "./taste"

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
	/** The spark's titles on show, in the order shown (none for a member's list, or while their places wait). */
	titles: SparkTitle[]
	/** The titles stand in the visitor's order (best match first). */
	sorted: boolean
	/** The order as one word: a change of it within a list is a re-sort, which glides ("" while places wait). */
	order: string
	/** The posters are love toggles. */
	picking: boolean
	/** The taste's answer has arrived: the heading may say so. */
	answered: boolean
}

// ---------------------------------------------------------------------------------------------------------
// The list on show as cards

/** What a guest's taste does to a spark's poster. */
type Look = {
	/** The poster is the love toggle. */
	picking: boolean
	isLoved: (title: SparkTitle) => boolean
	toggle: (title: SparkTitle) => void
	/** The title's match for the taste (null: none known, or nothing loved). */
	matchOf: (title: SparkTitle) => number | null
}

const sparkCard = (title: SparkTitle, look: Look | null): Card => ({
	key: titleId(title),
	draw: (i) => {
		const loved = !!look?.isLoved(title)
		if (look?.picking)
			return (
				<>
					<LovePoster
						title={title}
						loved={loved}
						onToggle={() => look.toggle(title)}
						priority={i < COLUMNS_MAX}
						match={loved ? null : look.matchOf(title)}
					/>
					{!loved && (
						<span aria-hidden className="r-hint">
							<HeartOutline />
						</span>
					)}
				</>
			)
		return (
			<>
				<SparkPoster
					title={title}
					sizes={GRID_SIZES}
					maxWidth={GRID_MAX}
					priority={i < COLUMNS_MAX ? "high" : i < COLUMNS_MAX * SHORT_ROWS ? "eager" : undefined}
				/>
				{loved ? (
					<span className="r-mark" title="You loved this">
						<HeartIcon aria-hidden />
						<span className="sr-only">You loved this</span>
					</span>
				) : (
					<MatchBadge match={look?.matchOf(title)} />
				)}
			</>
		)
	},
})

const nothing = () => {}

const blankCards = (count: number): Card[] =>
	Array.from({ length: count }, (_, i) => ({
		key: `blank-${i}`,
		draw: () => <div aria-hidden className="r-blank" />,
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
								className="r-under"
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
				<Link to={door.href} discover="none" className="r-tile">
					<span className="r-tile-arrow">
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
/** ms a roll's posters wait for their ranking before they land in the spark's own order after all. */
const RANK_PATIENCE = 2200

/**
 * The list on show: the spark's full results, or the member's list that is open instead. `taste`: a guest's (null
 * for a member, whose lists and sparks stay as they are).
 */
export function useList(spark: Spark | null, door: Door | null, taste: Taste | null): List {
	const results = useSparkResults(door ? null : (spark?.id ?? null), spark?.titles, { lines: true })
	const sparkId = spark?.id ?? "none"
	const lovedKey = taste?.key ?? ""
	const ranked = useRanked(door || !spark || !taste ? null : spark.id, lovedKey)
	const wantSorted = !!taste?.sorted && !door
	const rank = ranked.rank

	// A list that stands in one order re-sorts in sight; a list that has not stood yet (a roll) waits for its
	// ranking, for a moment at most.
	const stood = useRef<string | null>(null)
	const [gaveUp, setGaveUp] = useState<string | null>(null)
	const waiting = wantSorted && !rank && ranked.loading && stood.current !== sparkId && gaveUp !== sparkId
	useEffect(() => {
		if (!waiting) {
			stood.current = sparkId
			return
		}
		const timer = window.setTimeout(() => setGaveUp(sparkId), RANK_PATIENCE)
		return () => window.clearTimeout(timer)
	}, [waiting, sparkId])

	const sorted = wantSorted && !!rank
	const titles = useMemo(() => {
		if (!sorted || !rank) return results.titles
		const head = rankedTitles(rank, ranked.forKey)
		const inHead = new Set(head.map(recKey))
		return [...head, ...results.titles.filter((title) => !inHead.has(recKey(title)))]
	}, [sorted, rank, ranked.forKey, results.titles])

	// The match of everything past the ranked titles (the list opened with "Show all").
	const tail = useMemo(
		() => (lovedKey ? results.titles.slice(RANK_POOL, RANK_POOL + 260) : NO_TITLES),
		[lovedKey, results.titles],
	)
	const tailMatch = useMatches(tail, taste?.loved ?? NO_TITLES)

	const look = useMemo<Look | null>(() => {
		if (!taste) return null
		const { picking, isLoved, toggle } = taste
		return {
			picking,
			isLoved,
			toggle,
			matchOf: (title) => (lovedKey ? (rank?.match[recKey(title)] ?? tailMatch.of(title)) : null),
		}
		// The taste's parts are stable between its changes.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [taste?.picking, taste?.isLoved, taste?.toggle, lovedKey, rank, tailMatch])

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
						sorted: false,
						order: "",
						picking: false,
						answered: false,
					}
				: {
						id: sparkId,
						// A spark made by changing a tag is shown before its titles are known: their places wait. So do
						// a roll's while its ranking is read.
						cards:
							!waiting && (titles.length || !results.loading)
								? titles.map((title) => sparkCard(title, look))
								: blankCards(COLUMNS_MAX * SHORT_ROWS),
						hasMore: results.hasMore,
						loading: results.loading || waiting,
						failed: results.failed,
						loadMore: results.loadMore,
						spark: results.spark,
						own: false,
						titles: waiting ? NO_TITLES : titles,
						sorted,
						order: waiting || !titles.length ? "" : sorted ? `you:${ranked.forKey}` : "popular",
						picking: !!look?.picking,
						answered: !!lovedKey && !!rank,
					},
		[
			door,
			sparkId,
			titles,
			look,
			waiting,
			sorted,
			lovedKey,
			rank,
			ranked.forKey,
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

/** The grid's columns at this width; null until the browser says (the server's two rows are r.css's). */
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
	under,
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
	/** What stands between the two rows and "Show all" (a guest's ways on from their taste). */
	under?: ReactNode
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

	// A re-sort of the two rows glides (a new list, and places that wait, arrive as they always did).
	const grid = useRef<HTMLUListElement>(null)
	useFlip(grid, list.id, list.order ? first.map((card) => card.key).join(",") : "")

	// The moment the posters become love toggles, a heart shows on each for a breath: this is what a tap does now.
	const picking = list.picking
	const [wave, setWave] = useState(false)
	useEffect(() => {
		if (!picking) return
		setWave(true)
		const timer = window.setTimeout(() => setWave(false), 2800)
		return () => {
			window.clearTimeout(timer)
			setWave(false)
		}
	}, [picking])

	return (
		<>
			<div className="r-bar">{bar}</div>
			{note}
			{first.length > 0 ? (
				<div className="r-grid-box">
					<ul
						key={list.id}
						ref={grid}
						className="r-grid"
						aria-label={name}
						data-r-grid={list.id}
						aria-busy={list.loading || undefined}
						{...(columns === null ? { "data-r-base": "" } : {})}
						{...(list.own ? {} : { "data-r-spark": "" })}
						{...(turn > 0 ? { "data-roll": turn } : {})}
						{...(list.sorted ? { "data-r-sorted": "" } : {})}
						{...(wave ? { "data-r-wave": "" } : {})}
					>
						{first.map((card, i) => (
							<li key={card.key} data-r-key={card.key} style={at(i)}>
								{card.draw(i)}
							</li>
						))}
					</ul>
					<div aria-hidden className="r-ghosts" data-r-ghosts="" />
				</div>
			) : (
				<div key={list.id} className="r-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}

			{under}

			<div className="r-more" {...(open ? { "data-open": "" } : {})}>
				{canOpen && (
					<PrimaryButton
						variant="outline"
						className="r-show"
						aria-expanded={open}
						aria-controls="r-rest"
						data-r-show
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
				<div id="r-rest" className="r-rest">
					{shownRest.length > 0 && (
						<ul className="r-grid" aria-label={`More of ${name}`} data-r-rest={list.id}>
							{shownRest.map((card, i) => (
								<li key={card.key} style={at(short + i)}>
									{card.draw(short + i)}
								</li>
							))}
						</ul>
					)}
					{list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
					<div className="r-foot" aria-live="polite">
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
								data-r-more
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
