// A phone's recommendations, in the dock's sheet and in the page's own section, so the two speak one language: small
// posters with the thin trait bar under each, four across in two rows, without sideways scrolling. More than eight:
// the place's two pills page to the next eight (`page`, the caller's usePages), and the new cards come up in the same
// places.
// A trait that is pointed at (a tap on its word): its line runs from its mark along to the gutter, down the gutter
// and over both rows to its cards, which rise on a short drop each (wire.ts). No card is dimmed.
import { type CSSProperties, type RefObject, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { type TitleRef, titleRef } from "~/domain/start-roll/roll"
import { RollPoster } from "~/ui/start/roll/RollPoster"
import { useLayout } from "~/ui/start/roll/browser"
import type { SizeRule } from "~/utils/tmdb-image"
import { type BarTrait, TraitBar } from "./TraitBar"
import type { Ranked, Recommendation } from "./ranked"
import { type Wire, wireOf } from "./wire"

/** The grid's page: four across, two rows. */
export const SMALL_PAGE = 8
/** ms between two recommendations coming up, left to right, and the most that wait their turn. */
const STAGGER_MS = 45
const STAGGER_MOST = 8
/** A small poster's drawn width, for the image file choice. */
const SIZES: SizeRule[] = [[null, "92px"]]
/** px from a row's top edge up to its bus (taste.css `--roll-small-air` leaves the room). */
const BUS_UP = 9

export function SmallRecommendations({
	recommendations,
	page,
	traits,
	had,
	active,
	busy,
	drawn = true,
	base,
	labelledBy,
}: {
	/** Every recommendation that was read, the sharpest first. */
	recommendations: Ranked
	/** The page on show (usePages). */
	page: number
	/** The taste's traits, in the sentence's order: a card's bar has a place for each. */
	traits: readonly BarTrait[]
	/** Which of the traits each recommendation has itself. */
	had: ReadonlyMap<TitleRef, ReadonlySet<string>>
	/** The trait that is pointed at. */
	active: string | null
	/** A loved title's recommendations are on their way. */
	busy: boolean
	/** The sheet draws its cards while it is risen only. */
	drawn?: boolean
	/** The positioned box the wire's run and riser are drawn in (it holds the traits' marks). */
	base: RefObject<HTMLElement | null>
	labelledBy: string
}) {
	const root = useRef<HTMLDivElement>(null)
	const list = useRef<HTMLUListElement>(null)
	const shown = useMemo<(Recommendation | undefined)[]>(
		() => Array.from({ length: SMALL_PAGE }, (_, i) => recommendations[page * SMALL_PAGE + i]),
		[recommendations, page],
	)
	const hitOf = (rec: Recommendation | undefined) =>
		!!rec && !!active && !!had.get(titleRef(rec.title))?.has(active)
	const shownKey = shown.map((rec) => (rec ? titleRef(rec.title) : "-")).join(",")
	const hitKey = shown.map((rec) => (hitOf(rec) ? "x" : ".")).join("")

	// Which cards are new with this change: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	let turn = 0
	const waits = new Map<string, number>()
	for (const rec of shown) {
		if (!rec) continue
		const ref = titleRef(rec.title)
		waits.set(ref, before.current.has(ref) ? 0 : Math.min(turn++, STAGGER_MOST) * STAGGER_MS)
	}
	useEffect(() => {
		before.current = new Set(drawn ? shownKey.split(",").filter((ref) => ref !== "-") : [])
	}, [shownKey, drawn])

	// The wire from the pointed trait's mark to its cards; measured again when what the grid shows changes.
	const [wire, setWire] = useState<Wire | null>(null)
	useLayout(() => {
		const read = () => {
			const box = root.current
			const frame = base.current
			const mark =
				active && drawn ? frame?.querySelector<HTMLElement>(`[data-start-mark="${active}"]`) : null
			// Not on show (a wide screen has its own row): no wire.
			if (!box || !frame || !mark || !list.current || !box.offsetParent) return setWire(null)
			setWire(wireOf(frame, mark, list.current, BUS_UP))
		}
		read()
		if (!active) return
		window.addEventListener("resize", read)
		return () => window.removeEventListener("resize", read)
	}, [active, drawn, base, shownKey, hitKey])

	return (
		<div ref={root} className="taste-small" {...(active ? { "data-start-active": active } : {})}>
			<ul
				ref={list}
				className="taste-small-list"
				aria-labelledby={labelledBy}
				aria-busy={busy || undefined}
			>
				{shown.map((rec, at) => {
					const ref = rec ? titleRef(rec.title) : null
					return (
						// A card that stays keeps its element whatever its place, so only a new card comes up.
						<li
							key={ref ?? `place-${at}`}
							className="taste-small-item"
							{...(rec ? { "data-on": "" } : {})}
							{...(hitOf(rec) ? { "data-start-hit": "" } : {})}
						>
							<i aria-hidden className="taste-small-drop" />
							<div className="taste-small-card">
								<i aria-hidden className="taste-small-ghost" />
								{rec && ref && drawn ? (
									<div
										key={ref}
										className="taste-small-pick"
										style={{ "--roll-wait": `${waits.get(ref) ?? 0}ms` } as CSSProperties}
										data-start-recommended={ref}
									>
										<RollPoster title={rec.title} sizes={SIZES} actions={false} />
									</div>
								) : null}
							</div>
							<TraitBar
								className="taste-small-bar"
								traits={traits}
								own={ref ? had.get(ref) : undefined}
								active={active}
								empty={!rec}
							/>
						</li>
					)
				})}
				{wire?.buses.map((bus) => (
					<li
						key={`bus-${active}-${bus.top}`}
						aria-hidden
						role="presentation"
						className="taste-small-bus"
						style={{ left: bus.left, top: bus.top, width: bus.width }}
					/>
				))}
			</ul>
			{/* The wire from the trait's mark, along its line and down the gutter, to the cards' rows. */}
			{wire && base.current
				? createPortal(
						<>
							<i
								key={`run-${active}`}
								aria-hidden
								className="taste-wire taste-wire-run"
								style={{ left: wire.run.left, top: wire.run.top, width: wire.run.width }}
							/>
							<i
								key={`riser-${active}`}
								aria-hidden
								className="taste-wire taste-wire-riser"
								style={{
									left: wire.riser.left,
									top: wire.riser.top,
									height: wire.riser.height,
								}}
							/>
						</>,
						base.current,
					)
				: null}
		</div>
	)
}
