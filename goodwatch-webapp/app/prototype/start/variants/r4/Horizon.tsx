// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r4, "Warm above, cool below": the page's own
// section under the results. Two worlds split by one band:
// - above the band, the warm room and the results: what the visitor chose;
// - the band itself, exactly where the room's night ends, is the taste row: the loved posters (small, once), the
//   taste as two or three columns (the sentence's small words, then the trait's own word, large, in its color), and
//   at its right end what keeps the taste (words until three are loved, then "Keep this taste" and the site's light
//   button). Its foot is the horizon: each trait has a short mark on it, in its color;
// - under the band, a cooler, flatter, darker surface from edge to edge: "Recommended for you" as the section's
//   heading and ONE row of plain poster cards, a step smaller than the results, each with a thin bar in the colors
//   of the traits it has.
// Lines: none at rest. Pointing at a trait's word (or tapping it; a tap pins it) lets that one trait's mark run along
// the horizon and drop a short line onto each recommendation that has it; those cards rise, the others step back.
// Stacked (below 1024 px) the band's foot is not the cards' top edge, so the line runs over the rail itself.
// The dock (Dock.tsx) hands over to this section while the band is on screen, and comes back below it.
import { HeartIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, useEffect, useMemo, useRef, useState } from "react"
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
import { segmentsOf } from "./Taste"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, RECS_MOST, reducedMotion, useLayout } from "./model"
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

/** How large the trait words stand, by the longest of them (r4.css `[data-r4-size]`). */
const sizeOf = (words: readonly string[]) => {
	const longest = Math.max(0, ...words.map((word) => word.length))
	return longest <= 16 ? "full" : longest <= 22 ? "mid" : longest <= 28 ? "small" : "tiny"
}

const waitLine = (count: number) =>
	LOVED_ENOUGH - count === 1 ? "One more makes a taste worth keeping." : "Two more make a taste worth keeping."

/** The line along the horizon, from a trait's mark to the cards that have the trait (a wide screen). */
type Run = { left: number; width: number; from: number }
/** The line over the rail's cards (stacked). */
type Bus = { left: number; width: number }

export function Horizon({
	loved,
	taste,
	recs,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	onRemove: (title: SparkTitle) => void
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
	const [hover, setHover] = useState<string | null>(null)
	const [pinned, setPinned] = useState<string | null>(null)
	const wanted = hover ?? pinned
	const active = wanted && traitKeys.includes(wanted) ? wanted : null
	const traitsBox = useRef<HTMLUListElement>(null)
	useEffect(() => {
		if (!pinned) return
		const off = (event: PointerEvent) => {
			if (!traitsBox.current?.contains(event.target as Node)) setPinned(null)
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") setPinned(null)
		}
		document.addEventListener("pointerdown", off)
		document.addEventListener("keydown", onKey)
		return () => {
			document.removeEventListener("pointerdown", off)
			document.removeEventListener("keydown", onKey)
		}
	}, [pinned])
	const hits = useMemo(
		() => new Set(active ? picks.map((pick) => recKey(pick.title)).filter((key) => has.get(key)?.has(active)) : []),
		[active, picks, has],
	)

	// --- Where the line runs. Read from the page when a trait is pointed at (and when the row changes under it).
	const bandBox = useRef<HTMLDivElement>(null)
	const row = useRef<HTMLUListElement>(null)
	const [run, setRun] = useState<Run | null>(null)
	const [bus, setBus] = useState<Bus | null>(null)
	const order = picks.map((pick) => recKey(pick.title)).join(",")
	const hitKey = [...hits].join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: `order` and `hitKey` say what the row shows
	useLayout(() => {
		const read = () => {
			const band = bandBox.current
			const list = row.current
			const cards = list ? [...list.querySelectorAll<HTMLElement>("[data-r4-hit]")] : []
			if (!active || !band || !list || !cards.length) {
				setRun(null)
				setBus(null)
				return
			}
			if (shape === "rail") {
				const first = cards[0]
				const last = cards[cards.length - 1]
				const left = first.offsetLeft + first.offsetWidth / 2
				setRun(null)
				setBus({ left, width: Math.max(0, last.offsetLeft + last.offsetWidth / 2 - left) })
				return
			}
			const mark = band.querySelector<HTMLElement>(`[data-r4-mark="${active}"]`)?.getBoundingClientRect()
			if (!mark) return
			const base = band.getBoundingClientRect()
			const mids = cards.map((card) => {
				const box = card.getBoundingClientRect()
				return box.left + box.width / 2
			})
			const left = Math.min(mark.left, ...mids.map((x) => x - 1))
			const right = Math.max(mark.right, ...mids.map((x) => x + 1))
			setBus(null)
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
		const first = list.querySelector<HTMLElement>("[data-r4-hit]")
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

	return (
		<section
			className="r4-hz"
			aria-labelledby="r4-hz-recs"
			data-r4-hz={some ? (enough ? "enough" : "some") : "empty"}
			data-r4-hz-shape={shape}
			style={activeInk ? ({ "--r4-act": activeInk } as CSSProperties) : undefined}
			{...(active ? { "data-r4-active": active } : {})}
		>
			{/* Without scripts nothing can be loved: no taste, no recommendations. */}
			<noscript>
				<style>{".r4-hz{display:none}"}</style>
			</noscript>

			{/* The band: what you loved, what it says about you, and what keeps it. */}
			<div className="r4-hz-band" role="group" aria-label="Your taste">
				<div ref={bandBox} className="r4-wrap r4-hz-band-in">
					<div className="r4-hz-loved" style={{ "--r4-gn": Math.max(loved.length, LOVED_ENOUGH) - 1 } as CSSProperties}>
						<Fan loved={loved} lit={null} flight="panel" flat places={LOVED_ENOUGH} onRemove={onRemove} />
						{/* The band's one heart. */}
						{some ? <HeartIcon aria-hidden className="r4-hz-heart" /> : null}
					</div>

					{!some ? (
						<p className="r4-hz-empty" data-r4-hz-empty="">
							Tap a poster you loved and your taste takes shape here.
						</p>
					) : segments.length ? (
						<>
							<p className="sr-only" aria-live="polite">
								{said}
							</p>
							<ul
								ref={traitsBox}
								className="r4-hz-traits"
								aria-label="Your taste. A word shows its recommendations"
								style={{ "--r4-tn": segments.length } as CSSProperties}
								data-r4-tn={segments.length}
								data-r4-size={sizeOf(segments.map((seg) => seg.word))}
								{...(taste.reading ? { "data-r4-reading": "" } : {})}
								onPointerLeave={(event) => {
									if (event.pointerType === "mouse") setHover(null)
								}}
							>
								{segments.map((seg) => (
									<li
										key={seg.key}
										className="r4-hz-trait"
										style={{ "--r4-ink": seg.ink } as CSSProperties}
										{...(active === seg.key ? { "data-r4-on": "" } : {})}
									>
										<button
											type="button"
											className="r4-hz-say"
											aria-pressed={pinned === seg.key}
											data-r4-trait={seg.key}
											onPointerEnter={(event) => {
												if (event.pointerType === "mouse") setHover(seg.key)
											}}
											onFocus={(event) => {
												if (event.currentTarget.matches(":focus-visible")) setHover(seg.key)
											}}
											onBlur={() => setHover((was) => (was === seg.key ? null : was))}
											onClick={() => setPinned((was) => (was === seg.key ? null : seg.key))}
										>
											<span className="r4-hz-pre">{seg.pre || " "}</span>
											<span className="r4-hz-body">
												<b className="r4-hz-word font-display">{seg.word}</b>
												{seg.post ? (
												<>
													{" "}
													<span className="r4-hz-post">{seg.post}</span>
												</>
											) : null}
											</span>
										</button>
										{/* The trait's mark on the horizon. */}
										<i aria-hidden className="r4-hz-mark" data-r4-mark={seg.key} />
									</li>
								))}
							</ul>
						</>
					) : (
						<p className="r4-hz-empty r4-hz-reading">Reading your taste</p>
					)}

					{some ? (
						<div className="r4-hz-end" data-r4-cap={enough ? "band" : "wait"}>
							{enough ? (
								<>
									<div className="r4-hz-keep">
										<p className="r4-hz-keep-title font-display">Keep this taste</p>
										<p className="r4-hz-keep-line">A free account remembers what you love.</p>
									</div>
									<Link
										to="/sign-up"
										discover="none"
										className="r4-light r4-hz-btn"
										aria-label="Keep this taste: create a free account"
										data-r4-cap-btn=""
									>
										Create account
										<span aria-hidden className="r4-cap-arrow">
											→
										</span>
									</Link>
								</>
							) : (
								<p className="r4-hz-wait">{waitLine(loved.length)}</p>
							)}
						</div>
					) : null}

					{/* The line along the horizon (a wide screen), from the trait's mark to its cards. */}
					{run ? (
						<i
							key={active}
							aria-hidden
							className="r4-hz-run"
							style={{ left: run.left, width: run.width, transformOrigin: `${run.from}px 50%` }}
							data-r4-run={active}
						/>
					) : null}
				</div>
			</div>

			{/* Under the horizon: what GoodWatch makes of it. */}
			<div className="r4-hz-cool">
				<div className="r4-wrap r4-hz-cool-in">
					<div className="r4-hz-head">
						<SectionHeading id="r4-hz-recs" className="r4-hz-h">
							Recommended <span>for you</span>
						</SectionHeading>
						{recs.failed ? (
							<button type="button" className="r4-tray-link r4-hz-retry" onClick={recs.retry}>
								Couldn’t read them. Try again
							</button>
						) : null}
					</div>
					<ul
						ref={row}
						className="r4-hz-recs"
						aria-labelledby="r4-hz-recs"
						aria-busy={recs.loading || undefined}
						data-r4-hz-recs={picks.length}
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
									className="r4-hz-rec"
									{...(pick ? { "data-on": "" } : {})}
									{...(hit ? { "data-r4-hit": "" } : {})}
								>
									<i aria-hidden className="r4-hz-drop" />
									<div className="r4-hz-card">
										<i aria-hidden className="r4-hz-ghost" />
										{pick && key ? (
											<div
												key={key}
												className="r4-hz-pick"
												style={{ "--r4-wait": `${delays[i] ?? 0}ms` } as CSSProperties}
												data-r4-hz-pick={key}
											>
												<SparkPoster title={pick.title} sizes={SIZES} maxWidth={GRID_MAX} actions={false} />
											</div>
										) : null}
									</div>
									{/* What the card has of the taste: a thin bar with one place per trait, in the trait's color where
									    the card has it. */}
									<span className="r4-hz-bar" aria-hidden data-r4-bar={pick ? (own?.size ?? 0) : "none"}>
										{pick
											? segments.map((seg) => (
													<i
														key={seg.key}
														style={own?.has(seg.key) ? { background: seg.ink } : undefined}
														{...(own?.has(seg.key) ? { "data-r4-has": "" } : {})}
														{...(seg.key === active ? { "data-r4-on": "" } : {})}
													/>
												))
											: null}
									</span>
								</li>
							)
						})}
						{/* Stacked: the line over the rail's cards that have the trait. */}
						{bus ? (
							<li
								key={`bus-${active}`}
								aria-hidden
								role="presentation"
								className="r4-hz-bus"
								style={{ left: bus.left, width: bus.width }}
								data-r4-bus={active}
							/>
						) : null}
					</ul>
				</div>
			</div>
		</section>
	)
}
