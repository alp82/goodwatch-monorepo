// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant x, "The tray": the picks panel (variant u's).
// Variant q's "Your picks so far" (the heading, one line, dashed empty places), standing right under a guest's
// results in the results' own columns, so a pick lines up under the posters that brought it:
// - empty at first: the line says what will happen, the places wait as outlines;
// - from the first loved title the places fill from the left, one after another; the line turns into "Because you
//   loved ..." and the loved titles stand beside it as small posters, each a button that takes it back;
// - a pick that stays stays in its place; one that is replaced fades out under the one that comes;
// - the foot counts to three loved, then holds today's sign-up nudge (ui/start/spotlight/ForYouPanel.tsx `fy-save`,
//   its button as an outline: the dice is the page's one amber fill).
// Nothing here changes the panel's height (x.css: the head, the places and the foot have theirs from the start).
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, useEffect, useRef, useState } from "react"
import { SparkPoster, type SparkTitle, recKey } from "~/prototype/start/kit"
import "~/ui/start/spotlight/for-you-accordion.css"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { LOVED_ENOUGH, shortTitle } from "./loved"
import { GRID_MAX, GUEST_LAYOUT, PICKS_MOST } from "./model"
import type { Pick } from "./picks"
import type { Picks } from "./usePicks"

/** ms between two places filling, left to right. */
const STAGGER = 70
/** How long a replaced pick takes to fade out under the new one (x.css `x-pick-out`). */
const LEAVE_MS = 320

const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

type Shown = { pick: Pick | null; delay: number }

/**
 * One place. The outline stands while it is empty; a pick comes up in it (`delay`: its turn in the row), and the
 * pick it replaces stays under it for a moment, fading.
 */
function Place({
	pick,
	delay,
	why,
}: {
	pick: Pick | null
	/** ms before a new pick starts to come up. */
	delay: number
	/** The loved title a pick is close to, said under it (null: not said). */
	why: string | null
}) {
	// The delay is the one of the moment the pick came: a later render must not move a finished animation.
	const [shown, setShown] = useState<Shown>({ pick, delay })
	const [leaving, setLeaving] = useState<Pick | null>(null)
	const key = pick ? recKey(pick.title) : null
	const shownKey = shown.pick ? recKey(shown.pick.title) : null
	if (key !== shownKey) {
		setLeaving(shown.pick)
		setShown({ pick, delay })
	}
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(() => setLeaving(null), LEAVE_MS)
		return () => window.clearTimeout(timer)
	}, [leaving])
	const now = key === shownKey ? shown : { pick, delay }
	return (
		<li className="x-place" {...(now.pick ? { "data-on": "" } : {})} data-x-pick={key ?? undefined}>
			<i aria-hidden className="x-place-ghost" />
			{leaving && (
				// The same card again, so its picture is the one already on screen.
				<div key={`gone-${recKey(leaving.title)}`} aria-hidden className="x-pick x-pick-gone">
					<SparkPoster
						title={leaving.title}
						sizes={GUEST_LAYOUT.sizes}
						maxWidth={GRID_MAX}
						actions={false}
						match={leaving.title.match}
						matchReasons={leaving.title.reasons}
					/>
				</div>
			)}
			{now.pick && (
				<div key={key} className="x-pick" style={{ "--x-wait": `${now.delay}ms` } as CSSProperties}>
					<SparkPoster
						title={now.pick.title}
						sizes={GUEST_LAYOUT.sizes}
						maxWidth={GRID_MAX}
						match={now.pick.title.match}
						matchReasons={now.pick.title.reasons}
					/>
					<span className="x-pick-why" title={why ? `Close to ${why}, which you loved` : undefined}>
						{why ? (
							<>
								Close to <b>{why}</b>
							</>
						) : null}
					</span>
				</div>
			)}
		</li>
	)
}

/** The foot: the count to three, then the nudge. One height either way. */
function Foot({ count, picks }: { count: number; picks: Picks }) {
	if (picks.failed)
		return (
			<p className="x-foot-line" data-x-foot="failed">
				Couldn’t read your picks just now.
				<button type="button" className="x-foot-retry" onClick={picks.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH)
		return (
			<Link to="/sign-up" discover="none" className="fy-save x-save" data-x-foot="nudge">
				<div>
					<h3>
						<span className="x-save-long">Make these recommendations yours</span>
						<span className="x-save-short">Keep these picks</span>
					</h3>
					<p>Save your taste and keep these picks.</p>
				</div>
				<span className="x-save-cta">
					Create an account <span aria-hidden>→</span>
				</span>
			</Link>
		)
	const left = LOVED_ENOUGH - count
	return (
		<p className="x-foot-line" data-x-foot="count">
			<span className="x-hearts" aria-hidden>
				{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
					// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
					i < count ? <HeartIcon key={i} data-on="" /> : <HeartOutline key={i} />,
				)}
			</span>
			<span>
				{count === 0
					? "Three you loved make a good start."
					: `${left === 1 ? "One more makes" : "Two more make"} a good start.`}
			</span>
		</p>
	)
}

export function PicksPanel({
	loved,
	picks,
	count,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	picks: Picks
	/** How many places stand at this width; null until the browser says (x.css then shows what fits). */
	count: number | null
	onRemove: (title: SparkTitle) => void
}) {
	const places = count ?? PICKS_MOST
	const slots = Array.from({ length: places }, (_, i) => picks.slots[i] ?? null)
	// Which picks are new with this change, from the left: they come up one after another.
	const before = useRef<ReadonlySet<string>>(new Set())
	const keys = slots.map((slot) => (slot ? recKey(slot.title) : ""))
	const order = keys.join(",")
	let turn = 0
	const delays = keys.map((key) => (key && !before.current.has(key) ? turn++ * STAGGER : 0))
	useEffect(() => {
		before.current = new Set(order.split(",").filter(Boolean))
	}, [order])

	const names = new Map(loved.map((title) => [recKey(title), shortTitle(title.title)]))
	const several = loved.length > 1
	const filled = slots.filter(Boolean).length

	return (
		<section
			id="x-picks"
			className="x-wrap x-picks"
			aria-labelledby="x-picks-title"
			data-x-panel={loved.length ? "loved" : "empty"}
		>
			{/* The tray (Tray.tsx) stands for this box while it is under the screen's foot, and hands over to it. */}
			<div className="x-panel" data-x-panel-box>
				<div className="x-panel-head">
					<h2 id="x-picks-title" className="x-panel-title" tabIndex={-1}>
						Your picks so far
					</h2>
					{loved.length === 0 ? (
						<p className="x-panel-line" data-x-line="empty">
							Every title you love tells GoodWatch a little more about your taste. Your first picks land here.
						</p>
					) : (
						<p className="x-panel-line" data-x-line="loved">
							Because you loved <b>{joinNames(loved.map((title) => shortTitle(title.title)))}</b>
						</p>
					)}
					<ul className="x-loved" aria-label="Titles you loved">
						{loved.map((title) => (
							<li key={recKey(title)}>
								<button
									type="button"
									className="x-loved-one"
									aria-label={`${title.title}: take it back`}
									title={`Take back ${title.title}`}
									data-x-loved={recKey(title)}
									onClick={() => onRemove(title)}
								>
									<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
									<span aria-hidden className="x-loved-x">
										<XMarkIcon />
									</span>
								</button>
							</li>
						))}
					</ul>
				</div>
				<ul
					className="x-places"
					aria-label="Your picks so far"
					aria-busy={picks.loading || undefined}
					data-x-picks={filled}
					{...(count === null ? { "data-x-base": "" } : {})}
				>
					{slots.map((slot, i) => (
						<Place
							// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
							key={i}
							pick={slot}
							delay={delays[i]}
							why={slot && several ? (names.get(slot.from) ?? null) : null}
						/>
					))}
				</ul>
				<div id="x-picks-foot" className="x-panel-foot" aria-live="polite">
					<Foot count={loved.length} picks={picks} />
				</div>
			</div>
		</section>
	)
}
