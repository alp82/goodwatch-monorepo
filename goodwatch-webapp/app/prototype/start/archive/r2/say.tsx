// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2: how the taste is said. Pure, plus two
// small marks.
// - `segmentsOf`: the sentence cut at its traits, a trait to a column (the taste section, Panel.tsx; from z2).
// - `linesOf`: the sentence, a trait to a line (the dock's tray, Dock.tsx; z4's).
// - `countLine`, `Pips`: the count to three loved. Pips, not hearts: a heart only stands on a loved poster in the
//   results and once where the loved posters live (ROUND8.md, rule 5).
import type { TastePart, TasteRead } from "~/prototype/start/kit"
import { LOVED_ENOUGH } from "./loved"

/** One trait's column: the sentence's small words before it, its own words, and what follows ("stories"). */
export type Segment = { key: string; ink: string; pre: string; word: string; post: string; titles: readonly string[] }

/** What follows a trait and belongs to it: its comma or full stop (dropped), and the noun it describes. */
const AFTER = /^([\s,.]*(?:stor(?:y|ies)\b)?[\s,.]*)([\s\S]*)$/
const wordsOnly = (text: string) => text.replace(/[,.]/g, " ").replace(/\s+/g, " ").trim()

/**
 * The sentence cut at its traits: "You go for dark, funny stories about money and class." becomes
 * [You go for / dark] [funny / stories] [about / money and class]. Read across, it says the same.
 */
export function segmentsOf(read: Pick<TasteRead, "traits" | "sentence">): Segment[] {
	const by = new Map(read.traits.map((trait) => [trait.key, trait]))
	const out: Segment[] = []
	let plain = ""
	for (const part of read.sentence.parts) {
		const trait = part.trait ? by.get(part.trait) : undefined
		if (!trait || out.some((seg) => seg.key === trait.key)) {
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
		out.push({ key: trait.key, ink: trait.hue, pre: wordsOnly(pre), word: part.text, post: "", titles: trait.titles })
		plain = ""
	}
	const last = out[out.length - 1]
	if (last) last.post = wordsOnly(plain)
	return out
}

/**
 * A line of the read: the plain words that lead in, then a trait's own words with the comma or the full stop that
 * follows them; or (no `key`) the plain words the sentence ends on.
 */
export type ReadLine = { id: string; lead: string; text: string; key?: string; tail: string }

/** The sentence, a trait to a line: "You go for witty / stories about politics, / with something to say about society." */
export function linesOf(parts: readonly TastePart[]): ReadLine[] {
	const out: ReadLine[] = []
	let lead = ""
	for (const part of parts) {
		if (part.trait) {
			out.push({ id: `w:${part.trait}`, lead: lead.trim(), text: part.text, key: part.trait, tail: "" })
			lead = ""
			continue
		}
		let text = part.text
		const last = out[out.length - 1]
		if (last?.key && !lead) {
			const mark = /^[,.]+/.exec(text)
			if (mark) {
				last.tail = mark[0]
				text = text.slice(mark[0].length)
			}
		}
		lead += text
	}
	if (lead.trim()) out.push({ id: `p:${out.length}`, lead: "", text: lead.trim(), tail: "" })
	return out
}

export const countLine = (count: number) =>
	count === 0
		? "Three you loved make a taste worth keeping."
		: `${LOVED_ENOUGH - count === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`

/** The count to three, as three small pips. */
export function Pips({ count }: { count: number }) {
	return (
		<span className="r2-pips" aria-hidden>
			{Array.from({ length: LOVED_ENOUGH }, (_, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: one pip per loved title
				<i key={i} {...(i < count ? { "data-on": "" } : {})} />
			))}
		</span>
	)
}
