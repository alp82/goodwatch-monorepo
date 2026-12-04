// The page's own taste section, under a guest's results. Two worlds split by one band:
// - above the band, the warm room and the results: what the visitor chose;
// - the band itself, exactly where the room's night ends, is the taste row: the loved posters (small, once), the
//   taste as two or three columns (the sentence's small words, then the trait's own word, large, in its color), and
//   on a wide screen, at its right end, what saves the taste. Its foot is the horizon: each trait has a short mark
//   on it, in its color;
// - under the band, a cooler, flatter, darker surface from edge to edge: "Recommended for you" and one row of plain
//   poster cards, a step smaller than the results, each with a thin bar in the colors of the traits it has. The row
//   holds more than fits: two quiet pills under its heading page through it.
// Lines: none at rest. Pointing at a trait's word (a wide screen) or tapping it (a phone; a tap pins it) lets that one
// trait's mark run to the recommendations that have it, and those cards rise on a short line each. Nothing is dimmed
// but the other traits' words: never a poster.
// - A wide screen: the mark runs along the horizon, over the cards.
// - Stacked (below 1024 px): the recommendations are the small grid of eight the dock's sheet has too
//   (SmallRecommendations.tsx, which draws the trait's line down the gutter), and what saves the taste stands under
//   it.
// The dock (TasteDock.tsx) hands over to this section while the band is on screen, and comes back below it.
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react"
import { type RollTitle, titleRef } from "~/domain/start-roll/roll"
import { SectionHeading } from "~/ui/heading"
import { PagePills } from "~/ui/start/roll/PagePills"
import { RollPoster } from "~/ui/start/roll/RollPoster"
import { useLayout } from "~/ui/start/roll/browser"
import { LovedFan } from "./LovedFan"
import { SaveButton, SaveWords, waitLine } from "./SaveTaste"
import { SMALL_PAGE, SmallRecommendations } from "./SmallRecommendations"
import { TraitBar, useTraitsHad } from "./TraitBar"
import { LOVED_ENOUGH } from "./loved-titles"
import { bandWordSize, segmentsOf } from "./segments"
import { usePages } from "./usePages"
import { RECOMMENDATION_SIZES, type RankedRecommendations } from "./useRecommendations"
import type { Taste } from "./useTaste"
import { useTrait } from "./useTrait"

/** ms between two recommendations coming up, left to right. */
const STAGGER_MS = 55
const HEADING_ID = "taste-recommended"

/** The row's shape: seven cards beside the heading, six, or stacked (a phone: the small grid). */
type Shape = "seven" | "six" | "stacked"
const PLACES: Record<Shape, number> = { seven: 7, six: 6, stacked: 7 }
const shapeNow = (): Shape =>
	window.matchMedia("(min-width: 1280px)").matches
		? "seven"
		: window.matchMedia("(min-width: 1024px)").matches
			? "six"
			: "stacked"

/** The line along the horizon, from a trait's mark to the cards that have the trait (a wide screen). */
type Run = { left: number; width: number; from: number }

export function TasteSection({
	loved,
	taste,
	recs,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly RollTitle[]
	taste: Taste
	recs: RankedRecommendations
	onRemove: (title: RollTitle) => void
}) {
	const some = loved.length > 0
	const enough = loved.length >= LOVED_ENOUGH

	// Null until the browser says: the server's HTML holds both shapes' empty places, and the sheet shows the right one.
	const [shape, setShape] = useState<Shape | null>(null)
	useEffect(() => {
		const read = () => setShape(shapeNow())
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	const stacked = shape === "stacked"
	const places = PLACES[shape ?? "seven"]

	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	// A wide screen: the next seven come up in the same places. A phone's grid: the next eight.
	const all = recs.ranked.map((rec) => titleRef(rec.title)).join(",")
	const wide = usePages(all, recs.ranked.length, places)
	const narrow = usePages(all, recs.ranked.length, SMALL_PAGE)
	const shown = useMemo(
		() => recs.ranked.slice(wide.page * places, wide.page * places + places),
		[recs.ranked, places, wide.page],
	)
	const traitKeys = useMemo(() => segments.map((segment) => segment.key), [segments])
	// All of the taste's traits each card has: a trait's line then leads to every card that has it.
	const had = useTraitsHad(recs.ranked, taste.read)

	// The one trait that is pointed at (a mouse, the keyboard's focus) or pinned (a tap, a click).
	const traitsBox = useRef<HTMLUListElement>(null)
	const trait = useTrait(traitKeys, traitsBox)
	const active = trait.active
	const hits = useMemo(
		() =>
			new Set(
				active
					? shown.map((rec) => titleRef(rec.title)).filter((ref) => had.get(ref)?.has(active))
					: [],
			),
		[active, shown, had],
	)

	// Where the line runs. Read from the page when a trait is pointed at (and when the row changes under it).
	const section = useRef<HTMLElement>(null)
	const bandBox = useRef<HTMLDivElement>(null)
	const row = useRef<HTMLUListElement>(null)
	const [run, setRun] = useState<Run | null>(null)
	const order = shown.map((rec) => titleRef(rec.title)).join(",")
	const hitKey = [...hits].join(",")
	useLayout(() => {
		const read = () => {
			const band = bandBox.current
			const list = row.current
			const cards = list ? [...list.querySelectorAll<HTMLElement>("[data-start-hit]")] : []
			const markEl = active
				? band?.querySelector<HTMLElement>(`[data-start-mark="${active}"]`)
				: null
			// Stacked, the line is the small grid's.
			if (!active || stacked || !band || !list || !cards.length || !markEl) return setRun(null)
			const mark = markEl.getBoundingClientRect()
			const base = band.getBoundingClientRect()
			const mids = cards.map((card) => {
				const box = card.getBoundingClientRect()
				return box.left + box.width / 2
			})
			const left = Math.min(mark.left, ...mids.map((x) => x - 1))
			const right = Math.max(mark.right, ...mids.map((x) => x + 1))
			setRun({
				left: left - base.left,
				width: right - left,
				from: mark.left + mark.width / 2 - left,
			})
		}
		read()
		if (!active) return
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [active, stacked, order, hitKey])

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const delays = shown.map((rec) =>
		before.current.has(titleRef(rec.title)) ? 0 : turn++ * STAGGER_MS,
	)
	useEffect(() => {
		before.current = new Set(order.split(",").filter(Boolean))
	}, [order])
	const activeInk = active ? segments.find((segment) => segment.key === active)?.ink : undefined

	// What saves the taste: at the band's right end on a wide screen, under the grid when stacked (the sheet shows one).
	const end = (place: "band" | "foot"): ReactNode =>
		some ? (
			<div className="taste-end" data-start-place={place} data-start-cap={enough ? "save" : "wait"}>
				{enough ? (
					<>
						<SaveWords className="taste-band-save" />
						<SaveButton />
					</>
				) : (
					<p className="taste-wait">{waitLine(loved.length, LOVED_ENOUGH)}</p>
				)}
			</div>
		) : null

	const pills = (pages: ReturnType<typeof usePages>) =>
		pages.pages > 1 ? (
			<PagePills
				name="your recommendations"
				atStart={pages.atStart}
				atEnd={pages.atEnd}
				onStep={pages.step}
				className="taste-pager"
			/>
		) : null

	return (
		<section
			ref={section}
			className="taste"
			aria-labelledby={HEADING_ID}
			data-start-taste={some ? (enough ? "enough" : "some") : "empty"}
			style={activeInk ? ({ "--roll-act": activeInk } as CSSProperties) : undefined}
			{...(active ? { "data-start-active": active } : {})}
		>
			{/* Without scripts nothing can be loved: no taste, no recommendations. */}
			<noscript>
				<style>{".taste{display:none}"}</style>
			</noscript>

			{/* The band: what you loved, what it says about you, and what saves it. */}
			{/* oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a labelled group of the band's parts, not a form's fieldset */}
			<div className="taste-band" role="group" aria-label="Your taste">
				<div ref={bandBox} className="roll-wrap taste-band-in">
					<div
						className="taste-band-loved"
						style={{ "--roll-gn": Math.max(loved.length, LOVED_ENOUGH) - 1 } as CSSProperties}
					>
						<LovedFan loved={loved} flight="band" flat places={LOVED_ENOUGH} onRemove={onRemove} />
						{/* The band's one heart. */}
						{some ? <HeartIcon aria-hidden className="taste-heart" /> : null}
					</div>

					{!some ? (
						<p className="taste-empty">Tap a poster you loved and your taste takes shape here.</p>
					) : segments.length ? (
						<>
							<p className="sr-only" aria-live="polite">
								{taste.read.sentence.text}
							</p>
							<ul
								ref={traitsBox}
								className="taste-traits"
								aria-label="Your taste. A word shows its recommendations"
								style={{ "--roll-tn": segments.length } as CSSProperties}
								data-start-size={bandWordSize(segments)}
								{...(taste.reading ? { "data-start-reading": "" } : {})}
								onPointerLeave={trait.leave}
							>
								{segments.map((segment) => (
									<li
										key={segment.key}
										className="taste-trait"
										style={{ "--roll-ink": segment.ink } as CSSProperties}
										{...(active === segment.key ? { "data-start-on": "" } : {})}
									>
										<button type="button" className="taste-say" {...trait.bind(segment.key)}>
											<span className="taste-pre">{segment.pre || " "}</span>
											<span className="taste-body">
												<b className="taste-word font-display">{segment.word}</b>
												{segment.post ? (
													<>
														{" "}
														<span className="taste-post">{segment.post}</span>
													</>
												) : null}
											</span>
										</button>
										{/* The trait's mark on the horizon. */}
										<i aria-hidden className="taste-mark" data-start-mark={segment.key} />
									</li>
								))}
							</ul>
						</>
					) : (
						<p className="taste-empty taste-reading">Reading your taste</p>
					)}

					{end("band")}

					{/* The line along the horizon (a wide screen), from the trait's mark to its cards. */}
					{run ? (
						<i
							key={active}
							aria-hidden
							className="taste-run"
							style={{ left: run.left, width: run.width, transformOrigin: `${run.from}px 50%` }}
						/>
					) : null}
				</div>
			</div>

			{/* Under the horizon: what GoodWatch makes of it. */}
			<div className="taste-cool">
				<div className="roll-wrap taste-cool-in">
					<div className="taste-head">
						<SectionHeading id={HEADING_ID} className="taste-heading">
							Recommended <span>for you</span>
						</SectionHeading>
						{recs.failed ? (
							<button type="button" className="taste-tray-link taste-retry" onClick={recs.retry}>
								Couldn’t read them. Try again
							</button>
						) : stacked ? (
							pills(narrow)
						) : shape ? (
							pills(wide)
						) : null}
					</div>
					{/* A wide screen: one row on the section's grid. */}
					{stacked ? null : (
						<div className="taste-rail">
							<ul
								ref={row}
								className="taste-recs"
								aria-labelledby={HEADING_ID}
								aria-busy={recs.loading || undefined}
							>
								{Array.from({ length: places }, (_, i) => {
									const rec = shown[i]
									const ref = rec ? titleRef(rec.title) : null
									return (
										// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
										<li
											key={ref ?? `place-${i}`}
											className="taste-rec"
											{...(rec ? { "data-on": "" } : {})}
											{...(ref && hits.has(ref) ? { "data-start-hit": "" } : {})}
										>
											<i aria-hidden className="taste-drop" />
											<div className="taste-card">
												<i aria-hidden className="taste-ghost" />
												{rec && ref ? (
													<div
														key={ref}
														className="taste-pick"
														style={{ "--roll-wait": `${delays[i] ?? 0}ms` } as CSSProperties}
														data-start-recommended={ref}
													>
														<RollPoster
															title={rec.title}
															sizes={RECOMMENDATION_SIZES}
															actions={false}
														/>
													</div>
												) : null}
											</div>
											<TraitBar
												className="taste-bar"
												traits={segments}
												own={ref ? had.get(ref) : undefined}
												active={active}
												empty={!rec}
											/>
										</li>
									)
								})}
							</ul>
						</div>
					)}
					{/* Stacked (a phone): the small grid of eight, as in the dock's sheet. */}
					{shape === null || stacked ? (
						<SmallRecommendations
							recommendations={recs.ranked}
							page={narrow.page}
							traits={segments}
							had={had}
							active={active}
							busy={recs.loading}
							base={section}
							labelledBy={HEADING_ID}
						/>
					) : null}
					{end("foot")}
				</div>
			</div>
		</section>
	)
}
