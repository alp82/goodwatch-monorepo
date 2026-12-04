// The taste read (domain/taste-read.ts) shaped for the page: its sentence cut into one column per trait, and its
// traits as the words the dock's pill shows. Pure.
import type { TasteRead } from "../../../domain/taste-read.ts"

/** One trait's column: the sentence's small words before it, its own words, and what follows ("stories"). */
export type Segment = { key: string; ink: string; pre: string; word: string; post: string }

/** What follows a trait and belongs to it: its comma or full stop (dropped), and the noun it describes. */
const AFTER = /^([\s,.]*(?:stor(?:y|ies)\b)?[\s,.]*)([\s\S]*)$/
const wordsOnly = (text: string) => text.replace(/[,.]/g, " ").replace(/\s+/g, " ").trim()

/** The ink of a trait the read has no color for. */
const PLAIN_INK = "#e5e7eb"

/**
 * The sentence cut at its traits: "You go for dark, funny stories about money and class." becomes
 * [You go for / dark] [funny / stories] [about / money and class]. Read across, the columns say the same.
 */
export function segmentsOf(read: Pick<TasteRead, "traits" | "sentence">): Segment[] {
	const hue = new Map(read.traits.map((trait) => [trait.key, trait.hue]))
	const out: Segment[] = []
	let plain = ""
	for (const part of read.sentence.parts) {
		if (!part.trait || out.some((segment) => segment.key === part.trait)) {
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
		out.push({
			key: part.trait,
			ink: hue.get(part.trait) ?? PLAIN_INK,
			pre: pre.trim(),
			word: part.text,
			post: "",
		})
		plain = ""
	}
	const last = out[out.length - 1]
	if (last) last.post = wordsOnly(plain)
	return out
}

/** A trait as the dock shows it: its color, its words as the sentence says them, and its short name. */
export type TraitWord = { key: string; ink: string; words: string; label: string }

/** The read's traits in the sentence's order, each with the words the sentence uses for it ("politics"). */
export function wordsOf(read: Pick<TasteRead, "traits" | "sentence">): TraitWord[] {
	return read.traits.map((trait) => ({
		key: trait.key,
		ink: trait.hue,
		words:
			read.sentence.parts.find((part) => part.trait === trait.key)?.text ??
			trait.label.toLowerCase(),
		label: trait.label,
	}))
}

/** How large trait words stand (the sheet's `[data-start-size]`): a long one wraps, smaller. */
export type WordSize = "full" | "mid" | "small" | "tiny"

const sizeBy = (words: readonly string[], steps: readonly [number, number, number]): WordSize => {
	const longest = Math.max(0, ...words.map((word) => word.length))
	return longest <= steps[0]
		? "full"
		: longest <= steps[1]
			? "mid"
			: longest <= steps[2]
				? "small"
				: "tiny"
}

/** In the page's taste band, where a column is wide. */
export const bandWordSize = (segments: readonly Segment[]) =>
	sizeBy(
		segments.map((segment) => segment.word),
		[16, 22, 28],
	)

/** In the dock's tray and sheet, where a column is narrow. */
export const trayWordSize = (segments: readonly Segment[]) =>
	sizeBy(
		segments.map((segment) => segment.word),
		[10, 16, 26],
	)
