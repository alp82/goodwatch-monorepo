// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r4, "Just the dock": the taste, inside the
// dock's risen tray. The part of round 7 the owner called great (z2): the loved posters as a small fan, ONE short
// line per trait down from the fan to its word, and the taste as columns: the sentence's small words above each big
// trait word in the trait's own color ("You often go for / witty / stories", "just as often about / crime").
// Read across, the columns say the kit's sentence. Nothing here leads on to the recommendations: a card says which
// traits it has with a thin bar in their colors (Dock.tsx).
// Round 9 (point 5): each trait's words are a button, as in the page's band: pointing at it (a tap on a phone) shows
// which recommendations have the trait (Dock.tsx draws the line from its mark, under the column, to the cards).
// The lines need no measuring: the columns share the block's width evenly, so a column's middle is a fixed share of
// it, and the fan stands in the middle. The drawing stretches with the block (its strokes don't).
import { HeartIcon } from "@heroicons/react/20/solid"
import { type CSSProperties, Fragment, type PointerEvent } from "react"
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

/** How large the trait words stand, by the longest of them (s.css `[data-s-size]`): a long one wraps, smaller. */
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
	active,
	bind,
	onLeave,
}: {
	/** Oldest first. */
	loved: readonly SparkTitle[]
	segments: readonly Segment[]
	/** A newly loved title's read is on its way. */
	reading: boolean
	/** The tray is where a loved poster flies to just now. */
	flight: FlightHome | null
	onRemove: (title: SparkTitle) => void
	/** The trait that is pointed at (useTrait.ts), and what makes a trait's words its button. */
	active: string | null
	bind: (key: string) => object
	onLeave: (event: PointerEvent) => void
}) {
	const n = segments.length
	const mid = (n - 1) / 2
	/** A column's middle, in hundredths of the block's width. */
	const xOf = (i: number) => ((2 * i + 1) / (2 * n)) * 100
	return (
		<div className="s-tt" data-s-tt={n} {...(reading ? { "data-s-reading": "" } : {})}>
			<div className="s-tt-fan">
				<div className="s-tt-hand" style={{ "--s-gn": Math.max(0, loved.length - 1) } as CSSProperties}>
					<Fan loved={loved} lit={null} flight={flight} onRemove={onRemove} />
					{/* The hand's one heart. */}
					<HeartIcon aria-hidden className="s-tt-heart" />
				</div>
			</div>
			<div className="s-tt-lines" aria-hidden>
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
									data-s-line={seg.key}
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
					className="s-tt-cols"
					aria-live="polite"
					style={{ "--s-tn": n } as CSSProperties}
					data-s-size={sizeOf(segments)}
					data-s-say=""
					{...(active ? { "data-s-active": active } : {})}
					onPointerLeave={onLeave}
				>
					{segments.map((seg, i) => (
						<Fragment key={seg.key}>
							<span
								className="s-tt-pre"
								style={{ gridColumn: i + 1 }}
								{...(active === seg.key ? { "data-s-on": "" } : {})}
							>
								{seg.pre}{" "}
							</span>
							<button
								type="button"
								className="s-tt-body s-tt-say"
								style={{ gridColumn: i + 1 }}
								{...(active === seg.key ? { "data-s-on": "" } : {})}
								{...bind(seg.key)}
							>
								<b className="s-tt-word font-display" style={{ color: seg.ink }}>
									{seg.word}
								</b>
								{seg.post ? <span className="s-tt-post"> {seg.post}</span> : null}{" "}
							</button>
							{/* The trait's mark, under its column: where its line starts. */}
							<i
								aria-hidden
								className="s-tt-mark"
								style={{ gridColumn: i + 1, background: seg.ink }}
								data-s-mark={seg.key}
								{...(active === seg.key ? { "data-s-on": "" } : {})}
							/>
						</Fragment>
					))}
				</p>
			) : (
				<p className="s-tt-wait">Reading your taste</p>
			)}
		</div>
	)
}
