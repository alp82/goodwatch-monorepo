// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2, "Three columns": the taste section under a
// guest's results. One structure, top to bottom, on a surface of its own:
// 1. the visitor's loved posters as one small fan, centered (the only place they stand in the section; an amber
//    ring on each, one heart for the fan);
// 2. from the fan exactly one short line per trait, in the trait's color, down to the head of its column (Lines.tsx);
// 3. a column per trait of the kit's read (two or three, always): the sentence's small words that lead in, the
//    trait's own words large in its color, and right under them that trait's recommendations as plain poster cards.
//    A recommendation stands under the trait it fits best (columns.ts); where it has another trait of the read too,
//    a small dot in that trait's color stands under it. The column is the explanation: no further lines;
// 4. the closing row: the taste said once as a plain sentence, and at its right "Keep this taste" (the site's light
//    button; before three are loved, the count to three stands there).
// The columns are equal, on one grid, top-aligned (the rows of all three are one grid's rows: r2.css `.r2-cols`
// with subgrid), two traits are two centered columns. A wide screen has three cards a column in one row, a narrower
// one two; a phone two, one under the other, so the section keeps its shape at every width.
// What tells these cards from the results above: they stand on this surface, under its heading, a step smaller,
// headed by the colored words. Never a heart here, never a percentage: a card keeps its GoodWatch score.
// Pointing at a trait's words lights its line and lifts the loved posters it is said of.
// This is the full view. While it is under the screen's foot (or scrolled away), the dock at the foot of the screen
// (Dock.tsx) holds the taste in small; the dock steps back the moment this section is in sight.
import { ArrowRightIcon, FingerPrintIcon } from "@heroicons/react/20/solid"
import { Link } from "@remix-run/react"
import { type CSSProperties, Fragment, useMemo, useState } from "react"
import { type RecKey, SparkPoster, type SparkTitle, TASTE_FACTS, useTasteFactsVersion } from "~/prototype/start/kit"
import { Fan } from "./Fan"
import { Lines } from "./Lines"
import { type Placed, columnsOf } from "./columns"
import { LOVED_ENOUGH } from "./loved"
import { GRID_MAX, PER_COLUMN_MOST, REC_SIZES } from "./model"
import { Pips, type Segment, countLine, segmentsOf } from "./say"
import type { RankedRecs } from "./useRanked"
import type { Taste } from "./useTaste"

/** ms between two new cards coming up, left to right, column after column. */
const STAGGER = 55

const NO_PLACED: readonly Placed[] = []

/** The longest trait decides the size all of them are set in, so the heads stay even (r2.css `[data-r2-size]`). */
const sizeOf = (segments: readonly Segment[]) => {
	const longest = Math.max(0, ...segments.map((seg) => seg.word.length))
	return longest <= 9 ? "full" : longest <= 16 ? "small" : "tiny"
}

function Column({
	seg,
	at,
	placed,
	per,
	inkOf,
	wordOf,
	hot,
	busy,
	onHot,
}: {
	seg: Segment
	at: number
	placed: readonly Placed[]
	per: number
	inkOf: (trait: string) => string | undefined
	/** A trait's own words, as its column says them. */
	wordOf: (trait: string) => string
	/** The trait that is pointed at. */
	hot: string | null
	/** Recommendations are on their way. */
	busy: boolean
	onHot: (trait: string | null) => void
}) {
	const said = [seg.pre, seg.word, seg.post].filter(Boolean).join(" ")
	return (
		<section
			className="r2-col"
			style={{ "--r2-ink": seg.ink } as CSSProperties}
			aria-label={said}
			data-r2-col={seg.key}
			{...(hot === seg.key ? { "data-r2-hot": "" } : {})}
		>
			{/* The trait can be pointed at and tabbed to: it lights its line and lifts the loved posters it is said of. */}
			<h3
				className="r2-col-head"
				// biome-ignore lint/a11y/noNoninteractiveTabindex: lights what the trait is tied to
				tabIndex={0}
				data-r2-q={seg.key}
				onPointerEnter={(event) => event.pointerType === "mouse" && onHot(seg.key)}
				onPointerLeave={(event) => event.pointerType === "mouse" && onHot(null)}
				onFocus={() => onHot(seg.key)}
				onBlur={() => onHot(null)}
			>
				<span className="r2-col-pre">{seg.pre}</span>{" "}
				<span className="r2-col-main">
					<b className="r2-col-word font-display">{seg.word}</b>
					{seg.post ? <span className="r2-col-post"> {seg.post}</span> : null}
				</span>
			</h3>
			<ul className="r2-col-cards" aria-busy={busy || undefined} data-r2-col-recs={placed.length}>
				{Array.from({ length: per }, (_, i) => {
					const rec = placed[i]
					return (
						// A card that stays in its column keeps its element, so only a new card comes up.
						<li key={rec ? rec.key : `place-${i}`} className="r2-rec" {...(rec ? { "data-r2-rec": rec.key } : { "aria-hidden": true })}>
							<i aria-hidden className="r2-rec-ghost" {...(busy ? { "data-r2-busy": "" } : {})} />
							{rec && (
								<div className="r2-rec-in" style={{ "--r2-wait": `${(at * per + i) * STAGGER}ms` } as CSSProperties}>
									<SparkPoster title={rec.pick.title} sizes={REC_SIZES} maxWidth={GRID_MAX} />
								</div>
							)}
							{/* It has another trait of the read too: a dot in that trait's color. */}
							<span className="r2-rec-also">
								{rec?.also.map((trait) => (
									<i
										key={trait}
										style={{ background: inkOf(trait) }}
										title={`Also ${wordOf(trait)}`}
										{...(hot === trait ? { "data-r2-hot": "" } : {})}
									/>
								))}
							</span>
						</li>
					)
				})}
			</ul>
		</section>
	)
}

/** Nothing loved yet (or the read is on its way): the same column as quiet places. */
function GhostColumn({ per, busy }: { per: number; busy: boolean }) {
	return (
		<div className="r2-col r2-col-ghost" aria-hidden {...(busy ? { "data-r2-busy": "" } : {})}>
			<div className="r2-col-head">
				<span className="r2-col-pre">
					<i />
				</span>
				<span className="r2-col-main">
					<i />
				</span>
			</div>
			<ul className="r2-col-cards">
				{Array.from({ length: per }, (_, i) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a place is its position
					<li key={i} className="r2-rec">
						<i className="r2-rec-ghost" />
						<span className="r2-rec-also" />
					</li>
				))}
			</ul>
		</div>
	)
}

/**
 * The section's closing row: the taste as one plain sentence, and what to do with it. Until three are loved the
 * right end counts to three; from three on it is "Keep this taste", the site's light button (the dice stays the
 * page's one amber fill).
 */
function Closing({ taste, inkOf, count }: { taste: Taste; inkOf: (trait: string) => string | undefined; count: number }) {
	const parts = taste.read.sentence.parts
	return (
		<div className="r2-close" data-r2-close={count >= LOVED_ENOUGH ? "keep" : "count"}>
			<p className="r2-close-say" aria-live="polite" data-r2-say={taste.read.state}>
				{parts.length ? (
					parts.map((part, i) =>
						part.trait ? (
							// biome-ignore lint/suspicious/noArrayIndexKey: the sentence's parts in order
							<b key={i} style={{ color: inkOf(part.trait) }} {...(part.text.length <= 18 ? { "data-r2-whole": "" } : {})}>
								{part.text}
							</b>
						) : (
							// biome-ignore lint/suspicious/noArrayIndexKey: the sentence's parts in order
							<Fragment key={i}>{part.text}</Fragment>
						),
					)
				) : count ? (
					<span className="r2-close-wait">Reading what you loved.</span>
				) : (
					<span className="r2-close-wait">
						Tap the ones you loved in the row above. Your taste lands here, with picks for each part of it.
					</span>
				)}
			</p>
			{count >= LOVED_ENOUGH ? (
				<div className="r2-close-end">
					<span className="r2-close-note">A free account remembers it.</span>
					<Link to="/sign-up" discover="none" className="r2-keep-btn" data-r2-keep-btn="">
						Keep this taste
						<ArrowRightIcon aria-hidden />
					</Link>
				</div>
			) : (
				<p className="r2-close-end r2-close-count" data-r2-count={count}>
					<Pips count={count} />
					<span>{countLine(count)}</span>
				</p>
			)}
		</div>
	)
}

export function TastePanel({
	loved,
	taste,
	recs,
	per,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	taste: Taste
	recs: RankedRecs
	/** How many cards a column holds at this width; null until the browser says (r2.css then shows what fits). */
	per: number | null
	onRemove: (title: SparkTitle) => void
}) {
	const version = useTasteFactsVersion()
	const places = per ?? PER_COLUMN_MOST
	// The read's traits as columns, in the sentence's order, each in its color.
	const segments = useMemo(() => segmentsOf(taste.read), [taste.read])
	const inks = useMemo(() => new Map(taste.read.traits.map((trait) => [trait.key, trait.hue])), [taste.read])
	const inkOf = (trait: string) => inks.get(trait)
	const wordOf = (trait: string) => segments.find((seg) => seg.key === trait)?.word ?? "part of your taste"
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive
	const columns = useMemo(
		() =>
			columnsOf(
				recs.ranked,
				segments.map((seg) => seg.key),
				places,
				TASTE_FACTS,
			),
		[recs.ranked, segments, places, version],
	)

	// The trait that is pointed at, and the loved posters it is said of.
	const [hot, setHot] = useState<string | null>(null)
	const litLoved = useMemo(() => {
		const seg = hot === null ? null : segments.find((s) => s.key === hot)
		return seg ? new Set<RecKey>(seg.titles as RecKey[]) : null
	}, [hot, segments])

	const some = loved.length > 0
	const busy = some && (recs.loading || taste.reading)
	const shown = [...columns.values()].reduce((sum, column) => sum + column.length, 0)
	return (
		<section
			id="r2-panel"
			className="r2-wrap r2-picks"
			aria-labelledby="r2-taste-title"
			// "Open full view" (the dock) brings the focus here.
			tabIndex={-1}
			data-r2-panel={some ? "loved" : "empty"}
		>
			<div className="r2-panel" data-r2-traits={segments.length || "none"} data-r2-recs={shown}>
				<div className="r2-crown">
					<h2 id="r2-taste-title" className="r2-crown-title font-display">
						<FingerPrintIcon aria-hidden />
						<span>
							Your taste<span className="r2-crown-rest">, and what GoodWatch picks for it</span>
						</span>
					</h2>
					<div className="r2-crown-fan" data-r2-fan-zone="">
						<Fan loved={loved} lit={litLoved} onRemove={onRemove} />
					</div>
					<div className="r2-crown-end">
						{recs.failed ? (
							<p className="r2-recs-failed" aria-live="polite">
								Couldn’t read your picks just now.
								<button type="button" className="r2-foot-retry" onClick={recs.retry}>
									Try again
								</button>
							</p>
						) : null}
					</div>
				</div>

				<div className="r2-tree" data-r2-size={sizeOf(segments)}>
					<Lines lines={segments.length ? segments.map((seg) => ({ key: seg.key, ink: seg.ink })) : null} hot={hot} />
					<div
						className="r2-cols"
						data-r2-cols={segments.length || 3}
						{...(per === null ? { "data-r2-base": "" } : {})}
					>
						{segments.length
							? segments.map((seg, at) => (
									<Column
										key={seg.key}
										seg={seg}
										at={at}
										placed={columns.get(seg.key) ?? NO_PLACED}
										per={places}
										inkOf={inkOf}
										wordOf={wordOf}
										hot={hot}
										busy={recs.loading}
										onHot={setHot}
									/>
								))
							: [0, 1, 2].map((at) => <GhostColumn key={at} per={places} busy={busy} />)}
					</div>
				</div>

				<Closing taste={taste} inkOf={inkOf} count={loved.length} />
			</div>
		</section>
	)
}
