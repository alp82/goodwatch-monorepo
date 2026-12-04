// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant w, "Because you loved": the picks panel.
// One panel right under a guest's results, "Your picks so far", organised as three lanes: one per loved title.
// - Empty, a lane is a dashed place for the loved title at its left and a row of dashed places for picks beside it
//   (the look of round 4's "This or that" panel). The first free lane says what fills it: "Because you loved …".
// - A tap on a poster above fills the first free lane: the loved title stands small at the lane's left, with its
//   name and a remove button, and that title's own picks come into the places one after another, each with the
//   site's match pill and, under it, the qualities it shares with the loved title.
// - Three lanes are the most. A fourth loved title takes the lane of the one loved longest ago; the line under the
//   heading says so and offers the earlier one back.
// - At the foot, in a room kept from the start: three hearts for the lanes, then today's sign-up nudge
//   (ui/start/spotlight/ForYouPanel's `.fy-save`) once all three are taken. Outline button: the dice is the page's
//   one amber fill.
// Every height is fixed (w.css): a lane is as tall empty as full, so filling, removing and rolling move nothing. On a
// phone a lane is a rail to swipe, with its loved title pinned at the left.
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react"
import { MatchBadge, type RecTitle, SparkPoster, recKey } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { reasonLabel } from "~/ui/title-card/ReasonChips"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { type Handover, LANES, type Lanes, type Loved, shortTitle } from "./loved"
import { PICK_SIZES, reducedMotion } from "./model"
import type { LaneState, Picks } from "./usePicks"

// ---------------------------------------------------------------------------------------------------------
// One place of a lane

function Card({ title, old, onGone }: { title: RecTitle; old?: boolean; onGone?: () => void }) {
	// What stands under a pick: the one or two qualities it shares most with the loved title. The second only shows
	// where the line holds both whole (w.css `.w-why`).
	const why = old ? [] : title.reasons.slice(0, 2).map(reasonLabel)
	return (
		<div
			className={old ? "w-pick w-pick-old" : "w-pick w-pick-in"}
			{...(old ? { inert: "", "aria-hidden": true } : {})}
			onAnimationEnd={old ? (event) => event.target === event.currentTarget && onGone?.() : undefined}
		>
			{/* The pill is laid over the card, so the card is the same element whatever it carries. */}
			<div className="w-pick-card">
				<SparkPoster title={title} sizes={PICK_SIZES} maxWidth={200} />
				<MatchBadge match={title.match} reasons={title.reasons} />
			</div>
			<p className="w-why" title={old ? undefined : title.reasons.map(reasonLabel).join(", ")}>
				{why.map((label) => (
					<span key={label}>{label}</span>
				))}
			</p>
		</div>
	)
}

/**
 * A place shows one pick over its dashed outline. When its pick changes, the new card comes up over the old one,
 * which stays whole under it until the new one is in (w.css `w-pick-in`, `w-pick-old`: transform and opacity), so a
 * place that had a pick is never empty between two. A pick that stays is never drawn again.
 */
function Place({ slot, index }: { slot: RecTitle | null; index: number }) {
	const [shown, setShown] = useState<{ slot: RecTitle | null; old: RecTitle | null }>({ slot, old: null })
	// A new pick for this place (set while rendering, so no frame shows it at rest before it comes in).
	if (shown.slot !== slot) setShown({ slot, old: shown.slot })
	const old = shown.slot === slot ? shown.old : shown.slot
	const gone = useCallback(() => setShown((was) => (was.old ? { ...was, old: null } : was)), [])
	// Should the animation's end never come (a tab in the background), the old card still goes.
	useEffect(() => {
		if (!shown.old) return
		const timer = window.setTimeout(gone, 1200)
		return () => window.clearTimeout(timer)
	}, [shown.old, gone])
	return (
		<li
			className="w-place"
			style={{ "--i": index } as CSSProperties}
			data-w-pick={slot ? recKey(slot) : ""}
			{...(slot ? { "data-has": "" } : {})}
		>
			<div className="w-ghost" aria-hidden>
				<i />
			</div>
			{old ? <Card key={recKey(old)} title={old} old onGone={gone} /> : null}
			{slot ? <Card key={recKey(slot)} title={slot} /> : null}
		</li>
	)
}

// ---------------------------------------------------------------------------------------------------------
// One lane

function LaneRow({
	index,
	lane,
	row,
	state,
	next,
	swapped,
	onRemove,
	onRetry,
}: {
	index: number
	lane: Loved | null
	row: Picks["rows"][number]
	state: LaneState
	/** The first free lane: it says what fills it. */
	next: boolean
	/** A fourth loved title just took this lane. */
	swapped: boolean
	onRemove: () => void
	onRetry: () => void
}) {
	const title = lane?.title ?? null
	const name = title ? shortTitle(title.title, 44) : ""
	return (
		<li
			className="w-lane"
			data-w-lane={index}
			data-state={state}
			aria-busy={state === "loading" || undefined}
			{...(next ? { "data-next": "" } : {})}
			{...(swapped ? { "data-swapped": "" } : {})}
		>
			<div className="w-lane-loved">
				<div className="w-loved-ghost" aria-hidden>
					<HeartOutline />
				</div>
				{title ? (
					<div key={recKey(title)} className="w-loved" data-w-loved={recKey(title)}>
						{title.poster_path ? (
							<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
						) : (
							<span className="w-loved-blank" />
						)}
						<button
							type="button"
							className="w-loved-x"
							aria-label={`Remove ${title.title}`}
							title={`Remove ${title.title}`}
							data-w-remove={recKey(title)}
							onClick={onRemove}
						>
							<XMarkIcon aria-hidden />
						</button>
					</div>
				) : null}
			</div>
			<p className="w-lane-label">
				{title ? (
					<span key={recKey(title)} className="w-lane-label-in">
						<span className="w-lane-because">Because you loved </span>
						<Link to={title.href} discover="none" prefetch="none" className="w-lane-name" title={title.title}>
							{name}
						</Link>
					</span>
				) : next ? (
					<span className="w-lane-because w-lane-wait">
						Because you loved <i aria-hidden className="w-lane-blank" />
					</span>
				) : null}
			</p>
			{state === "failed" || state === "none" ? (
				<div className="w-lane-say">
					{state === "failed" ? (
						<>
							<p>Couldn't load the picks for this one.</p>
							<button type="button" className={primaryButtonClass("outline", "w-lane-again")} onClick={onRetry}>
								Try again
							</button>
						</>
					) : (
						<p>Nothing close enough to {name} yet. Try another title.</p>
					)}
				</div>
			) : (
				<ul className="w-lane-picks" aria-label={title ? `Picks because you loved ${title.title}` : undefined}>
					{row.slots.map((slot, i) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: the places are fixed; their picks change
						<Place key={i} slot={slot} index={i} />
					))}
				</ul>
			)}
		</li>
	)
}

// ---------------------------------------------------------------------------------------------------------
// The panel

const COUNT = ["None", "One", "Two", "Three"]

/** The line under the heading: what to do, then what the lanes are. A phone gets the short one. */
function lineOf(taken: number): { wide: string; narrow: string } {
	if (taken === 0)
		return {
			wide: "Loved one of the titles above? Tap it, and its picks land here in a row of their own.",
			narrow: "Loved one of the titles above? Tap it, and its picks land here.",
		}
	if (taken < LANES)
		return {
			wide: "One row for each title you loved. The amber number says how well a pick fits you.",
			narrow: "One row for each title you loved. The amber number is the fit.",
		}
	return {
		wide: "One row for each title you loved. Love another, and it takes the place of the oldest.",
		narrow: "One row for each title you loved. A new one replaces the oldest.",
	}
}

export function LanesPanel({
	lanes,
	picks,
	handover,
	onRemove,
	onUndo,
}: {
	lanes: Lanes
	picks: Picks
	/** A fourth loved title took a lane a moment ago. */
	handover: Handover | null
	onRemove: (lane: number) => void
	onUndo: () => void
}) {
	const taken = lanes.filter(Boolean).length
	const free = lanes.findIndex((lane) => !lane)
	const line = lineOf(taken)

	// A new loved title leads its rail: a phone's lane goes back to its start for it.
	const box = useRef<HTMLOListElement>(null)
	const keys = lanes.map((lane) => (lane ? recKey(lane.title) : "")).join(",")
	const before = useRef(keys)
	useEffect(() => {
		const was = before.current.split(",")
		before.current = keys
		keys.split(",").forEach((key, i) => {
			if (!key || key === was[i]) return
			const rail = box.current?.querySelector<HTMLElement>(`[data-w-lane="${i}"] .w-lane-picks`)
			if (rail && rail.scrollLeft > 0) rail.scrollTo({ left: 0, behavior: reducedMotion() ? "auto" : "smooth" })
		})
	}, [keys])

	return (
		<section className="w-wrap w-picks" aria-labelledby="w-picks-title" data-w-panel="">
			<div className="w-panel">
				<div className="w-panel-head">
					<h2 id="w-picks-title" className="w-panel-title">
						Your picks so far
					</h2>
					<p className="w-panel-line" aria-live="polite" data-w-line="">
						{handover ? (
							<span key={`${recKey(handover.came)}>${recKey(handover.gone.title)}`} className="w-handover">
								<span>
									<b>{shortTitle(handover.came.title)}</b>
									<span className="w-wide"> took the row of </span>
									<span className="w-narrow"> replaced </span>
									<b>{shortTitle(handover.gone.title.title)}</b>
									<span className="w-wide">, the one you loved first</span>.
								</span>{" "}
								<button type="button" className="w-undo" data-w-undo="" onClick={onUndo}>
									Undo
								</button>
							</span>
						) : (
							<span key={taken === 0 ? "none" : taken < LANES ? "some" : "all"} className="w-panel-say">
								<span className="w-wide">{line.wide}</span>
								<span className="w-narrow">{line.narrow}</span>
							</span>
						)}
					</p>
				</div>

				<ol ref={box} className="w-lanes" aria-label="A row of picks for each title you loved">
					{lanes.map((lane, i) => (
						<LaneRow
							// biome-ignore lint/suspicious/noArrayIndexKey: the lanes are places
							key={i}
							index={i}
							lane={lane}
							row={picks.rows[i]}
							state={picks.states[i]}
							next={i === free}
							swapped={handover?.lane === i}
							onRemove={() => onRemove(i)}
							onRetry={picks.retry}
						/>
					))}
				</ol>

				<div className="w-panel-foot" data-w-foot={taken >= LANES ? "nudge" : "count"}>
					{taken >= LANES ? (
						<Link to="/sign-up" discover="none" className="fy-save w-nudge" data-w-nudge="">
							<div>
								<h3>Make these recommendations yours</h3>
								<p>Save your taste and the titles you loved.</p>
							</div>
							<span className={primaryButtonClass("outline", "w-nudge-cta")}>
								Create an account <span aria-hidden>→</span>
							</span>
						</Link>
					) : (
						<div className="w-count">
							<span className="tap-hearts" aria-hidden>
								{lanes.map((lane, i) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: one heart per lane
									<HeartIcon key={i} className="tap-heart" {...(lane ? { "data-on": "" } : {})} />
								))}
							</span>
							<p>
								<b>{taken === 0 ? "Loved none yet" : `${COUNT[taken]} loved`}</b>
								<span>
									{taken === 0
										? "Up to three get a row each. No account needed."
										: taken === 1
											? "Two more rows are free. No account needed."
											: "One more row is free. No account needed."}
								</span>
							</p>
						</div>
					)}
				</div>
			</div>
		</section>
	)
}
