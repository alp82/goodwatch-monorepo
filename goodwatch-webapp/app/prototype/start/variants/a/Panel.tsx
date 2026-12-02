// PROTOTYPE (start page, round 1, variant a "The wall") - throwaway, never merge.
// An open tile: the tile grown to the wall's full width, holding the spark's final results (all of them, growing as
// the visitor scrolls), its line, its ingredients and the link to its own page. A bar pins under the site header
// while the results scroll: back to the wall, and the next tile, so nobody has to go back to move on.
import { ArrowLeftIcon, ArrowRightIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react"
import {
	EndlessSentinel,
	SparkPoster,
	type UseSparkResults,
	titleId,
} from "~/prototype/start/kit"
import { PrimaryButton } from "~/ui/button/PrimaryButton"
import { Caption } from "~/ui/eyebrow"
import { FOLLOW_PHONE_BAR } from "~/ui/layers"
import type { Placed, WallItem } from "./layout"
import {
	Eyebrow,
	Name,
	POSTER_SIZES,
	PartsList,
	PosterCard,
	hrefOf,
	hueStyle,
	labelOf,
	lineOf,
	lookOf,
} from "./look"

const plainClick = (event: MouseEvent) =>
	event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey

/** The site header's height: the bar pins right under it (a.css `.a-bar`). */
const HEADER = 64

export function Panel({
	placed,
	neighbors,
	results,
	plain,
	onClose,
	onHop,
}: {
	placed: Placed
	/** Where to hop from here. */
	neighbors: readonly WallItem[]
	/** A spark's results; a member's list brings its own titles. */
	results: UseSparkResults | null
	/** No view transition is running (the browser has none, or motion is reduced): the panel fades in by itself. */
	plain: boolean
	onClose: () => void
	onHop: (id: string) => void
}) {
	const { item, slot } = placed
	const look = lookOf(item)
	const label = labelOf(item)
	const line = lineOf(item)
	const spark = item.type === "spark" ? item.spark : null
	const next = neighbors[0] ?? null
	const head = useRef<HTMLElement>(null)
	const bar = useRef<HTMLDivElement>(null)
	// The bar gets its own ground once it is pinned, and the tile's name once the header has scrolled away.
	const [pinned, setPinned] = useState(false)
	const [past, setPast] = useState(false)
	useEffect(() => {
		let frame = 0
		const read = () => {
			frame = 0
			const barBox = bar.current?.getBoundingClientRect()
			const headBox = head.current?.getBoundingClientRect()
			if (!barBox || !headBox) return
			// Pinned: the panel's top has passed the line under the site header where the bar sticks.
			const panelTop = bar.current?.parentElement?.getBoundingClientRect().top ?? barBox.top
			setPinned(panelTop < HEADER - 1)
			setPast(headBox.bottom < barBox.bottom + 8)
		}
		const later = () => {
			if (!frame) frame = requestAnimationFrame(read)
		}
		read()
		window.addEventListener("scroll", later, { passive: true })
		window.addEventListener("resize", later)
		return () => {
			window.removeEventListener("scroll", later)
			window.removeEventListener("resize", later)
			cancelAnimationFrame(frame)
		}
	}, [])

	const hop = (to: WallItem) => (event: MouseEvent) => {
		if (!plainClick(event)) return
		event.preventDefault()
		onHop(to.id)
	}
	const hops = neighbors.length ? (
		<ul className="a-hops">
			{neighbors.map((to) => (
				<li key={to.id}>
					<a href={hrefOf(to)} onClick={hop(to)} className="a-hop" style={hueStyle(to)}>
						<span className="a-hop-name">{labelOf(to)}</span>
						<ArrowRightIcon aria-hidden className="a-hop-arrow" />
					</a>
				</li>
			))}
		</ul>
	) : null

	return (
		<section
			data-a-open={item.id}
			aria-labelledby="a-open-name"
			className={`a-open a-look-${look} ${plain ? "a-open--plain" : ""}`}
			style={{ ...hueStyle(item), viewTransitionName: `a-t-${slot}` } as CSSProperties}
		>
			<span aria-hidden className="a-glow" />
			<span aria-hidden className="a-edge" />
			<div
				ref={bar}
				// Once pinned it follows the phone's top bar when that slides away.
				className={`a-bar ${pinned ? FOLLOW_PHONE_BAR : ""}`}
				data-pinned={pinned ? "" : undefined}
				data-past={past ? "" : undefined}
			>
				<button type="button" className="a-back" data-a-back onClick={onClose}>
					<ArrowLeftIcon aria-hidden />
					<span className="a-back-long">Back to the wall</span>
					<span className="a-back-short">The wall</span>
				</button>
				<p aria-hidden className="a-bar-name">
					{label}
				</p>
				{next ? (
					<a href={hrefOf(next)} onClick={hop(next)} className="a-next" data-a-next>
						<span className="a-next-pre">Next</span>
						<span className="a-next-name">{labelOf(next)}</span>
						<ArrowRightIcon aria-hidden />
					</a>
				) : null}
			</div>

			<header ref={head} className="a-open-head">
				<div className="a-open-what">
					<Eyebrow item={item} />
					<h2 id="a-open-name" className="a-open-label" data-a-fly="label">
						<Name item={item} />
					</h2>
					{line ? <p className="a-open-line">{line}</p> : null}
					{/* A mix's ingredients; a single mood or trope has said what it is in its line. */}
					{spark && spark.parts.length > 1 ? (
						<PartsList parts={spark.parts} className="a-open-parts" />
					) : null}
					<Link to={hrefOf(item)} discover="none" className="a-pagelink" data-a-page>
						{item.type === "spark" ? "Open as its own page" : `Open ${item.door.pageName}`}
						<ArrowRightIcon aria-hidden />
					</Link>
				</div>
				{hops ? (
					<nav aria-label="Hop to another" className="a-open-hops">
						<Caption>Or hop to</Caption>
						{hops}
					</nav>
				) : null}
			</header>

			{item.type === "spark" && results ? (
				<SparkResults results={results} />
			) : item.type === "list" ? (
				<ListResults item={item} />
			) : null}

			{/* The end of a list that has one: the way onward. */}
			{item.type === "list" || (results && !results.hasMore && !results.failed) ? (
				<footer className="a-end">
					{item.type === "spark" ? <p className="a-end-line">That's all of them.</p> : null}
					<div className="a-end-row">
						<PrimaryButton variant="outline" onClick={onClose} className="a-end-back">
							<ArrowLeftIcon aria-hidden />
							Back to the wall
						</PrimaryButton>
						{item.type === "list" ? (
							<Link to={item.door.href} discover="none" className="a-pagelink">
								{item.door.counted && item.door.total > item.door.titles.length
									? `All ${item.door.total} in ${item.door.pageName}`
									: `Open ${item.door.pageName}`}
								<ArrowRightIcon aria-hidden />
							</Link>
						) : null}
					</div>
				</footer>
			) : null}
		</section>
	)
}

/** How many quiet slots stand in for the page on its way (a desktop row). */
const LOADING_SLOTS = 8

function SparkResults({ results }: { results: UseSparkResults }) {
	return (
		<>
			<ul className="a-results" data-a-results>
				{results.titles.map((title, i) => (
					<li key={titleId(title)} data-a-fly={titleId(title)}>
						<SparkPoster title={title} sizes={POSTER_SIZES} priority={i < 8 ? "eager" : undefined} />
					</li>
				))}
				{results.hasMore && results.titles.length
					? Array.from({ length: LOADING_SLOTS }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: the slots are interchangeable
							<li key={`slot${i}`} aria-hidden className="a-slot">
								<div className="a-skel" />
							</li>
						))
					: null}
			</ul>
			{results.hasMore ? <EndlessSentinel onReach={results.loadMore} margin="900px" /> : null}
			<p className="a-status" aria-live="polite">
				{results.failed ? "Couldn't load more right now. Scroll again in a moment." : ""}
			</p>
		</>
	)
}

function ListResults({ item }: { item: Extract<WallItem, { type: "list" }> }) {
	const door = item.door
	let body: ReactNode
	if (door.pending)
		body = (
			<ul className="a-results" aria-busy aria-label="Loading">
				{Array.from({ length: LOADING_SLOTS }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the slots are interchangeable
					<li key={i} aria-hidden>
						<div className="a-skel" />
					</li>
				))}
			</ul>
		)
	else
		body = (
			<ul className="a-results" data-a-results>
				{door.titles.map((entry, i) => {
					const id = `${entry.card.media_type}-${entry.card.tmdb_id}`
					return (
						<li key={id} data-a-fly={id}>
							<PosterCard
								poster={{ type: "card", id, entry }}
								live
								priority={i < 8 ? "eager" : undefined}
							/>
							{entry.line ? (
								entry.line.rank === undefined ? (
									<p className="a-under a-under--next" title={entry.line.text}>
										{entry.line.text}
									</p>
								) : (
									<p className="a-under" title={entry.line.text}>
										<b>{entry.line.rank}</b>
										<span>{entry.line.text}</span>
									</p>
								)
							) : null}
						</li>
					)
				})}
			</ul>
		)
	return (
		<>
			{door.strip ? (
				<p className="a-strip">
					<b>{door.strip.title}</b>
					{door.strip.body ? ` ${door.strip.body}` : ""}
				</p>
			) : null}
			{body}
		</>
	)
}
