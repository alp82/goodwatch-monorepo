// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y3, "Yours on the wall": the panel under a
// guest's results. It holds two things, and nothing in it can be taken for the visitor's own choice:
// - the taste (narrow, the results' first two columns): on its top edge the wall once more, as a row of small frames
//   (the reminder of the room once it has scrolled away, and a phone's only wall; a frame takes its title down), and
//   under it the read, large: what the loved titles share in plain words, the qualities in their fingerprint colors
//   (taste.ts, variant y's rules and wording). One small line under it points up: "From the three on your wall";
// - "Recommended for you" (wide, the results' other columns; a rail on a phone): GoodWatch's cards with their match,
//   on a cool blue surface. Dashed places first, cards from the first loved title. With every further one the row is
//   ranked again: a card that stays glides to its new place, a new one comes up, one that leaves fades where it stood.
//   The line under a card is only there when it tells the cards apart (`whyOf`).
// The foot counts to three loved, then holds today's sign-up nudge (ui/start/spotlight/ForYouPanel.tsx `fy-save`,
// its button as an outline: the dice is the page's one amber fill).
// Nothing here changes the panel's height (y3.css: every part has its room from the start).
import { ArrowUpIcon, HeartIcon, SparklesIcon } from "@heroicons/react/20/solid"
import { HeartIcon as HeartOutline } from "@heroicons/react/24/outline"
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, type ReactNode, useEffect, useState } from "react"
import { SparkPoster, type SparkTitle, recKey } from "~/prototype/start/kit"
import "~/ui/start/spotlight/for-you-accordion.css"
import { WallRow } from "./Wall"
import { inkOf } from "./hues"
import { LOVED_ENOUGH, shortTitle } from "./loved"
import { GRID_MAX, GUEST_LAYOUT, PICKS_MOST, reducedMotion } from "./model"
import type { Pick, Ranked } from "./picks"
import { shortOf, textOf } from "./taste"
import type { Picks } from "./usePicks"
import type { Taste } from "./useTaste"

/** ms between two new cards coming up, left to right. */
const STAGGER = 70
/** How long a card that leaves takes to fade where it stood (y3.css `y3-pick-out`). */
const LEAVE_MS = 320

/** A recommendation on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Pick; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every card with its place, and for a moment the ones that just left. A card's place is a
 * number its transform is worked out from (y3.css `.y3-pick`), so a new order is a glide, and nothing is measured.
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
			<p className="y3-foot-line" data-y3-foot="failed">
				Couldn’t read your recommendations just now.
				<button type="button" className="y3-foot-retry" onClick={picks.retry}>
					Try again
				</button>
			</p>
		)
	if (count >= LOVED_ENOUGH)
		return (
			<Link to="/sign-up" discover="none" className="fy-save y3-save" data-y3-foot="nudge">
				<div>
					<h3>
						<span className="y3-save-long">An account keeps this taste</span>
						<span className="y3-save-short">Keep this taste</span>
					</h3>
					<p>Sign up and GoodWatch remembers what you love, and keeps the recommendations coming.</p>
				</div>
				<span className="y3-save-cta">
					Create an account <span aria-hidden>→</span>
				</span>
			</Link>
		)
	const left = LOVED_ENOUGH - count
	return (
		<p className="y3-foot-line" data-y3-foot="count">
			<span className="y3-hearts" aria-hidden>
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

const COUNT = ["", "one", "two", "three", "four", "five"]

/** The learned qualities as a pick's line says them: "dreamlike · darkly funny · offbeat", each in its color. */
const words = (shared: readonly string[], learned: readonly string[]) =>
	shared.map((quality, i) => (
		<Fragment key={quality}>
			{i > 0 && <i aria-hidden> · </i>}
			<b style={{ color: inkOf(quality, shortOf(quality, learned)) }}>{shortOf(quality, learned)}</b>
		</Fragment>
	))

/**
 * What stands under the cards, and over them. A line under a card must tell it from its neighbours, or it is noise
 * (round 6: variant y said nearly the same under all five):
 * - one loved title: nothing under the cards. They are all close to it, and the line over them says so once;
 * - most of the cards (three in five, or more) share the very same learned qualities: the line over them says those
 *   once, and each card says which loved title it is close to (the one whose own recommendations brought it), which
 *   does differ from card to card;
 * - else each card names the learned qualities it has itself: "All three" (a dot in each one's color) when it has
 *   them all, their words when it has some, and which loved title it is close to when it has none.
 */
function whyOf(
	loved: readonly SparkTitle[],
	taste: Taste,
	shown: readonly Pick[],
): { over: ReactNode; under: (pick: Pick) => ReactNode } {
	const names = new Map(loved.map((title) => [recKey(title), shortTitle(title.title)]))
	const learned = taste.learned.keys
	const closeTo = (pick: Pick) =>
		names.has(pick.from) ? (
			<>
				Close to <em>{names.get(pick.from)}</em>
			</>
		) : null
	const nothing = () => null
	if (!loved.length || !shown.length) return { over: "Your first recommendations land here.", under: nothing }
	if (loved.length === 1) return { over: `Close to ${shortTitle(loved[0].title)}, the closest first.`, under: nothing }
	// Which loved title a card is close to only tells the cards apart when they come from more than one.
	const sources = new Set(shown.map((pick) => pick.from))
	const source = sources.size > 1 ? closeTo : nothing
	if (!learned.length) return { over: "A few close to each title you loved.", under: source }
	const counts = new Map<string, number>()
	for (const pick of shown) counts.set(pick.shared.join(), (counts.get(pick.shared.join()) ?? 0) + 1)
	const [most, times] = [...counts].sort((a, b) => b[1] - a[1])[0]
	if (times >= shown.length * 0.6) {
		if (!most) return { over: "A few close to each title you loved.", under: source }
		const shared = shown.find((pick) => pick.shared.join() === most)?.shared ?? []
		return {
			over: (
				<>
					{times === shown.length ? "All of them: " : "Most of them: "}
					{words(shared, learned)}
				</>
			),
			under: source,
		}
	}
	return {
		over: "The ones that share the most with your taste stand first.",
		under: (pick) =>
			learned.length > 1 && pick.shared.length === learned.length ? (
				<>
					<span aria-hidden className="y3-pick-dots">
						{pick.shared.map((quality) => (
							<i key={quality} style={{ background: inkOf(quality, shortOf(quality, learned)) }} />
						))}
					</span>
					<em>{learned.length === 2 ? "Both" : `All ${COUNT[learned.length]}`}</em>
				</>
			) : pick.shared.length ? (
				words(pick.shared, learned)
			) : (
				closeTo(pick)
			),
	}
}

/**
 * The read as it is set: plain words, and each quality in its color and the display face. A comma or a full stop
 * stays on the line of the word before it, also when that word is a quality's last.
 */
function sentence(pieces: Taste["read"]): ReactNode {
	return pieces.map((piece, i) => {
		const glued = i > 0 && !!pieces[i - 1].key && /^[,.]/.test(piece.text)
		if (!piece.key) return <Fragment key={`${i}:${piece.text}`}>{glued ? piece.text.slice(1) : piece.text}</Fragment>
		const mark = /^[,.]/.exec(pieces[i + 1]?.text ?? "")?.[0] ?? ""
		const cut = piece.text.lastIndexOf(" ") + 1
		const style = { color: inkOf(piece.key, piece.text) }
		return (
			<Fragment key={`${i}:${piece.key}`}>
				{cut > 0 && (
					<b className="y3-q font-display" style={style}>
						{piece.text.slice(0, cut)}
					</b>
				)}
				<span className="y3-q-end">
					<b className="y3-q font-display" style={style} data-y3-q={piece.key}>
						{piece.text.slice(cut)}
					</b>
					{mark}
				</span>
			</Fragment>
		)
	})
}

export function TastePanel({
	loved,
	places,
	frames,
	arriving,
	taste,
	picks,
	count,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	/** The wall, frame by frame. */
	places: readonly (SparkTitle | null)[]
	/** How many frames hang. */
	frames: number
	/** The titles whose posters are still flying to their frames. */
	arriving: ReadonlySet<string>
	taste: Taste
	picks: Picks
	/** How many recommendations stand at this width; null until the browser says (y3.css then shows what fits). */
	count: number | null
	onRemove: (title: SparkTitle) => void
}) {
	const spots = count ?? PICKS_MOST
	const row = useRow(picks.ranked)
	const filled = picks.ranked.length
	const read = textOf(taste.read)
	const why = whyOf(loved, taste, picks.ranked)
	const toWall = () => window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" })

	return (
		<section
			className="y3-wrap y3-picks"
			aria-label="Your taste, and what GoodWatch recommends"
			data-y3-panel={loved.length ? "loved" : "empty"}
		>
			<div className="y3-panel-in">
				<div className="y3-taste">
					<div className="y3-yours">
						<p className="y3-yours-label">
							<HeartIcon aria-hidden />
							You loved
						</p>
						<WallRow places={places} frames={frames} arriving={arriving} onRemove={onRemove} />
					</div>
					<div className="y3-read" aria-live="polite" data-y3-read={taste.learned.reach}>
						{read ? (
							<div key={read} className="y3-read-in">
								<p className="y3-read-text" data-y3-size={read.length > 72 ? "long" : read.length < 50 ? "short" : "mid"}>
									{sentence(taste.read)}
								</p>
								<button type="button" className="y3-from" data-y3-from onClick={toWall}>
									<ArrowUpIcon aria-hidden />
									<span>
										From the {COUNT[loved.length] ?? loved.length} on your wall
										{loved.length === 1 ? ". Love another and the read sharpens." : ""}
									</span>
								</button>
							</div>
						) : loved.length ? (
							// A loved title whose facts are still on their way (or that the snapshot doesn't know).
							<i aria-hidden className="y3-read-ghost" />
						) : (
							<>
								<i aria-hidden className="y3-read-ghost" />
								<p className="y3-read-hint">
									Every title you love tells GoodWatch a little more about your taste. It reads here, in plain words.
								</p>
							</>
						)}
					</div>
				</div>

				<div className="y3-recs" data-y3-recs>
					<div className="y3-recs-head">
						<h2 id="y3-recs-title" className="y3-panel-title">
							<SparklesIcon aria-hidden />
							Recommended for you
						</h2>
						<p className="y3-panel-line">{why.over}</p>
					</div>
					<div className="y3-rail">
						<div
							className="y3-track"
							data-y3-picks={filled}
							{...(count === null ? { "data-y3-base": "" } : {})}
							{...(picks.loading ? { "data-y3-busy": "" } : {})}
						>
							<ul className="y3-ghosts" aria-hidden>
								{Array.from({ length: spots }, (_, i) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
									<li key={i} {...(i < filled ? { "data-on": "" } : {})} />
								))}
							</ul>
							<ul className="y3-places" aria-labelledby="y3-recs-title" aria-busy={picks.loading || undefined}>
								{/* Always in the same order in the page, whatever the row's order: a card that moves is never taken
								    out and put back, so its glide is never cut short. */}
								{[...row]
									.sort((a, b) => a.key.localeCompare(b.key))
									.map(({ pick, key, at, gone, wait }) => (
										<li
											key={key}
											className="y3-pick"
											style={{ "--i": at, "--y3-wait": `${wait}ms` } as CSSProperties}
											aria-hidden={gone || undefined}
											data-y3-pick={gone ? undefined : key}
											data-y3-at={gone ? undefined : at}
											{...(gone ? { "data-gone": "" } : {})}
										>
											<div className="y3-pick-in">
												<SparkPoster
													title={pick.title}
													sizes={GUEST_LAYOUT.sizes}
													maxWidth={GRID_MAX}
													actions={gone ? false : undefined}
													match={pick.title.match}
													matchReasons={pick.title.reasons}
												/>
												<span className="y3-pick-why">{why.under(pick)}</span>
											</div>
										</li>
									))}
							</ul>
						</div>
					</div>
				</div>
			</div>
			<div className="y3-panel-foot" aria-live="polite">
				<Foot count={loved.length} picks={picks} />
			</div>
		</section>
	)
}
