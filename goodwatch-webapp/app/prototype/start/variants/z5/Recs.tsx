// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z5, "Your taste card": the recommendations.
// They moved OUT of the taste column, so the card stays pure: "Recommended for you" is one row of framed cards on
// its own lit tray, under the results, as wide as the results (five cards beside the card, four below 1200 px; a
// row of four to six when the page is stacked; a rail on a phone). Never a heart here, never a percentage: a card
// keeps its GoodWatch score.
// What ties a recommendation to the taste is color: under every card a small dot for each trait of the taste it
// really has, in that trait's color (the same color as the trait's words on the card), and the tray's top edge
// names the dots once. No threads here: they would have to cross the gap between the columns and the card's edge.
// Pointing at a trait (on the card, or in the tray's key) rings the recommendations that have it in its color;
// pointing at a recommendation lights its traits on the card.
// Empty: the same row as dashed places. Its height is there from the start, so nothing a tap brings moves the page.
import { SparklesIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useMemo, useState } from "react"
import { type RecKey, SparkPoster, type TasteTrait, recKey } from "~/prototype/start/kit"
import { type Hot, NO_HOT, NO_WORDS } from "./hot"
import { GRID_MAX, REC_SIZES, RECS_MOST } from "./model"
import type { Ranked, Rec } from "./ranked"
import type { RankedRecs } from "./useRanked"

/** ms between two new recommendations coming up, left to right. */
const STAGGER = 70
/** How long one that leaves takes to fade where it stood (z5.css `z5-pick-out`). */
const LEAVE_MS = 320

/** A recommendation on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Rec; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every recommendation with its place, and for a moment the ones that just left. A place is
 * a number the transform is worked out from (z5.css `.z5-pick`), so a new order is a glide, and nothing is measured.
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

export function RecsRow({
	traits,
	recs,
	has,
	count,
	some,
	hot,
	onHot,
}: {
	/** The taste's traits, in the sentence's order. */
	traits: readonly TasteTrait[]
	recs: RankedRecs
	/** The taste's traits each recommendation has itself (trait keys, in the read's order). */
	has: ReadonlyMap<RecKey, readonly string[]>
	/** How many recommendations stand at this width; null until the browser says (z5.css then shows what fits). */
	count: number | null
	/** Something is loved. */
	some: boolean
	hot: Hot
	onHot: (hot: Hot) => void
}) {
	const places = count ?? RECS_MOST
	const shown = useRow(recs.ranked)
	const filled = recs.ranked.length
	const inkBy = useMemo(() => new Map(traits.map((trait) => [trait.key, trait.hue])), [traits])
	// The traits a recommendation pointed at has: the tray's key lights them too.
	const hotHas = hot.rec ? (has.get(hot.rec as RecKey) ?? NO_WORDS) : NO_WORDS

	return (
		<section className="z5-recs" aria-labelledby="z5-recs-title" data-z5-recs-state={filled ? "filled" : some ? "waiting" : "empty"}>
			<div className="z5-recs-head">
				<h2 id="z5-recs-title" className="z5-recs-title">
					<SparklesIcon aria-hidden />
					Recommended for you
				</h2>
				{recs.failed ? (
					<p className="z5-recs-note" data-z5-recs-note="failed">
						Couldn’t read these just now.
						<button type="button" className="z5-recs-retry" onClick={recs.retry}>
							Try again
						</button>
					</p>
				) : traits.length ? (
					// What the dots under the cards say, once: each trait of the taste, in its color.
					<ul className="z5-key" aria-label="The dots under a card: the traits of your taste it has">
						{traits.map((trait) => (
							<li
								key={trait.key}
								style={{ "--z5-ink": trait.hue } as CSSProperties}
								data-z5-key={trait.key}
								{...(hot.word === trait.key || hotHas.includes(trait.key) ? { "data-z5-lit": "" } : {})}
								onPointerEnter={(event) => event.pointerType === "mouse" && onHot({ word: trait.key, rec: null })}
								onPointerLeave={(event) => event.pointerType === "mouse" && onHot(NO_HOT)}
							>
								<i aria-hidden />
								{trait.label}
							</li>
						))}
					</ul>
				) : some ? null : (
					<p className="z5-recs-note" data-z5-recs-note="empty">
						They show up with the first title you love.
					</p>
				)}
			</div>
			<div className="z5-rail">
				<div
					className="z5-track"
					data-z5-recs={filled}
					{...(count === null ? { "data-z5-base": "" } : {})}
					{...(recs.loading ? { "data-z5-busy": "" } : {})}
				>
					<ul className="z5-ghosts" aria-hidden data-z5-slots="">
						{Array.from({ length: places }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
							<li key={i} {...(i < filled ? { "data-on": "" } : {})} />
						))}
					</ul>
					<ul className="z5-places" aria-labelledby="z5-recs-title" aria-busy={recs.loading || undefined}>
						{/* Always in the same order in the page, whatever the row's order: a card that moves is never
						    taken out and put back, so its glide is never cut short. */}
						{[...shown]
							.sort((a, b) => a.key.localeCompare(b.key))
							.map(({ pick, key, at, gone, wait }) => {
								const mine = has.get(key as RecKey) ?? NO_WORDS
								// Lit by the trait pointed at, when it has that trait: the ring takes the trait's color.
								const ring = !gone && hot.word !== null && mine.includes(hot.word) ? inkBy.get(hot.word) : undefined
								return (
									<li
										key={key}
										className="z5-pick"
										style={{ "--i": at, "--z5-wait": `${wait}ms`, "--z5-ring": ring } as CSSProperties}
										aria-hidden={gone || undefined}
										data-z5-pick={gone ? undefined : key}
										data-z5-at={gone ? undefined : at}
										{...(gone ? { "data-gone": "" } : {})}
										{...(ring ? { "data-z5-lit": "" } : {})}
										onPointerEnter={(event) => !gone && event.pointerType === "mouse" && onHot({ word: null, rec: key })}
										onPointerLeave={(event) => event.pointerType === "mouse" && onHot(NO_HOT)}
										onFocus={() => !gone && onHot({ word: null, rec: key })}
										onBlur={() => onHot(NO_HOT)}
									>
										<div className="z5-pick-in">
											<div className="z5-frame">
												<SparkPoster title={pick.title} sizes={REC_SIZES} maxWidth={GRID_MAX} actions={gone ? false : undefined} />
											</div>
											{/* The traits of the taste this one has, as dots of their colors. */}
											<span className="z5-dots" aria-hidden>
												{mine.map((word) => (
													<i
														key={word}
														style={{ background: inkBy.get(word) }}
														{...(hot.word === word || hot.rec === key ? { "data-z5-lit": "" } : {})}
													/>
												))}
											</span>
										</div>
									</li>
								)
							})}
					</ul>
				</div>
			</div>
		</section>
	)
}
