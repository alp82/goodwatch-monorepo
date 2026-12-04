// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y2, "Different shapes": the panel under a guest's
// results. What the visitor chose and what GoodWatch recommends are two kinds of object, so nobody has to read to
// tell them apart:
// - "You loved" (the band on top): the posters they tapped, small and upright, each with its heart (a tap takes it
//   back), and beside them the read of what they share, large (variant y's read, taste.ts, kept as it was). Under
//   each small poster stand the read's colors it has itself, so the posters, the sentence and the cards speak in
//   the same colors;
// - "Recommended for you" (under it): wide cards around a still of the title (Wide.tsx). Four in a row on a wide
//   screen, three from 1024 px, a rail below (a phone shows one and the start of the next).
// Empty, the band holds three dashed upright places and the row dashed film frames, the first with one line.
// A card rises into an empty place, one after another; when the taste sharpens, the new card fades in where the one
// before it fades out. The foot counts to three loved, then holds today's sign-up nudge (its button an outline: the
// dice is the page's one amber fill). Nothing here changes the panel's height (y2.css: every part has its room from
// the start).
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { Fragment, useEffect, useState } from "react"
import { type SparkTitle, recKey } from "~/prototype/start/kit"
import "~/ui/start/spotlight/for-you-accordion.css"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { FACTS } from "./facts"
import { inkOf } from "./hues"
import { LOVED_ENOUGH, shortTitle } from "./loved"
import { PICKS_MOST } from "./model"
import type { Pick, Ranked } from "./picks"
import { asideOf, hasQuality, inOrder, shortOf, textOf } from "./taste"
import type { Picks } from "./usePicks"
import type { Taste } from "./useTaste"
import { type Arrival, WideCard } from "./Wide"

/** ms between two cards rising, left to right. */
const STAGGER = 95
/** How long a card that leaves takes to fade where it stood (y2.css `y2-wide-out`). */
const LEAVE_MS = 460
/** The dashed poster places the band starts with. */
const LOVED_PLACES = 3

/** A place in the row: the card on show, the one fading out under it, and how the one on show came. */
type Slot = { now: Pick | null; was: Pick | null; arrival: Arrival; wait: number }

const EMPTY: Slot = { now: null, was: null, arrival: "rise", wait: 0 }

/**
 * The row as it is drawn. A place keeps its card while the ranking does; a new card for a place that held one
 * fades in over it, and cards for empty places rise in turn.
 */
function useSlots(ranked: Ranked, places: number): Slot[] {
	const [slots, setSlots] = useState<Slot[]>([])
	useEffect(() => {
		setSlots((before) => {
			let turn = 0
			let same = before.length === places
			const next = Array.from({ length: places }, (_, i): Slot => {
				const slot = before[i] ?? EMPTY
				const pick = ranked[i] ?? null
				const had = slot.now
				if (pick === had) return slot
				same = false
				if (pick && had && recKey(pick.title) === recKey(had.title)) return { ...slot, now: pick }
				return { now: pick, was: had, arrival: had ? "fade" : "rise", wait: had || !pick ? 0 : turn++ * STAGGER }
			})
			return same ? before : next
		})
	}, [ranked, places])
	useEffect(() => {
		if (!slots.some((slot) => slot.was)) return
		const timer = window.setTimeout(
			() => setSlots((before) => before.map((slot) => (slot.was ? { ...slot, was: null } : slot))),
			LEAVE_MS,
		)
		return () => window.clearTimeout(timer)
	}, [slots])
	return slots
}

/** The foot: the count to three, then the nudge. One height either way. */
function Foot({ count, picks }: { count: number; picks: Picks }) {
	if (picks.failed)
		return (
			<p className="y2-foot-line" data-y2-foot="failed">
				Couldn’t read your recommendations just now.
				<button type="button" className="y2-foot-retry" onClick={picks.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH)
		return (
			<Link to="/sign-up" discover="none" className="fy-save y2-save" data-y2-foot="nudge">
				<div>
					<h3>
						<span className="y2-save-long">An account keeps this taste</span>
						<span className="y2-save-short">Keep this taste</span>
					</h3>
					<p>Sign up and GoodWatch remembers what you love, and keeps the recommendations coming.</p>
				</div>
				<span className="y2-save-cta">
					Create an account <span aria-hidden>→</span>
				</span>
			</Link>
		)
	const left = LOVED_ENOUGH - count
	return (
		<p className="y2-foot-line" data-y2-foot="count">
			<span className="y2-hearts" aria-hidden>
				{Array.from({ length: LOVED_ENOUGH }, (_, i) =>
					// biome-ignore lint/suspicious/noArrayIndexKey: one heart per loved title
					i < count ? <HeartIcon key={i} data-on="" /> : <HeartOutline key={i} />,
				)}
			</span>
			<span>
				{count === 0
					? "Three you loved make a taste worth keeping."
					: `${left === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`}
			</span>
		</p>
	)
}

/** What stands beside "Recommended for you": where the cards come from, in one line. None while there are none. */
function recsLine(loved: readonly SparkTitle[], taste: Taste, filled: number): string {
	if (!loved.length || !filled) return ""
	if (loved.length === 1) return `Close to ${shortTitle(loved[0].title)}. Each says what it shares with it.`
	if (!taste.learned.keys.length) return "A few close to each title you loved."
	return "The closest to your taste first."
}

export function TastePanel({
	loved,
	taste,
	picks,
	count,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	picks: Picks
	/** How many recommendations stand at this width; null until the browser says (y2.css then shows what fits). */
	count: number | null
	onRemove: (title: SparkTitle) => void
}) {
	const places = count ?? PICKS_MOST
	const slots = useSlots(picks.ranked, places)
	const filled = picks.ranked.length
	const names = new Map(loved.map((title) => [recKey(title), shortTitle(title.title)]))
	const learned = taste.learned.keys
	const said = inOrder(learned)
	const read = textOf(taste.read)
	const aside = asideOf(taste.learned)
	const lovedPlaces = Math.max(LOVED_PLACES, loved.length)
	const one = loved.length === 1
	const line = recsLine(loved, taste, filled)

	return (
		<section
			className="y2-wrap y2-picks"
			aria-label="What you loved, and what GoodWatch recommends"
			data-y2-panel={loved.length ? "loved" : "empty"}
		>
			<div className="y2-panel">
				<div className="y2-yours">
					<h2 className="y2-panel-title y2-yours-title">
						<HeartIcon aria-hidden />
						You loved
					</h2>
					<ul className="y2-loved" aria-label="Titles you loved">
						{Array.from({ length: lovedPlaces }, (_, i) => {
							const title = loved[i]
							if (!title)
								// biome-ignore lint/suspicious/noArrayIndexKey: an empty place is its position
								return <li key={`empty-${i}`} aria-hidden className="y2-loved-ghost" />
							const fact = FACTS.titles[recKey(title)]
							return (
								<li key={recKey(title)} className="y2-loved-in">
									<button
										type="button"
										className="y2-loved-one"
										aria-label={`${title.title}: take it back`}
										title={`Take back ${title.title}`}
										data-y2-loved={recKey(title)}
										onClick={() => onRemove(title)}
									>
										<img src={tmdbImageUrl(title.poster_path, "w154")} alt="" draggable={false} />
										<span aria-hidden className="y2-loved-mark">
											<HeartIcon className="y2-loved-heart" />
											<XMarkIcon className="y2-loved-x" />
										</span>
									</button>
									{/* The read's colors this title has itself. */}
									<span aria-hidden className="y2-dots">
										{said.map((quality) => {
											const has = !!fact && hasQuality(FACTS, fact, quality)
											return (
												<i
													key={quality}
													style={has ? { background: inkOf(quality, shortOf(quality, learned)) } : undefined}
													{...(has ? { "data-on": "" } : {})}
												/>
											)
										})}
									</span>
								</li>
							)
						})}
					</ul>
					<div className="y2-read" aria-live="polite" data-y2-read={taste.learned.reach}>
						{read ? (
							<div key={read} className="y2-read-in">
								<p className="y2-read-text">
									{taste.read.map((piece, i) =>
										piece.key ? (
											<b
												// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
												key={i}
												className="y2-q font-display"
												style={{ color: inkOf(piece.key, piece.text) }}
												data-y2-q={piece.key}
											>
												{piece.text}
											</b>
										) : (
											// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
											<Fragment key={i}>{piece.text}</Fragment>
										),
									)}
								</p>
								{aside && <p className="y2-read-aside">{aside}</p>}
							</div>
						) : loved.length ? (
							// A loved title whose facts are still on their way (or that the snapshot doesn't know).
							<i aria-hidden className="y2-read-ghost" />
						) : (
							<>
								<i aria-hidden className="y2-read-ghost" />
								<p className="y2-read-hint">
									Every title you love tells GoodWatch a little more about your taste. It reads here, in plain words.
								</p>
							</>
						)}
					</div>
				</div>

				<div className="y2-recs">
					<div className="y2-recs-head">
						<h2 id="y2-recs-title" className="y2-panel-title">
							Recommended for you
						</h2>
						<p className="y2-panel-line">{line}</p>
					</div>
					<div className="y2-rail">
						<ul
							className="y2-slots"
							aria-labelledby="y2-recs-title"
							aria-busy={picks.loading || undefined}
							data-y2-recs={filled}
							{...(count === null ? { "data-y2-base": "" } : {})}
							{...(picks.loading ? { "data-y2-busy": "" } : {})}
						>
							{Array.from({ length: places }, (_, i) => {
								const slot = slots[i] ?? EMPTY
								return (
									// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
									<li key={i} className="y2-slot" data-y2-slot={i} {...(slot.now ? { "data-on": "" } : {})}>
										<span aria-hidden className="y2-frame" />
										{i === 0 && !loved.length ? (
											<p className="y2-frame-line">
												<HeartOutline aria-hidden />
												Tap one you loved above. What to watch next lines up here.
											</p>
										) : null}
										{[slot.was, slot.now].map((pick) =>
											pick ? (
												<WideCard
													key={recKey(pick.title)}
													pick={pick}
													learned={one ? pick.shared : learned}
													closeTo={names.get(pick.from) ?? null}
													arrival={slot.arrival}
													wait={slot.wait}
													gone={pick === slot.was}
												/>
											) : null,
										)}
									</li>
								)
							})}
						</ul>
					</div>
				</div>

				<div className="y2-panel-foot" aria-live="polite">
					<Foot count={loved.length} picks={picks} />
				</div>
			</div>
		</section>
	)
}
