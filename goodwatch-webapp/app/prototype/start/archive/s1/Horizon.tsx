// PROTOTYPE (start page, round 9) - throwaway, never merge. Variants s1 to s5 (r4, "Warm above, cool below"): the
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
import { ScrollCue } from "./Cue"
import { Fan } from "./Fan"
import { KeepButton, KeepSay } from "./Keep"
import { segmentsOf } from "./Taste"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, type Options, RECS_MOST, reducedMotion, useLayout } from "./model"
import { type Wire, useTrait, wireOf } from "./useTrait"
import type { RankedRecs } from "./useRanked"
import type { Taste } from "./useTaste"

/** ms between two recommendations coming up, left to right. */
const STAGGER = 55
const SIZES: SizeRule[] = [
	["(min-width: 1024px)", "140px"],
	[null, "128px"],
]

/** The row's shape: seven cards beside the heading, six, or a rail under it. */
type Shape = "row7" | "row6" | "rail"
const PLACES: Record<Shape, number> = { row7: 7, row6: 6, rail: RECS_MOST }
const shapeNow = (): Shape =>
	window.matchMedia("(min-width: 1280px)").matches ? "row7" : window.matchMedia("(min-width: 1024px)").matches ? "row6" : "rail"

/** How large the trait words stand, by the longest of them (s.css `[data-s-size]`). */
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

	const [shape, setShape] = useState<Shape>("row7")
	useEffect(() => {
		const read = () => setShape(shapeNow())
		read()
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [])
	const places = PLACES[shape]

	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	const picks = useMemo(() => recs.ranked.slice(0, places), [recs.ranked, places])
	const traitKeys = useMemo(() => segments.map((seg) => seg.key), [segments])
	// Which of the taste's traits each card has itself (the kit's facts). All of them: a trait's line then leads to
	// every card that has it, and a card's bar has one place per trait, so the bars read as one table along the row.
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const has = useMemo(
		() => new Map(picks.map((pick) => [recKey(pick.title), new Set(traitsOf(taste.read, TASTE_FACTS, recKey(pick.title)))])),
		[picks, taste.read, version],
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
	const [wire, setWire] = useState<Wire | null>(null)
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	const hitKey = [...hits].join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: `order` and `hitKey` say what the row shows
	useLayout(() => {
		const read = () => {
			const band = bandBox.current
			const list = row.current
			const cards = list ? [...list.querySelectorAll<HTMLElement>("[data-s-hit]")] : []
			const markEl = active ? band?.querySelector<HTMLElement>(`[data-s-mark="${active}"]`) : null
			if (!active || !band || !list || !cards.length || !markEl) {
				setRun(null)
				setWire(null)
				return
			}
			if (shape === "rail") {
				setRun(null)
				setWire(section.current ? wireOf(section.current, markEl, list, cards, 5) : null)
				return
			}
			const mark = markEl.getBoundingClientRect()
			const base = band.getBoundingClientRect()
			const mids = cards.map((card) => {
				const box = card.getBoundingClientRect()
				return box.left + box.width / 2
			})
			const left = Math.min(mark.left, ...mids.map((x) => x - 1))
			const right = Math.max(mark.right, ...mids.map((x) => x + 1))
			setWire(null)
			setRun({ left: left - base.left, width: right - left, from: mark.left + mark.width / 2 - left })
		}
		read()
		if (!active) return
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [active, shape, order, hitKey])
	// Stacked: the first card that has the trait comes into sight.
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per trait that is pointed at
	useEffect(() => {
		const list = row.current
		if (!active || shape !== "rail" || !list) return
		const first = list.querySelector<HTMLElement>("[data-s-hit]")
		if (!first) return
		const pad = Number.parseFloat(getComputedStyle(list).paddingLeft) || 0
		const seen = first.offsetLeft >= list.scrollLeft && first.offsetLeft + first.offsetWidth <= list.scrollLeft + list.clientWidth
		if (!seen) list.scrollTo({ left: Math.max(0, first.offsetLeft - pad), behavior: reducedMotion() ? "auto" : "smooth" })
	}, [active, shape])

	// Which cards are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const delays = picks.map((pick) => (before.current.has(recKey(pick.title)) ? 0 : turn++ * STAGGER))
	useEffect(() => {
		before.current = new Set(order.split(",").filter(Boolean))
	}, [order])
	// A new order starts at its first card (a card that stays keeps its element: the rail must not follow it along).
	// biome-ignore lint/correctness/useExhaustiveDependencies: when the row's cards change
	useLayout(() => {
		if (row.current && row.current.scrollLeft) row.current.scrollLeft = 0
	}, [order])

	const activeInk = active ? inkBy.get(active) : undefined
	const said = taste.read.sentence.text

	// What saves the taste: at the band's right end on a wide screen, under the rail when stacked (s.css shows one).
	const end = (place: "band" | "foot"): ReactNode =>
		some ? (
			<div className="s-hz-end" data-s-place={place} data-s-cap={enough ? "band" : "wait"}>
				{enough ? (
					<>
						<KeepSay className="s-hz-keep" />
						<KeepButton look={options.cta} label={options.ctaLabel} className="s-hz-btn" />
					</>
				) : (
					<p className="s-hz-wait">{waitLine(loved.length)}</p>
				)}
			</div>
		) : null

	return (
		<section
			ref={section}
			className="s-hz"
			aria-labelledby="s-hz-recs"
			data-s-hz={some ? (enough ? "enough" : "some") : "empty"}
			data-s-hz-shape={shape}
			style={activeInk ? ({ "--s-act": activeInk } as CSSProperties) : undefined}
			{...(active ? { "data-s-active": active } : {})}
		>
			{/* Without scripts nothing can be loved: no taste, no recommendations. */}
			<noscript>
				<style>{".s-hz{display:none}"}</style>
			</noscript>

			{/* The band: what you loved, what it says about you, and what keeps it. */}
			<div className="s-hz-band" role="group" aria-label="Your taste">
				<div ref={bandBox} className="s-wrap s-hz-band-in">
					<div className="s-hz-loved" style={{ "--s-gn": Math.max(loved.length, LOVED_ENOUGH) - 1 } as CSSProperties}>
						<Fan loved={loved} lit={null} flight="panel" flat places={LOVED_ENOUGH} onRemove={onRemove} />
						{/* The band's one heart. */}
						{some ? <HeartIcon aria-hidden className="s-hz-heart" /> : null}
					</div>

					{!some ? (
						<p className="s-hz-empty" data-s-hz-empty="">
							Tap a poster you loved and your taste takes shape here.
						</p>
					) : segments.length ? (
						<>
							<p className="sr-only" aria-live="polite">
								{said}
							</p>
							<ul
								ref={traitsBox}
								className="s-hz-traits"
								aria-label="Your taste. A word shows its recommendations"
								style={{ "--s-tn": segments.length } as CSSProperties}
								data-s-tn={segments.length}
								data-s-size={sizeOf(segments.map((seg) => seg.word))}
								{...(taste.reading ? { "data-s-reading": "" } : {})}
								onPointerLeave={trait.leave}
							>
								{segments.map((seg) => (
									<li
										key={seg.key}
										className="s-hz-trait"
										style={{ "--s-ink": seg.ink } as CSSProperties}
										{...(active === seg.key ? { "data-s-on": "" } : {})}
									>
										<button type="button" className="s-hz-say" {...trait.bind(seg.key)}>
											<span className="s-hz-pre">{seg.pre || " "}</span>
											<span className="s-hz-body">
												<b className="s-hz-word font-display">{seg.word}</b>
												{seg.post ? (
												<>
													{" "}
													<span className="s-hz-post">{seg.post}</span>
												</>
											) : null}
											</span>
										</button>
										{/* The trait's mark on the horizon. */}
										<i aria-hidden className="s-hz-mark" data-s-mark={seg.key} />
									</li>
								))}
							</ul>
						</>
					) : (
						<p className="s-hz-empty s-hz-reading">Reading your taste</p>
					)}

					{end("band")}

					{/* The line along the horizon (a wide screen), from the trait's mark to its cards. */}
					{run ? (
						<i
							key={active}
							aria-hidden
							className="s-hz-run"
							style={{ left: run.left, width: run.width, transformOrigin: `${run.from}px 50%` }}
							data-s-run={active}
						/>
					) : null}
				</div>
			</div>

			{/* Under the horizon: what GoodWatch makes of it. */}
			<div className="s-hz-cool">
				<div className="s-wrap s-hz-cool-in">
					<div className="s-hz-head">
						<SectionHeading id="s-hz-recs" className="s-hz-h">
							Recommended <span>for you</span>
						</SectionHeading>
						{recs.failed ? (
							<button type="button" className="s-tray-link s-hz-retry" onClick={recs.retry}>
								Couldn’t read them. Try again
							</button>
						) : null}
					</div>
					<div className="s-hz-rail">
					<ul
						ref={row}
						className="s-hz-recs"
						aria-labelledby="s-hz-recs"
						aria-busy={recs.loading || undefined}
						data-s-hz-recs={picks.length}
					>
						{Array.from({ length: RECS_MOST }, (_, i) => {
							const pick = i < places ? picks[i] : undefined
							const key = pick ? (recKey(pick.title) as RecKey) : null
							const own = key ? has.get(key) : undefined
							const hit = !!key && hits.has(key)
							return (
								// A card that stays in the row keeps its element whatever its place, so only a new card comes up.
								<li
									key={key ?? `place-${i}`}
									className="s-hz-rec"
									{...(pick ? { "data-on": "" } : {})}
									{...(hit ? { "data-s-hit": "" } : {})}
								>
									<i aria-hidden className="s-hz-drop" />
									<div className="s-hz-card">
										<i aria-hidden className="s-hz-ghost" />
										{pick && key ? (
											<div
												key={key}
												className="s-hz-pick"
												style={{ "--s-wait": `${delays[i] ?? 0}ms` } as CSSProperties}
												data-s-hz-pick={key}
											>
												<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
											</div>
										) : null}
									</div>
									{/* What the card has of the taste: a thin bar with one place per trait, in the trait's color where
									    the card has it. */}
									<span className="s-hz-bar" aria-hidden data-s-bar={pick ? (own?.size ?? 0) : "none"}>
										{pick
											? segments.map((seg) => (
													<i
														key={seg.key}
														style={own?.has(seg.key) ? { background: seg.ink } : undefined}
														{...(own?.has(seg.key) ? { "data-s-has": "" } : {})}
														{...(seg.key === active ? { "data-s-on": "" } : {})}
													/>
												))
											: null}
									</span>
								</li>
							)
						})}
						{/* Stacked: the wire's last stretch, over the rail's cards that have the trait (it scrolls with them). */}
						{wire ? (
							<li
								key={`bus-${active}`}
								aria-hidden
								role="presentation"
								className="s-hz-bus"
								style={{ left: wire.bus.left, width: wire.bus.width }}
								data-s-bus={active}
							/>
						) : null}
					</ul>
					{/* Stacked: the rail says that it scrolls. */}
					<ScrollCue scroller={row} mode={options.cue} name="Recommended for you" watch={order} className="s-hz-cue" />
					</div>
					{end("foot")}
				</div>
			</div>

			{/* Stacked: the wire from the trait's mark, along the horizon and down the page's gutter, to the rail. */}
			{wire ? (
				<>
					<i
						key={`run-${active}`}
						aria-hidden
						className="s-wire s-wire-run"
						style={{ left: wire.run.left, top: wire.run.top, width: wire.run.width }}
						data-s-wire={active}
					/>
					<i
						key={`riser-${active}`}
						aria-hidden
						className="s-wire s-wire-riser"
						style={{ left: wire.riser.left, top: wire.riser.top, height: wire.riser.height }}
					/>
				</>
			) : null}
		</section>
	)
}
