// PROTOTYPE (start page, round 10) - throwaway, never merge. Variants t1 to t5 (s2 optimized): the page's own section.
// Round 10: a wide screen's row has more recommendations than fit, and two quiet pills under its heading page through
// them (Pager.tsx; no arrows). Stacked (a phone), the recommendations are the dock's sheet's: small posters as a grid
// of eight, a rail or a marquee (Shelf.tsx, which also draws the pointed trait's wire there).
// What follows is round 9's description (variants s1 to s5; r4, "Warm above, cool below"): the
// page's own section under the results. Two worlds split by one band:
// - above the band, the warm room and the results: what the visitor chose;
// - the band itself, exactly where the room's night ends, is the taste row: the loved posters (small, once), the
//   taste as two or three columns (the sentence's small words, then the trait's own word, large, in its color), and
//   on a wide screen, at its right end, what saves the taste. Its foot is the horizon: each trait has a short mark
//   on it, in its color;
// - under the band, a cooler, flatter, darker surface from edge to edge: "Recommended for you" as the section's
//   heading and ONE row of plain poster cards, a step smaller than the results, each with a thin bar in the colors
//   of the traits it has.
// Lines: none at rest. Pointing at a trait's word (a wide screen) or tapping it (a phone; a tap pins it) lets that one
// trait's mark run to the recommendations that have it, and those cards rise on a short line each. Nothing is dimmed
// but the other traits' words (round 9: never a poster).
// - A wide screen: the mark runs along the horizon, over the cards.
// - Stacked (below 1024 px; round 9, point 5): the heading stands between the band and the rail, so the mark runs
//   along the horizon to the page's left gutter, down the gutter past the heading, and over the rail (useTrait.ts).
//   For that the horizon is the band's foot there too: what saves the taste stands under the rail, as in the dock's
//   sheet, and the rail says that it scrolls (Cue.tsx).
// The dock (Dock.tsx) hands over to this section while the band is on screen, and comes back below it.
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import {
	type RecKey,
	SparkPoster,
	type SparkTitle,
	TASTE_FACTS,
	recKey,
	traitsOf,
	useTasteFactsVersion,
} from "~/prototype/start/kit"
import { SectionHeading } from "~/ui/heading"
import type { SizeRule } from "~/utils/tmdb-image"
import { Fan } from "./Fan"
import { KeepButton, KeepSay } from "./Keep"
import { Pager } from "./Pager"
import { Shelf, usePages } from "./Shelf"
import { segmentsOf } from "./Taste"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, type Options, RECS_PAGE, useLayout } from "./model"
import { useTrait } from "./useTrait"
import type { RankedRecs } from "./useRanked"
import type { Taste } from "./useTaste"

/** ms between two recommendations coming up, left to right. */
const STAGGER = 55
const SIZES: SizeRule[] = [[null, "140px"]]

/** The row's shape: seven cards beside the heading, six, or stacked (a phone: Shelf.tsx has the cards). */
type Shape = "row7" | "row6" | "rail"
/** A wide screen's row: its cards at once (the pills page through the rest). */
const PLACES: Record<Shape, number> = { row7: 7, row6: 6, rail: 7 }
const shapeNow = (): Shape =>
	window.matchMedia("(min-width: 1280px)").matches ? "row7" : window.matchMedia("(min-width: 1024px)").matches ? "row6" : "rail"

/** How large the trait words stand, by the longest of them (t.css `[data-t-size]`). */
const sizeOf = (words: readonly string[]) => {
	const longest = Math.max(0, ...words.map((word) => word.length))
	return longest <= 16 ? "full" : longest <= 22 ? "mid" : longest <= 28 ? "small" : "tiny"
}

const waitLine = (count: number) =>
	LOVED_ENOUGH - count === 1 ? "One more makes a taste worth keeping." : "Two more make a taste worth keeping."

/** The line along the horizon, from a trait's mark to the cards that have the trait (a wide screen). */
type Run = { left: number; width: number; from: number }

export function Horizon({
	loved,
	taste,
	recs,
	onRemove,
	options,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	onRemove: (title: SparkTitle) => void
	options: Options
}) {
	const some = loved.length > 0
	const enough = loved.length >= LOVED_ENOUGH
	const version = useTasteFactsVersion()

	// Null until the browser says: the server's HTML holds both shapes' empty places, and t.css shows the right one.
	const [shape, setShape] = useState<Shape | null>(null)
	useEffect(() => {
		const read = () => setShape(shapeNow())
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	const stacked = shape === "rail"
	const places = PLACES[shape ?? "row7"]

	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	// Round 10 (point 1): the row has more than fits, and two pills page through it. A wide screen: the next seven come
	// up in the same places. A phone's grid: the next eight (Shelf.tsx).
	const all = recs.ranked.map((pick) => recKey(pick.title)).join(",")
	const wide = usePages(all, recs.ranked.length, places)
	const narrow = usePages(all, recs.ranked.length, RECS_PAGE)
	const picks = useMemo(
		() => recs.ranked.slice(wide.page * places, wide.page * places + places),
		[recs.ranked, places, wide.page],
	)
	const traitKeys = useMemo(() => segments.map((seg) => seg.key), [segments])
	// Which of the taste's traits each card has itself (the kit's facts). All of them: a trait's line then leads to
	// every card that has it, and a card's bar has one place per trait, so the bars read as one table along the row.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const has = useMemo(
		() => new Map(recs.ranked.map((pick) => [recKey(pick.title), new Set(traitsOf(taste.read, TASTE_FACTS, recKey(pick.title)))])),
		[recs.ranked, taste.read, version],
	)
	const inkBy = useMemo(() => new Map(segments.map((seg) => [seg.key, seg.ink])), [segments])

	// --- The one trait that is pointed at (a mouse, the keyboard's focus) or pinned (a tap, a click).
	const traitsBox = useRef<HTMLUListElement>(null)
	const trait = useTrait(traitKeys, traitsBox)
	const active = trait.active
	const hits = useMemo(
		() => new Set(active ? picks.map((pick) => recKey(pick.title)).filter((key) => has.get(key)?.has(active)) : []),
		[active, picks, has],
	)

	// --- Where the line runs. Read from the page when a trait is pointed at (and when the row changes under it).
	const section = useRef<HTMLElement>(null)
	const bandBox = useRef<HTMLDivElement>(null)
	const row = useRef<HTMLUListElement>(null)
	const [run, setRun] = useState<Run | null>(null)
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	const hitKey = [...hits].join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: `order` and `hitKey` say what the row shows
	useLayout(() => {
		const read = () => {
			const band = bandBox.current
			const list = row.current
			const cards = list ? [...list.querySelectorAll<HTMLElement>("[data-t-hit]")] : []
			const markEl = active ? band?.querySelector<HTMLElement>(`[data-t-mark="${active}"]`) : null
			// Stacked, the wire is the shelf's (Shelf.tsx).
			if (!active || stacked || !band || !list || !cards.length || !markEl) return setRun(null)
			const mark = markEl.getBoundingClientRect()
			const base = band.getBoundingClientRect()
			const mids = cards.map((card) => {
				const box = card.getBoundingClientRect()
				return box.left + box.width / 2
			})
			const left = Math.min(mark.left, ...mids.map((x) => x - 1))
			const right = Math.max(mark.right, ...mids.map((x) => x + 1))
			setRun({ left: left - base.left, width: right - left, from: mark.left + mark.width / 2 - left })
		}
		read()
		if (!active) return
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [active, stacked, order, hitKey])

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const delays = picks.map((pick) => (before.current.has(recKey(pick.title)) ? 0 : turn++ * STAGGER))
	useEffect(() => {
		before.current = new Set(order.split(",").filter(Boolean))
	}, [order])
	const activeInk = active ? inkBy.get(active) : undefined
	const said = taste.read.sentence.text

	// What saves the taste: at the band's right end on a wide screen, under the rail when stacked (t.css shows one).
	const end = (place: "band" | "foot"): ReactNode =>
		some ? (
			<div className="t-hz-end" data-t-place={place} data-t-cap={enough ? "band" : "wait"}>
				{enough ? (
					<>
						<KeepSay className="t-hz-keep" />
						<KeepButton look={options.cta} label={options.ctaLabel} className="t-hz-btn" />
					</>
				) : (
					<p className="t-hz-wait">{waitLine(loved.length)}</p>
				)}
			</div>
		) : null

	return (
		<section
			ref={section}
			className="t-hz"
			aria-labelledby="t-hz-recs"
			data-t-hz={some ? (enough ? "enough" : "some") : "empty"}
			data-t-hz-shape={shape ?? "unread"}
			data-t-hz-layout={options.recs}
			style={activeInk ? ({ "--t-act": activeInk } as CSSProperties) : undefined}
			{...(active ? { "data-t-active": active } : {})}
		>
			{/* Without scripts nothing can be loved: no taste, no recommendations. */}
			<noscript>
				<style>{".t-hz{display:none}"}</style>
			</noscript>

			{/* The band: what you loved, what it says about you, and what keeps it. */}
			<div className="t-hz-band" role="group" aria-label="Your taste">
				<div ref={bandBox} className="t-wrap t-hz-band-in">
					<div className="t-hz-loved" style={{ "--t-gn": Math.max(loved.length, LOVED_ENOUGH) - 1 } as CSSProperties}>
						<Fan loved={loved} lit={null} flight="panel" flat places={LOVED_ENOUGH} onRemove={onRemove} />
						{/* The band's one heart. */}
						{some ? <HeartIcon aria-hidden className="t-hz-heart" /> : null}
					</div>

					{!some ? (
						<p className="t-hz-empty" data-t-hz-empty="">
							Tap a poster you loved and your taste takes shape here.
						</p>
					) : segments.length ? (
						<>
							<p className="sr-only" aria-live="polite">
								{said}
							</p>
							<ul
								ref={traitsBox}
								className="t-hz-traits"
								aria-label="Your taste. A word shows its recommendations"
								style={{ "--t-tn": segments.length } as CSSProperties}
								data-t-tn={segments.length}
								data-t-size={sizeOf(segments.map((seg) => seg.word))}
								{...(taste.reading ? { "data-t-reading": "" } : {})}
								onPointerLeave={trait.leave}
							>
								{segments.map((seg) => (
									<li
										key={seg.key}
										className="t-hz-trait"
										style={{ "--t-ink": seg.ink } as CSSProperties}
										{...(active === seg.key ? { "data-t-on": "" } : {})}
									>
										<button type="button" className="t-hz-say" {...trait.bind(seg.key)}>
											<span className="t-hz-pre">{seg.pre || " "}</span>
											<span className="t-hz-body">
												<b className="t-hz-word font-display">{seg.word}</b>
												{seg.post ? (
												<>
													{" "}
													<span className="t-hz-post">{seg.post}</span>
												</>
											) : null}
											</span>
										</button>
										{/* The trait's mark on the horizon. */}
										<i aria-hidden className="t-hz-mark" data-t-mark={seg.key} />
									</li>
								))}
							</ul>
						</>
					) : (
						<p className="t-hz-empty t-hz-reading">Reading your taste</p>
					)}

					{end("band")}

					{/* The line along the horizon (a wide screen), from the trait's mark to its cards. */}
					{run ? (
						<i
							key={active}
							aria-hidden
							className="t-hz-run"
							style={{ left: run.left, width: run.width, transformOrigin: `${run.from}px 50%` }}
							data-t-run={active}
						/>
					) : null}
				</div>
			</div>

			{/* Under the horizon: what GoodWatch makes of it. */}
			<div className="t-hz-cool">
				<div className="t-wrap t-hz-cool-in">
					<div className="t-hz-head">
						<SectionHeading id="t-hz-recs" className="t-hz-h">
							Recommended <span>for you</span>
						</SectionHeading>
						{recs.failed ? (
							<button type="button" className="t-tray-link t-hz-retry" onClick={recs.retry}>
								Couldn’t read them. Try again
							</button>
						) : stacked ? (
							options.recs === "grid" && narrow.pages > 1 ? (
								<Pager
									labels={options.pager}
									name="your recommendations"
									atStart={narrow.atStart}
									atEnd={narrow.atEnd}
									onStep={narrow.step}
									className="t-hz-pager"
								/>
							) : null
						) : shape && wide.pages > 1 ? (
							<Pager
								labels={options.pager}
								name="your recommendations"
								atStart={wide.atStart}
								atEnd={wide.atEnd}
								onStep={wide.step}
								className="t-hz-pager"
							/>
						) : null}
					</div>
					{/* A wide screen: one row on the section's grid. */}
					{stacked ? null : (
						<div className="t-hz-rail">
							<ul
								ref={row}
								className="t-hz-recs"
								aria-labelledby="t-hz-recs"
								aria-busy={recs.loading || undefined}
								data-t-hz-recs={picks.length}
							>
								{Array.from({ length: places }, (_, i) => {
									const pick = picks[i]
									const key = pick ? (recKey(pick.title) as RecKey) : null
									const own = key ? has.get(key) : undefined
									const hit = !!key && hits.has(key)
									return (
										// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
										<li
											key={key ?? `place-${i}`}
											className="t-hz-rec"
											{...(pick ? { "data-on": "" } : {})}
											{...(hit ? { "data-t-hit": "" } : {})}
										>
											<i aria-hidden className="t-hz-drop" />
											<div className="t-hz-card">
												<i aria-hidden className="t-hz-ghost" />
												{pick && key ? (
													<div
														key={key}
														className="t-hz-pick"
														style={{ "--t-wait": `${delays[i] ?? 0}ms` } as CSSProperties}
														data-t-hz-pick={key}
													>
														<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
													</div>
												) : null}
											</div>
											{/* What the card has of the taste: a thin bar with one place per trait, in the trait's color
											    where the card has it. */}
											<span className="t-hz-bar" aria-hidden data-t-bar={pick ? (own?.size ?? 0) : "none"}>
												{pick
													? segments.map((seg) => (
															<i
																key={seg.key}
																style={own?.has(seg.key) ? { background: seg.ink } : undefined}
																{...(own?.has(seg.key) ? { "data-t-has": "" } : {})}
																{...(seg.key === active ? { "data-t-on": "" } : {})}
															/>
														))
													: null}
											</span>
										</li>
									)
								})}
							</ul>
						</div>
					)}
					{/* Stacked (a phone): small posters as a grid, a rail or a marquee, as in the dock's sheet (Shelf.tsx). */}
					{shape === null || stacked ? (
						<Shelf
							where="page"
							options={options}
							picks={recs.ranked}
							page={narrow.page}
							traits={segments}
							has={has}
							active={active}
							busy={recs.loading}
							base={section}
							labelledBy="t-hz-recs"
						/>
					) : null}
					{end("foot")}
				</div>
			</div>

		</section>
	)
}
