// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant y, "It learns you": the panel under a guest's
// results. Variant q's empty look (the dark ledge card, a heading, one line, dashed places), in two parts:
// - "Your taste so far" (narrow, the results' first two columns): three dashed poster places and a dashed line at
//   first. Every loved title drops into a place as a small poster (a tap takes it back), and from the first one the
//   line becomes a read of the taste in plain words, the qualities in their fingerprint colors (taste.ts: only what
//   the loved titles' own scores share, in a film lover's words);
// - "Your picks so far" (wide, the results' other columns; a rail on a phone): dashed places first, picks with their
//   match from the first loved title. With every further one the row is ranked again: a pick that stays glides to its
//   new place, a new one comes up, one that leaves fades where it stood. The line under a pick names the learned
//   qualities it has itself.
// The foot counts to three loved, then holds today's sign-up nudge (ui/start/spotlight/ForYouPanel.tsx `fy-save`,
// its button as an outline: the dice is the page's one amber fill).
// Nothing here changes the panel's height (y.css: every part has its room from the start).
import { HeartIcon, XMarkIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, useEffect, useState } from "react"
import { SparkPoster, type SparkTitle, recKey } from "~/prototype/start/kit"
import "~/ui/start/spotlight/for-you-accordion.css"
import { tmdbImageUrl } from "~/utils/tmdb-image"
import { inkOf } from "./hues"
import { LOVED_ENOUGH, shortTitle } from "./loved"
import { GRID_MAX, GUEST_LAYOUT, PICKS_MOST } from "./model"
import type { Pick, Ranked } from "./picks"
import { FACTS } from "./facts"
import { asideOf, shortOf, textOf, withinRead } from "./taste"
import type { Picks } from "./usePicks"
import type { Taste } from "./useTaste"

/** ms between two new picks coming up, left to right. */
const STAGGER = 70
/** How long a pick that leaves takes to fade where it stood (y.css `y-pick-out`). */
const LEAVE_MS = 320
/** The dashed poster places the taste starts with. */
const TASTE_PLACES = 3

/** A pick on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Pick; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every pick with its place, and for a moment the ones that just left. A pick's place is a
 * number its transform is worked out from (y.css `.y-pick`), so a new order is a glide, and nothing is measured.
 */
function useRow(ranked: Ranked): Shown[] {
	const [row, setRow] = useState<Shown[]>([])
	useEffect(() => {
		setRow((was) => {
			const staying = new Set(ranked.map((pick) => recKey(pick.title)))
			let turn = 0
			const next: Shown[] = ranked.map((pick, at) => {
				const key = recKey(pick.title)
				const had = was.find((shown) => shown.key === key && !shown.gone)
				return { pick, key, at, gone: false, wait: had ? had.wait : turn++ * STAGGER }
			})
			for (const shown of was) if (!staying.has(shown.key)) next.push(shown.gone ? shown : { ...shown, gone: true })
			return next
		})
	}, [ranked])
	const leaving = row.some((shown) => shown.gone)
	useEffect(() => {
		if (!leaving) return
		const timer = window.setTimeout(() => setRow((was) => was.filter((shown) => !shown.gone)), LEAVE_MS)
		return () => window.clearTimeout(timer)
	}, [leaving])
	return row
}

/** The foot: the count to three, then the nudge. One height either way. */
function Foot({ count, picks }: { count: number; picks: Picks }) {
	if (picks.failed)
		return (
			<p className="y-foot-line" data-y-foot="failed">
				Couldn’t read your picks just now.
				<button type="button" className="y-foot-retry" onClick={picks.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH)
		return (
			<Link to="/sign-up" discover="none" className="fy-save y-save" data-y-foot="nudge">
				<div>
					<h3>
						<span className="y-save-long">An account keeps this taste</span>
						<span className="y-save-short">Keep this taste</span>
					</h3>
					<p>Sign up and GoodWatch remembers what you love, and keeps the picks coming.</p>
				</div>
				<span className="y-save-cta">
					Create an account <span aria-hidden>→</span>
				</span>
			</Link>
		)
	const left = LOVED_ENOUGH - count
	return (
		<p className="y-foot-line" data-y-foot="count">
			<span className="y-hearts" aria-hidden>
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

/** What stands over the picks: where they come from, in one line. */
function picksLine(loved: readonly SparkTitle[], taste: Taste, filled: number): string {
	if (!loved.length || !filled) return "Your first picks land here."
	if (loved.length === 1) return `Close to ${shortTitle(loved[0].title)}, the closest first.`
	if (!taste.learned.keys.length) return "A few close to each title you loved."
	return "The ones that share the most with your taste stand first."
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
	/** How many picks stand at this width; null until the browser says (y.css then shows what fits). */
	count: number | null
	onRemove: (title: SparkTitle) => void
}) {
	const places = count ?? PICKS_MOST
	const row = useRow(picks.ranked)
	const filled = picks.ranked.length
	const names = new Map(loved.map((title) => [recKey(title), shortTitle(title.title)]))
	const learned = taste.learned.keys
	const read = textOf(taste.read)
	const aside = asideOf(
		FACTS,
		loved.map((title) => ({ key: recKey(title), name: shortTitle(title.title) })),
		taste.learned,
	)
	const slots = Math.max(TASTE_PLACES, loved.length)
	// When the read is of some of the loved titles only, the others stand back a little: which ones it means shows.
	const within =
		taste.learned.reach === "most"
			? withinRead(
					FACTS,
					loved.map((title) => recKey(title)),
					taste.learned,
				)
			: null

	return (
		<section className="y-wrap y-picks" aria-label="Your taste and your picks" data-y-panel={loved.length ? "loved" : "empty"}>
			<div className="y-panel">
				<div className="y-panel-in">
					<div className="y-taste">
						<h2 className="y-panel-title">Your taste so far</h2>
						<ul className="y-loved" aria-label="Titles you loved">
							{Array.from({ length: slots }, (_, i) => {
								const title = loved[i]
								return title ? (
									<li
										key={recKey(title)}
										className="y-loved-in"
										{...(within && !within.has(recKey(title)) ? { "data-y-apart": "" } : {})}
									>
										<button
											type="button"
											className="y-loved-one"
											aria-label={`${title.title}: take it back`}
											title={`Take back ${title.title}`}
											data-y-loved={recKey(title)}
											onClick={() => onRemove(title)}
										>
											<img src={tmdbImageUrl(title.poster_path, "w92")} alt="" draggable={false} />
											<span aria-hidden className="y-loved-x">
												<XMarkIcon />
											</span>
										</button>
									</li>
								) : (
									// biome-ignore lint/suspicious/noArrayIndexKey: an empty place is its position
									<li key={`empty-${i}`} aria-hidden className="y-loved-ghost" />
								)
							})}
						</ul>
						<div className="y-read" aria-live="polite" data-y-read={taste.learned.reach}>
							{read ? (
								<div key={read} className="y-read-in">
									<p className="y-read-text">
										{taste.read.map((piece, i) =>
											piece.key ? (
												<b
													// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
													key={i}
													className="y-q font-display"
													style={{ color: inkOf(piece.key, piece.text) }}
													data-y-q={piece.key}
												>
													{piece.text}
												</b>
											) : (
												// biome-ignore lint/suspicious/noArrayIndexKey: a sentence's pieces stand in order
												<Fragment key={i}>{piece.text}</Fragment>
											),
										)}
									</p>
									{aside && (
										<p className="y-read-aside" data-y-aside={aside.kind}>
											{aside.text}
										</p>
									)}
								</div>
							) : loved.length ? (
								// A loved title whose facts are still on their way (or that the snapshot doesn't know).
								<i aria-hidden className="y-read-ghost" />
							) : (
								<>
									<i aria-hidden className="y-read-ghost" />
									<p className="y-read-hint">
										Every title you love tells GoodWatch a little more about your taste. It reads here, in plain words.
									</p>
								</>
							)}
						</div>
					</div>

					<div className="y-recs">
						<div className="y-recs-head">
							<h2 id="y-picks-title" className="y-panel-title">
								Your picks so far
							</h2>
							<p className="y-panel-line">{picksLine(loved, taste, filled)}</p>
						</div>
						<div className="y-rail">
							<div
								className="y-track"
								data-y-picks={filled}
								{...(count === null ? { "data-y-base": "" } : {})}
								{...(picks.loading ? { "data-y-busy": "" } : {})}
							>
								<ul className="y-ghosts" aria-hidden>
									{Array.from({ length: places }, (_, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
										<li key={i} {...(i < filled ? { "data-on": "" } : {})} />
									))}
								</ul>
								<ul className="y-places" aria-labelledby="y-picks-title" aria-busy={picks.loading || undefined}>
									{/* Always in the same order in the page, whatever the row's order: a pick that moves is never taken
									    out and put back, so its glide is never cut short. */}
									{[...row]
										.sort((a, b) => a.key.localeCompare(b.key))
										.map(({ pick, key, at, gone, wait }) => (
											<li
												key={key}
												className="y-pick"
												style={{ "--i": at, "--y-wait": `${wait}ms` } as CSSProperties}
												aria-hidden={gone || undefined}
												data-y-pick={gone ? undefined : key}
												data-y-at={gone ? undefined : at}
												{...(gone ? { "data-gone": "" } : {})}
											>
												<div className="y-pick-in">
													<SparkPoster
														title={pick.title}
														sizes={GUEST_LAYOUT.sizes}
														maxWidth={GRID_MAX}
														actions={gone ? false : undefined}
														match={pick.title.match}
														matchReasons={pick.title.reasons}
													/>
													<span className="y-pick-why">
														{pick.shared.length > 0 ? (
															pick.shared.map((quality, i) => (
																<Fragment key={quality}>
																	{i > 0 && <i aria-hidden> · </i>}
																	<b style={{ color: inkOf(quality, shortOf(quality, learned)) }}>{shortOf(quality, learned)}</b>
																</Fragment>
															))
														) : names.has(pick.from) ? (
															<>
																Close to <em>{names.get(pick.from)}</em>
															</>
														) : null}
													</span>
												</div>
											</li>
										))}
								</ul>
							</div>
						</div>
					</div>
				</div>
				<div className="y-panel-foot" aria-live="polite">
					<Foot count={loved.length} picks={picks} />
				</div>
			</div>
		</section>
	)
}
