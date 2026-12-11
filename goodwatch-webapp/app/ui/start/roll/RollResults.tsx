// The list on show: a roll's titles, or one of a member's own lists.
// - A guest: ONE row. On a wide screen a rail of love toggles (seven in sight, the next one at the edge); on a phone
//   the same list as a grid of eight (four across, two rows) that pages sideways. Two quiet pills on the row's top
//   edge page it by a full view; the forward one is also the link to the roll's own page. The list reads more of
//   itself as the row nears its end. Every poster is a LovePoster: a tap anywhere on it only says "I loved this" (its
//   small "i" opens the title's page), and what a tap does stands on the row's top edge.
// - A member: two rows in a grid, then the way to the list's own page.
// All of it is placed by roll.css, so the server's HTML is right before scripts start.
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import {
	type CSSProperties,
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { type Roll, type RollTitle, titleRef } from "~/domain/start-roll/roll"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { useRailNav } from "../browse/Rail"
import { type MemberTab, tileText } from "../member/tabs"
import { noteFlight } from "../taste/flight"
import { warmRecommendations } from "../taste/useRecommendations"
import { PagePills } from "./PagePills"
import { LovePoster, RollPoster } from "./RollPoster"
import { POSTER_MAX, reducedMotion } from "./browser"
import {
	type Layout,
	MEMBER_ROWS,
	PHONE_ACROSS,
	PHONE_PAGE,
	gridPageTarget,
	railPageTarget,
} from "./roll-model"
import { useRollTitles } from "./useRollTitles"

/** One card of the list on show. */
type Card = { key: string; draw: (i: number) => ReactNode }

export type ResultsList = {
	/** What the list shows: a new id is a new list. */
	id: string
	cards: Card[]
	hasMore: boolean
	loading: boolean
	failed: boolean
	loadMore: () => void
	/** The roll as the server knows it, once a page of it has arrived (null for a member's list). */
	roll: Roll | null
	/** One of a member's own lists. */
	own: boolean
	/** The roll's titles on show, in the cards' order (none for a member's list, or while their places wait). */
	titles: RollTitle[]
}

/** A guest's posters: the love toggles. */
export type Love = {
	isLoved: (title: RollTitle) => boolean
	toggle: (title: RollTitle) => void
}

/** ms a pointer rests on a poster before its recommendations are read ahead. */
const DWELL = 140

/**
 * A guest's poster: the whole of it is the love toggle. Its recommendations are read ahead when a pointer rests on
 * it, or a finger lands, so the tap is answered at once.
 */
function Lovable({
	title,
	love,
	layout,
	priority,
}: {
	title: RollTitle
	love: Love
	layout: Layout
	priority: boolean
}) {
	const timer = useRef(0)
	const box = useRef<HTMLDivElement>(null)
	useEffect(() => () => window.clearTimeout(timer.current), [])
	const loved = love.isLoved(title)
	return (
		<div
			ref={box}
			className="roll-love roll-love-toggle"
			{...(loved ? { "data-loved": "", "data-on": "" } : {})}
			onPointerEnter={(event) => {
				if (event.pointerType !== "mouse") return
				window.clearTimeout(timer.current)
				timer.current = window.setTimeout(() => warmRecommendations(title), DWELL)
			}}
			onPointerLeave={() => window.clearTimeout(timer.current)}
			onPointerDown={() => warmRecommendations(title)}
		>
			<LovePoster
				title={title}
				sizes={layout.sizes}
				loved={loved}
				onToggle={() => {
					// Where the poster stands now: its small copy flies from here to where the loved ones are kept.
					if (!loved && box.current)
						noteFlight(titleRef(title), box.current.getBoundingClientRect())
					love.toggle(title)
				}}
				priority={priority}
			/>
		</div>
	)
}

const rollCard = (title: RollTitle, layout: Layout, love: Love | null): Card => ({
	key: titleRef(title),
	draw: (i) =>
		love ? (
			<Lovable title={title} love={love} layout={layout} priority={i < layout.max} />
		) : (
			<RollPoster
				title={title}
				sizes={layout.sizes}
				priority={i < layout.max ? "high" : i < layout.max * MEMBER_ROWS ? "eager" : undefined}
			/>
		),
})

const nothing = () => {}

const blankCards = (count: number): Card[] =>
	Array.from({ length: count }, (_, i) => ({
		key: `blank-${i}`,
		draw: () => <div aria-hidden className="roll-blank" />,
	}))

/** One of a member's own lists: the site's cards, the line under each, and the list's page as the last card. */
function listCards(list: MemberTab, layout: Layout): Card[] {
	// Two rows of empty places while the list is on its way, so nothing moves when it arrives.
	if (list.pending) return blankCards(layout.max * MEMBER_ROWS)
	if (!list.titles.length) return []
	const tile = tileText(list, list.titles.length)
	return [
		...list.titles.map((title): Card => ({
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
						posterMaxWidth={POSTER_MAX}
						posterPriority={i < layout.max ? "eager" : undefined}
						rating={title.card.rating}
					/>
					{title.line ? (
						<p
							className="roll-under"
							title={title.line.text}
							{...(title.line.rank !== undefined || title.line.why ? { "data-why": "" } : {})}
						>
							{title.line.rank !== undefined ? <b>{title.line.rank}</b> : null}
							{title.line.text}
						</p>
					) : null}
				</>
			),
		})),
		{
			key: "page",
			draw: () => (
				<Link to={list.href} discover="none" className="roll-tile">
					<span className="roll-tile-arrow">
						<ArrowRightIcon aria-hidden />
					</span>
					<span className="text-sm font-bold leading-tight text-white">{tile.top}</span>
					<span className="text-xs leading-tight text-gray-400">{tile.sub}</span>
				</Link>
			),
		},
	]
}

const NO_TITLES: RollTitle[] = []

/** The list on show: the roll's titles, or the member's list that is open instead (`order`: its shuffle's turn). */
export function useResultsList(
	roll: Roll | null,
	list: MemberTab | null,
	order: number,
	layout: Layout,
	love: Love | null,
): ResultsList {
	const results = useRollTitles(list ? null : roll)
	const rollId = roll?.id ?? "none"
	return useMemo(
		() =>
			list
				? {
						id: `list:${list.key}:${list.pending ? "wait" : order}`,
						cards: listCards(list, layout),
						hasMore: false,
						loading: list.pending,
						failed: false,
						loadMore: nothing,
						roll: null,
						own: true,
						titles: NO_TITLES,
					}
				: {
						id: rollId,
						// A roll made by changing a tag is shown before its titles are known: their places wait.
						cards:
							results.titles.length || !results.loading
								? results.titles.map((title) => rollCard(title, layout, love))
								: blankCards(layout.max * MEMBER_ROWS),
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
						roll: results.roll,
						own: false,
						titles: results.titles,
					},
		[
			list,
			order,
			rollId,
			layout,
			love,
			results.titles,
			results.hasMore,
			results.loading,
			results.failed,
			results.loadMore,
			results.roll,
		],
	)
}

/** The grid's columns at this width; null until the browser says (the server's two rows are roll.css's). */
export function useColumns(layout: Layout): number | null {
	const [columns, setColumns] = useState<number | null>(null)
	useEffect(() => {
		const read = () =>
			setColumns(
				layout.columns.find(([query]) => window.matchMedia(query).matches)?.[1] ?? layout.phone,
			)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [layout])
	return columns
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

/**
 * A card's place in a phone's grid of results (roll.css reads it only there): pages of eight, each four columns and a
 * spacer, so a page is exactly one view wide.
 */
const cell = (i: number) =>
	({
		"--i": i,
		"--roll-gr": Math.floor((i % PHONE_PAGE) / PHONE_ACROSS) + 1,
		"--roll-gc": Math.floor(i / PHONE_PAGE) * (PHONE_ACROSS + 1) + (i % PHONE_ACROSS) + 1,
	}) as CSSProperties

/** A guest's results: the top edge (what a tap does, the two paging pills) and the row. */
function LoveRow({
	list,
	name,
	turn,
	head,
	href,
}: {
	list: ResultsList
	name: string
	turn: number
	head: ReactNode
	/** The roll's own page: where the forward pill leads without scripts. */
	href: string | null
}) {
	const nav = useRailNav()
	const row = useRef<HTMLUListElement | null>(null)
	const scrolled = useRef<HTMLUListElement | null>(null)
	const setRow = nav.ref
	const ref = useCallback(
		(el: HTMLUListElement | null) => {
			row.current = el
			setRow(el)
		},
		[setRow],
	)
	const { hasMore, loading, failed, loadMore } = list
	// Preparing the next rolls and observing the rail ends leave the displayed cards unchanged.
	const cards = useMemo(
		() =>
			list.cards.map((card, i) => (
				<li key={card.key} className="roll-rail-card" style={cell(i)}>
					{card.draw(i)}
				</li>
			)),
		[list.cards],
	)
	const count = list.cards.length
	// Two views before the end, the next page is asked for: the row never ends under a finger. `count` grows when a
	// page arrives, and the row is read again.
	useEffect(() => {
		const el = row.current
		if (!el || !hasMore || loading || failed || !count) return
		let frame = 0
		const near = () => {
			frame = 0
			if (el.scrollLeft > 0 && el.scrollWidth - el.scrollLeft - el.clientWidth < el.clientWidth * 2)
				loadMore()
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(near)
		}
		const onScroll = () => {
			scrolled.current = el
			later()
		}
		// A new row starts at its first poster. Measure again when more cards arrive only if the visitor moved it.
		if (scrolled.current === el) later()
		el.addEventListener("scroll", onScroll, { passive: true })
		return () => {
			el.removeEventListener("scroll", onScroll)
			cancelAnimationFrame(frame)
		}
	}, [hasMore, loading, failed, loadMore, count, list.id])

	const step = useCallback((dir: 1 | -1) => {
		const el = row.current
		if (!el) return
		const behavior = reducedMotion() ? "auto" : "smooth"
		// A phone's grid (roll.css says so on the row): one page is one view.
		if (getComputedStyle(el).getPropertyValue("--roll-paged").trim() === "1")
			return el.scrollTo({ left: gridPageTarget(el.scrollLeft, el.clientWidth, dir), behavior })
		// A rail. Measured by the cards' boxes: their offsets are whole px, and a card's width isn't.
		const cards = [...el.children].map((card) => card.getBoundingClientRect())
		const next = cards.find((card) => card.left > cards[0].left + 1)
		if (!next) return
		const style = getComputedStyle(el)
		const view =
			el.clientWidth -
			(Number.parseFloat(style.paddingLeft) || 0) -
			(Number.parseFloat(style.paddingRight) || 0)
		el.scrollTo({
			left: railPageTarget(el.scrollLeft, view, next.left - cards[0].left, cards[0].width, dir),
			behavior,
		})
	}, [])

	return (
		<>
			<div className="roll-head">
				{head}
				<span className="roll-head-link">
					<PagePills
						name={name}
						atStart={nav.atStart}
						// More of the list is on its way: the pill stays on.
						atEnd={nav.atEnd && !hasMore}
						onStep={step}
						moreHref={href ?? undefined}
					/>
				</span>
			</div>
			{/* A new list is a new row: it starts at its first poster. */}
			<div
				key={list.id}
				className="roll-rail-box"
				aria-busy={list.loading || undefined}
				{...(turn > 0 ? { "data-roll": turn } : {})}
			>
				<div className="sb-rail">
					<ul ref={ref} aria-label={name} className="sb-row roll-rail-row">
						{cards}
						{list.failed ? (
							<li className="roll-rail-card roll-rail-note" style={cell(count)}>
								<span>Couldn't load more of these.</span>
								<button type="button" className="roll-pill" onClick={list.loadMore}>
									Try again
								</button>
							</li>
						) : null}
					</ul>
				</div>
			</div>
		</>
	)
}

export function RollResults({
	list,
	layout,
	columns,
	guest,
	turn,
	name,
	head,
	link,
	href,
	empty,
	note,
}: {
	list: ResultsList
	layout: Layout
	/** A member's grid's columns (`useColumns`); null on the server. */
	columns: number | null
	/** A guest's list: one row of love toggles. */
	guest: boolean
	/** 0 for the server's list (no motion); later lists come up from the floor. */
	turn: number
	/** What the list is called, for screen readers. */
	name: string
	/** What stands on the list's top edge (a guest: what a tap does, and the rolls so far; a member: the rolls so far). */
	head: ReactNode
	/** A member's roll: the way to its own page, under the grid. */
	link: ReactNode
	/** A guest's list: the roll's own page (the forward pill's address without scripts). */
	href: string | null
	/** What stands on the floor when a member's list has no titles. */
	empty: ReactNode
	/** What stands between the top edge and the grid (what a member's short list says). */
	note?: ReactNode
}) {
	if (guest) return <LoveRow list={list} name={name} turn={turn} head={head} href={href} />
	const first = list.cards.slice(0, (columns ?? layout.max) * MEMBER_ROWS)
	return (
		<>
			<div className="roll-head">{head}</div>
			{note}
			{first.length > 0 ? (
				<ul
					key={list.id}
					className="roll-grid"
					aria-label={name}
					aria-busy={list.loading || undefined}
					{...(columns === null ? { "data-start-base": "" } : {})}
					{...(list.own ? {} : { "data-start-roll": "" })}
					{...(turn > 0 ? { "data-roll": turn } : {})}
				>
					{first.map((card, i) => (
						<li key={card.key} style={at(i)}>
							{card.draw(i)}
						</li>
					))}
				</ul>
			) : (
				<div key={list.id} className="roll-grid-empty" {...(turn > 0 ? { "data-roll": turn } : {})}>
					{empty}
				</div>
			)}
			{link ? <div className="roll-more">{link}</div> : null}
		</>
	)
}
