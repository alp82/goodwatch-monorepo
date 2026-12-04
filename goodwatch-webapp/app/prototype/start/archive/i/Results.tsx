// PROTOTYPE (start page, round 2) - throwaway, never merge. Variant i: the page's results.
// The grid under the room is the rest of the spark: its whole list without the title on the spotlight card, growing
// as the visitor scrolls (the kit's useSparkResults), or the rest of one of a member's own lists. A title the card
// let go ("Not this one") comes back into the grid where it belongs. When what is on show changes, the posters hand
// over: a copy of the ones on screen leaves upward, column after column, while the new ones come up from below
// (i.css).
import { ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type MutableRefObject, type ReactNode, useEffect, useRef, useState } from "react"
import {
	EndlessSentinel,
	type Spark,
	SparkPoster,
	titleId,
	useProtoState,
	useSparkResults,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { type Door, tileText } from "~/ui/start/member/doors"
import { MovieTvCard } from "~/ui/MovieTvCard"
import { AUTO_TITLES, GRID_MAX, GRID_SIZES, ON_STAGE, reducedMotion } from "./model"

/** Called right before the list on show changes: it leaves a copy of the posters on screen to move out. */
export type Freeze = MutableRefObject<(() => void) | null>

/**
 * Around the list on show. `freeze` (called right before the list changes) leaves a copy of the posters on screen
 * over the list's place; i.css moves the copy out while the new list comes in.
 */
export function HandOver({ freeze, children }: { freeze: Freeze; children: ReactNode }) {
	const box = useRef<HTMLDivElement>(null)
	const leaving = useRef<HTMLDivElement>(null)
	useEffect(() => {
		freeze.current = () => {
			const host = leaving.current
			const from = box.current?.querySelector<HTMLElement>(":scope > ul.i-grid")
			if (!from || !host || reducedMotion()) return
			host.replaceChildren()
			// Scrolled deep into the list: the page goes back up, and nothing on screen is there to hand over.
			if (from.getBoundingClientRect().top < -240) return
			const copy = from.cloneNode(false) as HTMLElement
			copy.removeAttribute("data-roll")
			copy.removeAttribute("data-i-grid")
			copy.setAttribute("aria-hidden", "true")
			copy.setAttribute("inert", "")
			for (const item of Array.from(from.children).slice(0, ON_STAGE)) copy.appendChild(item.cloneNode(true))
			host.style.top = `${from.offsetTop}px`
			host.appendChild(copy)
			window.setTimeout(() => {
				if (copy.parentNode === host) host.removeChild(copy)
			}, 720)
		}
		return () => {
			freeze.current = null
		}
	}, [freeze])
	return (
		<div ref={box} className="i-results">
			<div ref={leaving} className="i-leaving" />
			{children}
		</div>
	)
}

function Grid({
	id,
	turn,
	busy,
	own,
	children,
}: {
	/** A member's own list: twelve cells in whole rows of three, four and six, as on today's page. */
	own?: boolean
	/** What the grid shows: a new id is a new list. */
	id: string
	/** 0 for the server's list (no motion); later lists come in with the hand-over. */
	turn: number
	busy?: boolean
	children: ReactNode
}) {
	return (
		<ul
			key={id}
			className={own ? "i-grid i-grid-own" : "i-grid"}
			data-i-grid={id}
			aria-busy={busy || undefined}
			{...(turn > 0 ? { "data-roll": turn } : {})}
		>
			{children}
		</ul>
	)
}

/** The grid's columns at this width (i.css `.i-grid`); the widest until the browser says. */
const COLUMNS: [query: string, columns: number][] = [
	["(min-width: 1280px)", 7],
	["(min-width: 1024px)", 6],
	["(min-width: 768px)", 5],
	["(min-width: 640px)", 4],
]
function useColumns(): number {
	const [columns, setColumns] = useState(7)
	useEffect(() => {
		const read = () => setColumns(COLUMNS.find(([query]) => window.matchMedia(query).matches)?.[1] ?? 3)
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	return columns
}

const at = (i: number) => ({ "--i": i }) as CSSProperties

/** What the spotlight card holds, and what it just let go: the first is left out of the grid, the second marked. */
type Held = {
	/** The lead's `titleId`; null when the card is empty. */
	leadId: string | null
	/** The title "Not this one" put back. */
	backId: string | null
}

/** A spark's full results: its own titles at once, the rest of its list as the visitor scrolls. */
export function SparkResults({ spark, turn, leadId, backId }: { spark: Spark; turn: number } & Held) {
	const results = useSparkResults(spark.id, spark.titles)
	const rest = leadId ? results.titles.filter((title) => titleId(title) !== leadId) : results.titles
	// The list grows by itself for a while; then one button asks for more, so the page under it stays in reach.
	const [more, setMore] = useState({ id: spark.id, upTo: AUTO_TITLES })
	const upTo = more.id === spark.id ? more.upTo : AUTO_TITLES
	const paused = results.hasMore && results.titles.length >= upTo
	// While it waits at the button, the list ends on a whole row.
	const columns = useColumns()
	const titles = paused ? rest.slice(0, Math.floor(rest.length / columns) * columns) : rest
	useProtoState({ shown: titles.length, more: results.hasMore })
	return (
		<>
			<Grid id={spark.id} turn={turn} busy={results.loading}>
				{titles.map((title, i) => (
					<li key={titleId(title)} style={at(i)} {...(titleId(title) === backId ? { "data-i-back": "" } : {})}>
						<SparkPoster
							title={title}
							sizes={GRID_SIZES}
							maxWidth={GRID_MAX}
							priority={i < 7 ? "high" : i < 14 ? "eager" : undefined}
						/>
					</li>
				))}
			</Grid>
			{results.hasMore && !paused && <EndlessSentinel onReach={results.loadMore} margin="700px" />}
			<div className="i-foot" aria-live="polite">
				{results.failed ? (
					<>
						<span>Couldn't load more of these.</span>
						<PrimaryButton variant="outline" className="h-10 px-5 text-sm" onClick={results.loadMore}>
							Try again
						</PrimaryButton>
					</>
				) : paused ? (
					<PrimaryButton
						variant="outline"
						className="h-11 px-6 text-sm"
						data-i-more
						onClick={() => {
							setMore({ id: spark.id, upTo: upTo + AUTO_TITLES })
							results.loadMore()
						}}
					>
						Show more
					</PrimaryButton>
				) : results.hasMore ? (
					<span>{results.loading ? "Loading more" : ""}</span>
				) : (
					<span>That's all of them.</span>
				)}
			</div>
		</>
	)
}

/** One of a member's own lists, as the page's results: the site's cards, the line under each, and its page. */
export function DoorResults({ door, turn, leadId, backId }: { door: Door; turn: number } & Held) {
	// Eleven posters and the list's page tile: whole rows at every width. The title on the card is not among them.
	const shown = door.titles
		.filter((title) => `${title.card.media_type}-${title.card.tmdb_id}` !== leadId)
		.slice(0, 11)
	const tile = tileText(door, shown.length)
	useProtoState({ shown: shown.length, more: false })
	return (
		<>
			{door.strip && !door.pending ? (
				<div className="mb-5 flex flex-col gap-3 rounded-xl bg-white/[0.035] px-4 py-3 ring-1 ring-white/10 sm:flex-row sm:items-center sm:gap-6 sm:px-5">
					<div className="min-w-0 flex-1">
						<p className="text-sm font-bold text-white sm:text-[15px]">{door.strip.title}</p>
						{door.strip.body ? <p className="mt-0.5 text-sm text-gray-400">{door.strip.body}</p> : null}
					</div>
					{door.strip.ctas.length ? (
						<div className="flex gap-2">
							{door.strip.ctas.map((cta) => (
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
			) : null}
			<Grid id={`door:${door.key}:${door.pending ? "wait" : "there"}`} turn={turn} busy={door.pending} own>
				{door.pending
					? Array.from({ length: 12 }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the slots are interchangeable
							<li key={i} style={at(i)} aria-hidden>
								<div className="i-blank" />
							</li>
						))
					: shown.map((title, i) => (
							<li
								key={title.card.key}
								style={at(i)}
								{...(`${title.card.media_type}-${title.card.tmdb_id}` === backId ? { "data-i-back": "" } : {})}
							>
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
										className="i-under"
										title={title.line.text}
										{...(title.line.rank !== undefined ? { "data-why": "" } : {})}
									>
										{title.line.rank !== undefined ? <b>{title.line.rank}</b> : null}
										{title.line.text}
									</p>
								) : null}
							</li>
						))}
				{!door.pending && shown.length > 0 ? (
					<li style={at(shown.length)}>
						<Link to={door.href} discover="none" className="i-tile">
							<span className="i-tile-arrow">
								<ArrowRightIcon aria-hidden />
							</span>
							<span className="text-sm font-bold leading-tight text-white">{tile.top}</span>
							<span className="text-xs leading-tight text-gray-400">{tile.sub}</span>
						</Link>
					</li>
				) : null}
			</Grid>
			<div className="i-foot" />
		</>
	)
}
