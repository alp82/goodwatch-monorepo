// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3, "Row, taste, row": the bottom row.
// "Recommended for you": one row of full-size cards, each in a frame, on one lit surface, in the top row's own
// columns (so a recommendation stands right under a result, and the threads between them run cleanly). Never a heart
// here, and no match number (round 7): a card says why it is here by the threads that reach it, and by the dots on
// its top edge, one per trait of the taste it has itself, in that trait's color (the threads end on them; they stay
// when the band is pinned and the threads step back).
// On a phone the row is a rail, three in sight like the row above.
// Empty: dashed places. Pointing at a trait word lifts its recommendations into a ring of its color.
import { SparklesIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, useEffect, useState } from "react"
import { type RecKey, SparkPoster, recKey } from "~/prototype/start/kit"
import { GRID_MAX, GUEST_LAYOUT, RECS_MOST } from "./model"
import type { Ranked, Rec } from "./ranked"
import type { RankedRecs } from "./useRanked"

/** ms between two new recommendations coming up, left to right. */
const STAGGER = 70
/** How long one that leaves takes to fade where it stood (z3.css `z3-pick-out`). */
const LEAVE_MS = 320

/** A recommendation on show: its place in the row, and whether it is on its way out. */
type Shown = { pick: Rec; key: string; at: number; gone: boolean; wait: number }

/**
 * The row as it is drawn: every recommendation with its place, and for a moment the ones that just left. A place is
 * a number the transform is worked out from (z3.css `.z3-pick`), so a new order is a glide, and nothing is measured.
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

const NO_WORDS: readonly string[] = []

export function Recs({
	recs,
	count,
	ties,
	inks,
	hotWord,
	onHot,
}: {
	recs: RankedRecs
	/** How many recommendations stand at this width; null until the browser says (z3.css then shows what fits). */
	count: number | null
	/** Which trait words each recommendation is tied to. */
	ties: ReadonlyMap<RecKey, readonly string[]>
	/** Each trait's color. */
	inks: ReadonlyMap<string, string>
	/** The trait word pointed at: its recommendations rise into a ring of its color. */
	hotWord: string | null
	/** A pointer or the focus is on the recommendation at this place. */
	onHot: (at: number | null) => void
}) {
	const places = count ?? RECS_MOST
	const ranked = recs.ranked
	const row = useRow(ranked)
	const filled = ranked.length
	return (
		<section className="z3-recs" aria-labelledby="z3-recs-title" data-z3-recs-zone={filled ? "some" : "none"}>
			<i aria-hidden className="z3-surface" />
			<div className="z3-recs-head">
				<h2 id="z3-recs-title" className="z3-recs-title">
					<SparklesIcon aria-hidden />
					Recommended for you
				</h2>
				{recs.failed ? (
					<p className="z3-recs-failed" data-z3-failed>
						Couldn’t read them just now.
						<button type="button" onClick={recs.retry}>
							Try again
						</button>
					</p>
				) : null}
			</div>
			<div className="z3-rec-rail" data-z3-clip="">
				<div
					className="z3-rec-track"
					data-z3-recs={filled}
					{...(count === null ? { "data-z3-base": "" } : {})}
					{...(recs.loading ? { "data-z3-busy": "" } : {})}
				>
					<ul className="z3-ghosts" aria-hidden>
						{Array.from({ length: places }, (_, i) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
							<li key={i} data-z3-slot={i} {...(i < filled ? { "data-on": "" } : {})} />
						))}
					</ul>
					<ul className="z3-places" aria-labelledby="z3-recs-title" aria-busy={recs.loading || undefined}>
						{/* Always in the same order in the page, whatever the row's order: a card that moves is never taken out
						    and put back, so its glide is never cut short. */}
						{[...row]
							.sort((a, b) => a.key.localeCompare(b.key))
							.map(({ pick, key, at, gone, wait }) => {
								const tied = ties.get(key as RecKey) ?? NO_WORDS
								// Lit by the word pointed at: the ring takes that word's color.
								const ring = !gone && hotWord !== null && tied.includes(hotWord) ? inks.get(hotWord) : undefined
								return (
									<li
										key={key}
										className="z3-pick"
										style={{ "--i": at, "--z3-wait": `${wait}ms`, "--z3-ring": ring } as CSSProperties}
										aria-hidden={gone || undefined}
										data-z3-pick={gone ? undefined : key}
										data-z3-at={gone ? undefined : at}
										{...(gone ? { "data-gone": "" } : {})}
										{...(ring ? { "data-z3-lit": "" } : {})}
										onPointerEnter={(event) => !gone && event.pointerType === "mouse" && onHot(at)}
										onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
										onFocus={() => !gone && onHot(at)}
										onBlur={() => onHot(null)}
									>
										<div className="z3-pick-in">
											<div className="z3-frame">
												<SparkPoster
													title={pick.title}
													sizes={GUEST_LAYOUT.sizes}
													maxWidth={GRID_MAX}
													actions={gone ? false : undefined}
												/>
											</div>
											{/* The traits it has, on its top edge: where its threads end. */}
											<span className="z3-ties" aria-hidden>
												{tied.map((word) => (
													<i
														key={word}
														style={{ background: inks.get(word) }}
														{...(hotWord === word ? { "data-z3-lit": "" } : {})}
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
