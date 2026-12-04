// PROTOTYPE (start page, round 3) - throwaway, never merge. Variant l: the module on the room's floor.
// One framed card in today's spotlight-card look (the start page's own sheet: `.spotlight-card`, `.spotlight-head`,
// `.spotlight-pad`, `.spotlight-title`), holding what is on show: the rolled spark's results, or a member's list.
// - Its head says what is shown, with the way to its own page. For a guest it also carries the quiz, quietly: the
//   question, and today's three Loved slots (ui/start/spotlight/LovedSlots: the loved posters drop into them, and a
//   filled slot takes its title back). The loved titles stay through every roll.
// - The results are short: two rows. "Show all" opens the whole list in place (it then grows as the page scrolls);
//   a new roll is short again.
// - With three loved, the module turns into the picks: the kit's QuizPicks, which is today's For you card with its
//   "Change my picks" and its "Create an account" bar. Under it, the way back to rolling.
import { ArrowRightIcon, HeartIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	EndlessSentinel,
	type Quiz,
	QuizPicks,
	type Spark,
	SparkPoster,
	type SparkTitle,
	titleId,
	useSparkResults,
} from "~/prototype/start/kit"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { PrimaryButton, primaryButtonClass } from "~/ui/button/PrimaryButton"
import { type Door, type Strip, tileText } from "~/ui/start/member/doors"
import { LovedSlots } from "~/ui/start/spotlight/LovedSlots"
import { Die } from "./Dice"
import { LovePoster } from "./Love"
import { AUTO_TITLES, GRID_MAX, GRID_SIZES, SHORT_MAX, reducedMotion } from "./model"

export type List = {
	/** What the list shows: a new id is a new list. */
	id: string
	/** A spark's results so far. */
	titles: SparkTitle[]
	/** A member's own list, shown instead of a spark. */
	door: Door | null
	/** The spark as the server knows it (its tags with their descriptions); null until the first page arrives. */
	spark: Spark | null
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
	return useMemo(
		() =>
			door
				? {
						id: `door:${door.key}:${door.pending ? "wait" : "there"}`,
						titles: NO_TITLES,
						door,
						spark: null,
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
						hasMore: results.hasMore,
						loading: results.loading,
						failed: results.failed,
						loadMore: results.loadMore,
					},
		[door, sparkId, results.titles, results.spark, results.hasMore, results.loading, results.failed, results.loadMore],
	)
}

/** The grid's columns at this width (l.css `.l-grid`); the fewest until the browser says. */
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

const shortTitle = (title: string) => title.replace(/:.*$/, "")
const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/** The quiz in the module's head: the question, then what is loved so far. */
function Prompt({ quiz }: { quiz: Quiz }) {
	const names = quiz.loved.map((title) => shortTitle(title.title))
	if (!names.length)
		return (
			<p className="l-prompt" data-l-prompt="">
				<span className="l-prompt-wide">Loved one of these? </span>
				<HeartIcon aria-hidden />
				<b>Tap three you loved</b> <span className="l-prompt-wide">and get picks for you.</span>
				<span className="l-prompt-narrow">for your own picks.</span>
			</p>
		)
	return (
		<p className="l-prompt" data-l-prompt="">
			Loved <b>{joinNames(names)}</b>
			{quiz.left > 0 ? ` · ${quiz.left} more for your picks` : ". Finding your picks"}
		</p>
	)
}

/** What a member's list says when it is short or empty, and where to go. */
function Note({ strip }: { strip: Strip }) {
	return (
		<div className="l-note">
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

/** One of a member's own lists: the site's cards, the line under each, and the list's page as the last card. */
function doorCells(door: Door): Cell[] {
	if (door.pending)
		return Array.from({ length: SHORT_MAX }, (_, i) => ({
			key: `blank-${i}`,
			node: <div aria-hidden className="l-blank" />,
		}))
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
								className="l-under"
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
				<Link to={door.href} discover="none" className="l-tile">
					<span className="l-tile-arrow">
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

export function Module({
	list,
	name,
	note,
	href,
	hrefLabel,
	hue,
	quiz,
	turn,
	all,
	onAll,
	face,
	onRoll,
}: {
	list: List
	/** What the list is called. */
	name: string
	/** A member's line under the name (a guest gets the quiz there). */
	note: string | null
	/** The list's own page. */
	href: string | null
	hrefLabel: string
	/** The spark's color, for the line along the module's top. */
	hue: string | null
	/** A guest's quiz; null for a member (no hearts, no picks). */
	quiz: Quiz | null
	/** 0 for the server's list (no motion); later lists are dealt in. */
	turn: number
	/** The whole list is open. */
	all: boolean
	onAll: (all: boolean) => void
	/** The die's face, for the way back to rolling. */
	face: number
	onRoll: () => void
}) {
	const box = useRef<HTMLElement>(null)
	const columns = useColumns()
	// Shown in full, the list grows by itself for a while; then one button asks for more.
	const [more, setMore] = useState({ id: list.id, upTo: AUTO_TITLES })
	const upTo = more.id === list.id ? more.upTo : AUTO_TITLES

	const picks = !!quiz?.done
	// The picks take the results' place: they come into sight whole.
	useEffect(() => {
		const el = box.current
		if (!picks || !el) return
		const rect = el.getBoundingClientRect()
		const dock = window.matchMedia("(min-width: 1024px)").matches ? 0 : 76
		// Its top stays under the header and the bar that keeps the roll in reach; no further than that.
		const top = 140
		const over = rect.bottom - (window.innerHeight - dock - 12)
		const by = rect.top < top ? rect.top - top : Math.max(0, Math.min(rect.top - top, over))
		if (by) window.scrollTo({ top: window.scrollY + by, behavior: reducedMotion() ? "auto" : "smooth" })
	}, [picks])

	if (quiz && picks)
		return (
			<section ref={box} className="l-module" data-l-view="picks" aria-label="Picks for you">
				<div className="l-swap">
					<QuizPicks quiz={quiz} />
					<div className="l-picks-foot">
						<span>Want another go? A new roll starts a new three.</span>
						<button
							type="button"
							className={primaryButtonClass("outline", "l-picks-roll")}
							data-l-picks-roll=""
							onClick={onRoll}
						>
							<Die face={face} />
							Roll again
						</button>
					</div>
				</div>
			</section>
		)

	const door = list.door
	const cells: Cell[] = door
		? doorCells(door)
		: list.titles.map((title, i) => ({
				key: titleId(title),
				node: quiz ? (
					<LovePoster
						title={title}
						quiz={quiz}
						sizes={GRID_SIZES}
						maxWidth={GRID_MAX}
						priority={i < 7 ? "high" : i < SHORT_MAX ? "eager" : undefined}
					/>
				) : (
					<SparkPoster
						title={title}
						sizes={GRID_SIZES}
						maxWidth={GRID_MAX}
						priority={i < 7 ? "high" : i < SHORT_MAX ? "eager" : undefined}
					/>
				),
			}))
	// A spark from a tag's choice shows before its titles arrive: the grid keeps its two rows meanwhile.
	const waiting = !door && cells.length === 0 && list.loading
	const paused = all && list.hasMore && cells.length >= upTo
	const shown = waiting
		? Array.from({ length: SHORT_MAX }, (_, i): Cell => ({ key: `blank-${i}`, node: <div aria-hidden className="l-blank" /> }))
		: !all
			? cells.slice(0, SHORT_MAX)
			: paused
				? cells.slice(0, Math.floor(cells.length / columns) * columns)
				: cells
	const canOpen = !waiting && (cells.length > columns * 2 || list.hasMore)

	const less = () => {
		onAll(false)
		const el = box.current
		if (el && el.getBoundingClientRect().top < 72)
			window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 140, behavior: "auto" })
	}

	return (
		<section
			ref={box}
			className="l-module"
			data-l-view="results"
			aria-labelledby="l-results"
			style={{ "--l-hue": hue ?? undefined } as CSSProperties}
		>
			<div className="spotlight-card l-results">
				<div className="spotlight-head spotlight-pad l-mhead">
					<div className="min-w-0 flex-1">
						<h2
							key={list.id}
							id="l-results"
							className={`spotlight-title l-mname min-w-0 font-extrabold tracking-tight text-white ${turn > 0 ? "spotlight-in" : ""}`}
						>
							{name}
						</h2>
						{quiz ? <Prompt quiz={quiz} /> : note ? <p className="l-prompt">{note}</p> : null}
					</div>
					{href && (
						<a href={href} className="l-own" data-l-page="">
							{hrefLabel}
							<ArrowRightIcon aria-hidden />
						</a>
					)}
					{quiz && <LovedSlots loved={quiz.panel.loved} onUndo={quiz.panel.toggle} />}
				</div>
				<div className="spotlight-pad">
					{door?.strip && !door.pending ? <Note strip={door.strip} /> : null}
					{shown.length > 0 && (
						<ul
							key={list.id}
							className="l-grid"
							aria-labelledby="l-results"
							data-l-grid={list.id}
							aria-busy={list.loading || undefined}
							{...(all ? {} : { "data-l-short": "" })}
							{...(turn > 0 ? { "data-roll": turn } : {})}
						>
							{shown.map((cell, i) => (
								<li key={cell.key} style={at(i)}>
									{cell.node}
								</li>
							))}
						</ul>
					)}
					{all && list.hasMore && !paused && <EndlessSentinel onReach={list.loadMore} margin="700px" />}
				</div>
				<div className="l-mfoot" aria-live="polite">
					{list.failed ? (
						<>
							<span>Couldn't load {cells.length ? "more of " : ""}these.</span>
							<PrimaryButton variant="outline" className="h-10 px-5 text-sm" onClick={list.loadMore}>
								Try again
							</PrimaryButton>
						</>
					) : !all ? (
						canOpen && (
							<PrimaryButton
								variant="outline"
								className="h-10 cursor-pointer px-6 text-sm"
								data-l-all=""
								aria-expanded={false}
								onClick={() => onAll(true)}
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
									data-l-more=""
									onClick={() => {
										setMore({ id: list.id, upTo: upTo + AUTO_TITLES })
										list.loadMore()
									}}
								>
									Show more
								</PrimaryButton>
							) : list.hasMore ? (
								<span>{list.loading ? "Loading more" : ""}</span>
							) : !door ? (
								<span>That's all of them.</span>
							) : null}
							{(paused || !list.hasMore) && (
								<button
									type="button"
									className="inline-flex h-10 cursor-pointer items-center rounded-full px-4 text-sm font-semibold text-gray-200 outline-none hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-amber-400"
									data-l-less=""
									onClick={less}
								>
									Show less
								</button>
							)}
						</>
					)}
					{href && !all && (
						<a href={href} className="l-own">
							{hrefLabel}
							<ArrowRightIcon aria-hidden />
						</a>
					)}
				</div>
			</div>
		</section>
	)
}
