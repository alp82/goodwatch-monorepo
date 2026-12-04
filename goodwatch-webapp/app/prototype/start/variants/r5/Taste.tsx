// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r5, "Point and see": the taste, inside the
// dock's risen tray. The part of round 7 the owner called great (z2): the loved posters as a small fan, ONE short
// line per trait down from the fan to its word, and the taste as columns: the sentence's small words above each big
// trait word in the trait's own color ("You often go for / witty / stories", "just as often about / crime").
// Read across, the columns say the kit's sentence. Nothing here leads on to the recommendations: a card says which
// traits it has with a thin bar in their colors (Dock.tsx).
// The lines need no measuring: the columns share the block's width evenly, so a column's middle is a fixed share of
// it, and the fan stands in the middle. The drawing stretches with the block (its strokes don't).
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, Fragment } from "react"
import type { SparkTitle, TasteRead } from "~/prototype/start/kit"
import { Fan } from "./Fan"
import type { FlightHome } from "./flight"

/** One trait's column: the sentence's small words before it, its own words, and what follows ("stories"). */
export type Segment = { key: string; ink: string; pre: string; word: string; post: string }

/** What follows a trait and belongs to it: its comma or full stop (dropped), and the noun it describes. */
const AFTER = /^([\s,.]*(?:stor(?:y|ies)\b)?[\s,.]*)([\s\S]*)$/
const wordsOnly = (text: string) => text.replace(/[,.]/g, " ").replace(/\s+/g, " ").trim()

/**
 * The sentence cut at its traits: "You go for dark, funny stories about money and class." becomes
 * [You go for / dark] [funny / stories] [about / money and class]. Read across, it says the same. (z2's.)
 */
export function segmentsOf(read: Pick<TasteRead, "traits" | "sentence">): Segment[] {
	const hue = new Map(read.traits.map((trait) => [trait.key, trait.hue]))
	const out: Segment[] = []
	let plain = ""
	for (const part of read.sentence.parts) {
		if (!part.trait || out.some((seg) => seg.key === part.trait)) {
			plain += part.text
			continue
		}
		let pre = plain
		const before = out[out.length - 1]
		if (before) {
			const cut = AFTER.exec(plain)
			before.post = wordsOnly(cut?.[1] ?? "")
			pre = cut?.[2] ?? ""
		}
		out.push({ key: part.trait, ink: hue.get(part.trait) ?? "#e5e7eb", pre: pre.trim(), word: part.text, post: "" })
		plain = ""
	}
	const last = out[out.length - 1]
	if (last) last.post = wordsOnly(plain)
	return out
}

/** How large the trait words stand, by the longest of them (r5.css `[data-r5-size]`): a long one wraps, smaller. */
const sizeOf = (segments: readonly Segment[]) => {
	const longest = Math.max(0, ...segments.map((seg) => seg.word.length))
	return longest <= 10 ? "full" : longest <= 16 ? "mid" : longest <= 26 ? "small" : "tiny"
}

/** The lines' drawing: 100 wide, this tall; stretched to the block. */
const H = 40

export function TrayTaste({
	loved,
	segments,
	reading,
	flight,
	onRemove,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	segments: readonly Segment[]
	/** A newly loved title's read is on its way. */
	reading: boolean
	/** The tray is where a loved poster flies to just now. */
	flight: FlightHome | null
	onRemove: (title: SparkTitle) => void
}) {
	const n = segments.length
	const mid = (n - 1) / 2
	/** A column's middle, in hundredths of the block's width. */
	const xOf = (i: number) => ((2 * i + 1) / (2 * n)) * 100
	return (
		<div className="r5-tt" data-r5-tt={n} {...(reading ? { "data-r5-reading": "" } : {})}>
			<div className="r5-tt-fan">
				<div className="r5-tt-hand" style={{ "--r5-gn": Math.max(0, loved.length - 1) } as CSSProperties}>
					<Fan loved={loved} lit={null} flight={flight} onRemove={onRemove} />
					{/* The hand's one heart. */}
					<HeartIcon aria-hidden className="r5-tt-heart" />
				</div>
			</div>
			<div className="r5-tt-lines" aria-hidden>
				{n > 0 && (
					<svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none">
						{segments.map((seg, i) => {
							const from = 50 + (i - mid) * 1.6
							const to = xOf(i)
							return (
								<path
									key={seg.key}
									d={`M${from} 0C${from} ${H * 0.62} ${to} ${H * 0.38} ${to} ${H}`}
									stroke={seg.ink}
									data-r5-line={seg.key}
								/>
							)
						})}
					</svg>
				)}
				{segments.map((seg, i) => (
					<i key={seg.key} style={{ left: `${xOf(i)}%`, background: seg.ink }} />
				))}
			</div>
			{n > 0 ? (
				<p
					className="r5-tt-cols"
					aria-live="polite"
					style={{ "--r5-tn": n } as CSSProperties}
					data-r5-size={sizeOf(segments)}
					data-r5-say=""
				>
					{segments.map((seg, i) => (
						<Fragment key={seg.key}>
							<span className="r5-tt-pre" style={{ gridColumn: i + 1 }}>
								{seg.pre}{" "}
							</span>
							<span className="r5-tt-body" style={{ gridColumn: i + 1 }}>
								<b className="r5-tt-word font-display" style={{ color: seg.ink }} data-r5-trait={seg.key}>
									{seg.word}
								</b>
								{seg.post ? <span className="r5-tt-post"> {seg.post}</span> : null}{" "}
							</span>
						</Fragment>
					))}
				</p>
			) : (
				<p className="r5-tt-wait">Reading your taste</p>
			)}
		</div>
	)
}
