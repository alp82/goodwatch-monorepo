// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1, "Taste row": the taste's sentence, cut two
// ways. Pure.
// - `segmentsOf`: at its traits, for the taste row's columns (z2's praised form): the small words that lead in, the
//   trait's own words, and what follows them ("You often go for / witty / stories", "just as often about / crime").
// - `linesOf`: a trait to a line, for the dock's tray (z4's).
import type { TastePart, TasteRead } from "~/prototype/start/kit"
import { LOVED_ENOUGH } from "./loved"

/** A trait's column: the small words before it, its own words, and what follows them. Read across, it is the sentence. */
export type Segment = { key: string; ink: string; pre: string; word: string; post: string }

/** What follows a trait and belongs to it: its comma or full stop (dropped), and the noun it describes. */
const AFTER = /^([\s,.]*(?:stor(?:y|ies)\b)?[\s,.]*)([\s\S]*)$/
const wordsOnly = (text: string) => text.replace(/[,.]/g, " ").replace(/\s+/g, " ").trim()

/**
 * The sentence cut at its traits: "You go for dark, funny stories about money and class." becomes
 * [You go for / dark] [funny / stories] [about / money and class].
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

/** How far the taste is from one worth keeping, in a friend's words. */
export const countLine = (count: number) =>
	count === 0
		? "Three you loved make a taste worth keeping."
		: `${LOVED_ENOUGH - count === 1 ? "One more makes" : "Two more make"} a taste worth keeping.`
