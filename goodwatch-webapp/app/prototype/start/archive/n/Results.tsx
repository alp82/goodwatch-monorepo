// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant n: the results on the room's floor.
// What is on show: the spark's results (the kit's useSparkResults), or one of a member's own lists.
// - Short: two rows of the site's poster cards. "Show all" opens the whole list in place (it then grows as the page
//   scrolls, and pauses at a button so the page under it stays in reach); beside it, the spark's own page.
// - A spark a reel was turned to has no titles yet: the posters that were there stay until the new ones have
//   arrived, then they swap. After a roll of the dice they also wait for the reels to land (`hold`).
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	EndlessSentinel,
	type Spark,
	SparkPoster,
	type SparkTitle,
	titleId,
	useSparkResults,
} from "~/prototype/start/kit"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { type Door, type Strip, tileText } from "~/ui/start/member/doors"
import { AUTO_TITLES, GRID_MAX, GRID_SIZES, SHORT_MAX } from "./model"

export type List = {
	/** What the list shows: a new id is a new list. */
	id: string
	/** A spark's results so far. */
	titles: SparkTitle[]
	/** A member's own list, shown instead of a spark. */
	door: Door | null
	/** The spark as the server knows it (with its titles); null until the first page arrives. */
	spark: Spark | null
	/** The list's own page. */
	href: string | null
	hasMore: boolean
	loading: boolean
	failed: boolean
	loadMore: () => void
}

const nothing = () => {}
const NO_TITLES: SparkTitle[] = []

/** The list on show: the spark's full results, or the member's list that is open instead. */
export function useList(spark: Spark | null, door: Door | null): List {
	const results = useSparkResults(door ? null : (spark?.id ?? null), spark?.titles, { lines: true })
	const sparkId = spark?.id ?? "none"
	const sparkHref = spark?.href ?? null
	return useMemo(
		() =>
			door
				? {
						id: `door:${door.key}:${door.pending ? "wait" : "there"}`,
						titles: NO_TITLES,
						door,
						spark: null,
						href: door.href,
						hasMore: false,
						loading: door.pending,
						failed: false,
						loadMore: nothing,
					}
				: {
						id: sparkId,
						titles: results.titles,
						door: null,
						spark: results.spark,
						href: sparkHref,
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
					},
		[
			door,
			sparkId,
			sparkHref,
			results.titles,
			results.spark,
			results.hasMore,
			results.loading,
			results.failed,
			results.loadMore,
		],
	)
}

/** The grid's columns at this width (n.css `.n-grid`); the fewest until the browser says. */
const COLUMNS: [query: string, columns: number][] = [
	["(min-width: 1280px)", 7],
	["(min-width: 1024px)", 6],
	["(min-width: 768px)", 5],
	["(min-width: 640px)", 4],
]
function useColumns(): number {
	const [columns, setColumns] = useState(3)
	useEffect(() => {
		const read = () => setColumns(COLUMNS.find(([query]) => window.matchMedia(query).matches)?.[1] ?? 3)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	return columns
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip }: { strip: Strip }) {
	return (
		<div className="n-note">
			<div className="min-w-0 flex-1">
				<p className="text-sm font-bold text-white sm:text-[15px]">{strip.title}</p>
				{strip.body ? <p className="mt-0.5 text-sm text-gray-400">{strip.body}</p> : null}
			</div>
			{strip.ctas.length ? (
				<div className="flex flex-wrap gap-2">
					{strip.ctas.map((cta) => (
						<Link
							key={cta.href}
							to={cta.href}
							discover="none"
							className="inline-flex h-9 shrink-0 items-center justify-center rounded-full px-4 text-sm font-semibold text-gray-200 ring-1 ring-inset ring-white/15 outline-none hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
						>
							{cta.label}
						</Link>
					))}
				</div>
			) : null}
		</div>
	)
}

type Cell = { key: string; node: ReactNode }

const blanks = (): Cell[] =>
	Array.from({ length: SHORT_MAX }, (_, i) => ({
		key: `blank-${i}`,
		node: <div aria-hidden className="n-blank" />,
	}))

/** One of a member's own lists: the site's cards, the line under each, and the list's page as the last card. */
function doorCells(door: Door): Cell[] {
	if (door.pending) return blanks()
	if (!door.titles.length) return []
	const tile = tileText(door, door.titles.length)
	return [
		...door.titles.map(
			(title, i): Cell => ({
				key: String(title.card.key),
				node: (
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
							posterPriority={i < 7 ? "eager" : undefined}
							rating={title.card.rating}
						/>
						{title.line ? (
							<p
								className="n-under"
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
			node: (
				<Link to={door.href} discover="none" className="n-tile">
					<span className="n-tile-arrow">
						<ArrowRightIcon aria-hidden />
					</span>
					<span className="text-sm font-bold leading-tight text-white">{tile.top}</span>
					<span className="text-xs leading-tight text-gray-400">{tile.sub}</span>
				</Link>
			),
		},
	]
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

/** Whether a list has something to put on the floor (or will never have). */
const settled = (list: List) => !!list.door || list.titles.length > 0 || list.failed || !list.loading

export function Results({
	list,
	hold,
	name,
	hrefLabel,
	turn,
	allOf,
	onAll,
}: {
	list: List
	/** The reels of a roll are still turning: the posters on show stay until they land. */
	hold: boolean
	/** What the list is called. */
	name: string
	hrefLabel: string
	/** 0 for the server's list (no motion); later lists are dealt in. */
	turn: number
	/** The list that is open in full, by id. */
	allOf: string | null
	onAll: (id: string | null) => void
}) {
	const box = useRef<HTMLElement>(null)
	const columns = useColumns()
	// The posters on show stay until the next list has its own.
	const [shown, setShown] = useState(list)
	let view = shown
	if (shown !== list && settled(list) && !hold) {
		view = list
		setShown(list)
	}
	const waiting = view.id !== list.id
	const all = allOf === view.id && !waiting
	// Shown in full, the list grows by itself for a while; then one button asks for more.
	const [more, setMore] = useState({ id: view.id, upTo: AUTO_TITLES })
	const upTo = more.id === view.id ? more.upTo : AUTO_TITLES
	// The list whose posters have been dealt in: its motion is over (and never starts again on a resize).
	const [dealt, setDealt] = useState<string | null>(null)

	const door = view.door
	const cells: Cell[] = door
		? doorCells(door)
		: view.titles.map((title, i) => ({
				key: titleId(title),
				node: (
					<SparkPoster
						title={title}
						sizes={GRID_SIZES}
						maxWidth={GRID_MAX}
						priority={i < 7 ? "high" : i < SHORT_MAX ? "eager" : undefined}
					/>
				),
			}))
	// The very first spark can come without titles (a cold server): the grid keeps its two rows meanwhile.
	const empty = !door && cells.length === 0 && view.loading
	const paused = all && view.hasMore && cells.length >= upTo
	const drawn = empty
		? blanks()
		: !all
			? cells.slice(0, SHORT_MAX)
			: paused
				? cells.slice(0, Math.floor(cells.length / columns) * columns)
				: cells
	const canOpen = !empty && (cells.length > columns * 2 || view.hasMore)

	const less = () => {
		onAll(null)
		// Back to where the list begins, should its top have scrolled away.
		const el = box.current
		if (el && el.getBoundingClientRect().top < 72)
			window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 150, behavior: "auto" })
	}

	return (
		<section ref={box} className="n-results" aria-label={name} aria-busy={waiting || view.loading || undefined}>
			{door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
			{drawn.length > 0 && (
				<ul
					key={view.id}
					className="n-grid"
					aria-label={name}
					data-n-grid={view.id}
					{...(all ? {} : { "data-n-short": "" })}
					{...(turn > 0 && dealt !== view.id ? { "data-roll": turn } : {})}
					onAnimationEnd={(event) => {
						const item = event.target as HTMLElement
						if (item.parentElement === event.currentTarget && !item.nextElementSibling?.getAnimations?.().length)
							setDealt(view.id)
					}}
				>
					{drawn.map((cell, i) => (
						<li key={cell.key} style={at(i)}>
							{cell.node}
						</li>
					))}
				</ul>
			)}
			{all && view.hasMore && !paused && <EndlessSentinel onReach={view.loadMore} margin="700px" />}
			<div className="n-foot" aria-live="polite">
				{view.failed ? (
					<>
						<span>Couldn't load {cells.length ? "more of " : ""}these.</span>
						<PrimaryButton variant="outline" className="h-10 px-5 text-sm" onClick={view.loadMore}>
							Try again
						</PrimaryButton>
					</>
				) : !all ? (
					canOpen && (
						<PrimaryButton
							variant="outline"
							className="h-10 cursor-pointer px-6 text-sm"
							data-n-all=""
							aria-expanded={false}
							onClick={() => onAll(view.id)}
						>
							Show all
						</PrimaryButton>
					)
				) : (
					<>
						{paused ? (
							<PrimaryButton
								variant="outline"
								className="h-10 cursor-pointer px-6 text-sm"
								data-n-more=""
								onClick={() => {
									setMore({ id: view.id, upTo: upTo + AUTO_TITLES })
									view.loadMore()
								}}
							>
								Show more
							</PrimaryButton>
						) : view.hasMore ? (
							<span>{view.loading ? "Loading more" : ""}</span>
						) : !door ? (
							<span>That's all of them.</span>
						) : null}
						{(paused || !view.hasMore) && (
							<button type="button" className="n-less" data-n-less="" onClick={less}>
								Show less
							</button>
						)}
					</>
				)}
				{view.href && !empty && (
					<a href={view.href} className="n-own" data-n-page="">
						{hrefLabel}
						<ArrowRightIcon aria-hidden />
					</a>
				)}
			</div>
		</section>
	)
}
