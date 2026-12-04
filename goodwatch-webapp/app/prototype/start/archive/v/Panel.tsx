// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v, "One screen": the answer.
// "Your picks so far", right under the results with only a seam between them, in the look of variant q's panel: the
// heading, one line, and ONE row of dashed places with the results' own width and columns, so a place stands under
// every poster above. It fills from the first loved title (usePicks.ts) and changes in place after that: a pick that
// holds stays where it is, a new one comes down into its place while the one it replaces fades.
// - What was loved stands in the heading's row as small posters ("Because you loved"); a tap takes one back. With a
//   pointer on one, the picks it brought show a ring.
// - The foot has a fixed height: the way on for someone who knows none of the titles, and from three loved titles
//   today's sign-up nudge (the start page's own `.fy-save`, with an outline button: the dice is the one amber fill).
// `PicksBar` is the same picks as a slim bar at the screen's foot, for while the list above is open and the panel is
// out of sight.
import { ChevronDownIcon, HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, type MutableRefObject, useEffect, useState } from "react"
import { MatchBadge, type RecKey, SparkPoster, recKey } from "~/prototype/start/kit"
import { primaryButtonClass } from "~/ui/button/PrimaryButton"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { Die } from "./Dice"
import { RAIL_MAX_WIDTH, RAIL_SIZES } from "./model"
import type { Pick } from "./picks"
import { NUDGE_FROM, type Taste } from "./taste"
import type { Picks } from "./usePicks"

/** ms between the places of one answer. */
const STAGGER = 55
const OUT = 300

const wait = (ms: number) => ({ "--v-wait": `${Math.round(ms)}ms` }) as CSSProperties

function Card({ pick }: { pick: Pick }) {
	// The pill lies over the card (the kit's poster would mount again if it were handed the match).
	return (
		<>
			<SparkPoster title={pick.title} sizes={RAIL_SIZES} maxWidth={RAIL_MAX_WIDTH} />
			<MatchBadge match={pick.title.match} reasons={pick.title.reasons} />
		</>
	)
}

/**
 * One place. Its dashed outline is always there; a pick comes down into it, and the pick it replaces fades over it.
 * `landAt`: when the loved poster's copy lands (index.tsx); a pick that is ready sooner waits for it.
 */
function Slot({
	pick,
	index,
	hot,
	landAt,
}: {
	pick: Pick | null
	index: number
	/** The loved title a pointer is on: its picks show a ring. */
	hot: RecKey | null
	landAt: MutableRefObject<number>
}) {
	const [state, setState] = useState<{ pick: Pick | null; leaving: Pick | null; delay: number }>({
		pick,
		leaving: null,
		delay: 0,
	})
	const key = pick ? recKey(pick.title) : null
	const shownKey = state.pick ? recKey(state.pick.title) : null
	if (key !== shownKey) {
		const now = typeof performance === "undefined" ? 0 : performance.now()
		setState({ pick, leaving: state.pick, delay: Math.max(0, landAt.current - now) + index * STAGGER })
	}
	const leaving = state.leaving
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(
			() => setState((was) => (was.leaving === leaving ? { ...was, leaving: null } : was)),
			state.delay + OUT + 60,
		)
		return () => window.clearTimeout(timer)
	}, [leaving, state.delay])

	return (
		<li
			className="v-slot"
			data-v-place={index}
			{...(pick ? { "data-v-pick": key } : {})}
			{...(pick && hot === pick.from ? { "data-hot": "" } : {})}
		>
			<i aria-hidden className="v-slot-ghost" />
			{leaving && (
				<div key={`out:${recKey(leaving.title)}`} className="v-pick v-pick-out" aria-hidden style={wait(state.delay)}>
					<Card pick={leaving} />
				</div>
			)}
			{pick && (
				<div key={key} className="v-pick" style={wait(state.delay)}>
					<Card pick={pick} />
				</div>
			)}
		</li>
	)
}

export function Panel({
	taste,
	picks,
	fresh,
	landAt,
	busy,
	onRoll,
}: {
	taste: Taste
	picks: Picks
	/**
	 * The title loved by the last tap, for a moment: its small poster shows once the copy has landed, and the picks
	 * take no press meanwhile (the page may be moving under the pointer that just tapped a poster above).
	 */
	fresh: RecKey | null
	landAt: MutableRefObject<number>
	/** A roll is on its way. */
	busy: boolean
	onRoll: () => void
}) {
	const [hot, setHot] = useState<RecKey | null>(null)
	const loved = taste.loved
	const count = loved.length
	// A loved title that is gone takes its ring with it.
	const hotNow = hot && taste.keys.includes(hot) ? hot : null

	return (
		<section
			className="v-panel"
			aria-labelledby="v-panel-title"
			data-v-panel
			data-v-loved={count}
			{...(fresh ? { "data-v-landing": "" } : {})}
		>
			<i aria-hidden className="v-seam" data-v-seam />
			<div className="v-panel-head">
				<h2 id="v-panel-title" className="v-panel-title">
					Your picks so far
				</h2>
				{count === 0 ? (
					<p className="v-panel-line">
						Every one you tap tells GoodWatch a little more about your taste. Your first picks land here.
					</p>
				) : (
					<div className="v-because">
						<span>
							{picks.failed
								? "Couldn’t read your picks just now."
								: picks.count === 0 && !picks.loading
									? "Nothing close to these yet. Tap another you loved"
									: "Because you loved"}
						</span>
						{picks.failed && (
							<button type="button" className="v-say-act" onClick={picks.retry}>
								Try again
							</button>
						)}
						<ul className="v-stack" aria-label="The ones you loved">
							{loved.map((title) => {
								const key = recKey(title)
								return (
									<li
										key={key}
										{...(fresh === key ? { "data-new": "" } : {})}
										onPointerEnter={(event) => {
											if (event.pointerType === "mouse") setHot(key)
										}}
										onPointerLeave={() => setHot((was) => (was === key ? null : was))}
									>
										<button
											type="button"
											className="v-chip"
											data-v-chip={key}
											aria-label={`${title.title}: take it back`}
											title={`${title.title}. Tap to take it back`}
											onFocus={() => setHot(key)}
											onBlur={() => setHot((was) => (was === key ? null : was))}
											onClick={() => taste.remove(title)}
										>
											{title.poster_path && (
												<img
													src={tmdbImageUrl(title.poster_path, "w92")}
													alt=""
													width={26}
													height={39}
													decoding="async"
												/>
											)}
											<span className="v-chip-x" aria-hidden>
												<XMarkIcon />
											</span>
										</button>
									</li>
								)
							})}
						</ul>
					</div>
				)}
			</div>

			<ul
				className="v-slots"
				aria-label="Your picks so far"
				aria-busy={picks.loading || undefined}
				data-v-picks={picks.count}
				{...(picks.loading && picks.count === 0 ? { "data-wait": "" } : {})}
			>
				{picks.slots.map((pick, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: the places are fixed; what stands in them changes
					<Slot key={i} pick={pick} index={i} hot={hotNow} landAt={landAt} />
				))}
			</ul>

			<div className="v-panel-foot">
				{count >= NUDGE_FROM ? (
					<Link key="nudge" to="/sign-up" discover="none" className="fy-save v-nudge" data-v-nudge>
						<div>
							<h3>Make these recommendations yours</h3>
							<p>An account keeps what you loved and sorts every page of GoodWatch for you.</p>
						</div>
						<span className={primaryButtonClass("outline", "v-nudge-cta")}>
							Create an account <span aria-hidden>→</span>
						</span>
					</Link>
				) : (
					<p key="say" className="v-foot-say">
						<span>
							{count === 0
								? "Haven’t seen any of these?"
								: "What you loved stays with you while you roll."}
						</span>
						<button type="button" className="v-say-act" data-v-foot-roll aria-busy={busy || undefined} onClick={onRoll}>
							<Die face={5} className="v-say-die" />
							{count === 0 ? "Roll another list" : "Roll for more to tap"}
						</button>
					</p>
				)}
			</div>
		</section>
	)
}

/**
 * The picks as a slim bar at the screen's foot: there while the list above is open and the panel is out of sight,
 * so a tap deep in a long list still visibly lands. A press goes to the panel.
 */
export function PicksBar({ on, picks, onGo }: { on: boolean; picks: Picks; onGo: () => void }) {
	return (
		<div className="v-dock" aria-hidden={!on} {...(on ? { "data-on": "" } : {})}>
			<div className="v-wrap">
				<button
					type="button"
					className="v-dock-in"
					data-v-dock
					tabIndex={on ? undefined : -1}
					aria-label={
						picks.count ? `Your picks so far: ${picks.count}. Go to them` : "Your picks land here. Go there"
					}
					onClick={onGo}
				>
					<span className="v-dock-heart" data-v-land>
						<HeartIcon aria-hidden />
					</span>
					<span className="v-dock-title">
						{picks.count ? "Your picks so far" : "Your picks land here"}
						{picks.count > 0 && <span className="v-dock-count"> · {picks.count}</span>}
					</span>
					<span className="v-dock-picks" aria-hidden>
						{picks.slots.map((pick, i) =>
							pick?.title.poster_path ? (
								<img
									key={recKey(pick.title)}
									src={tmdbImageUrl(pick.title.poster_path, "w92")}
									alt=""
									width={24}
									height={36}
									decoding="async"
									style={wait(i * 40)}
								/>
							) : (
								// biome-ignore lint/suspicious/noArrayIndexKey: identical empty places
								<i key={`empty-${i}`} />
							),
						)}
					</span>
					<span className="v-dock-go">
						<span>See them</span>
						<ChevronDownIcon aria-hidden />
					</span>
				</button>
			</div>
		</div>
	)
}
