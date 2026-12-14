// A trope's TV Tropes description as prose for its page header. `proseOf` picks the paragraphs worth reading (the
// plain description: blank lines between paragraphs); `tiersOf` says how much of them shows before "Read more" on a
// phone and on a wider screen, never ending a part inside a link. Pure.
import type { Emphasis, Held } from "./markup"
import { sentencesOf } from "./opening"
import { linksWithin, sentenceRanges } from "./text-links"

/** The prose never runs past about this many characters, in whole paragraphs. */
export const PROSE_CHARS = 1500
/** How many characters of the description are read for it. */
export const PROSE_READ = 4000

// Wiki housekeeping: lists of related tropes that read poorly without their links, and notes to editors.
const HOUSEKEEPING =
	/^(?:compare|contrast|see also|see |not to be confused|sub-?tropes?|super-?tropes?|sister tropes?|related tropes?|examples?\b|please |note[:,]|no real life|as (?:this|a) |this (?:is an? |trope is )?(?:death|ending|spoiler)|beware|warning|spoilers?\b|truth in television|may overlap|often overlaps|can overlap|a (?:sub|super|sister)[- ]?trope|(?:this|these|the following) (?:page|trope|item|example)s? )/i
const BOILERPLATE = /^(?:This|The following) (?:page|trope) /i

/** Straight quotes and apostrophes as the typographic ones, so quoted lines read as quotes. */
export function curly(text: string): string {
	return text
		.replace(/(^|[\s([{—–-])"/g, "$1“")
		.replace(/"/g, "”")
		.replace(/(^|[\s([{—–“-])'/g, "$1‘")
		.replace(/'/g, "’")
		.replace(/\.\.\./g, "…")
}

/**
 * The description's leading paragraphs: from the first one that says something (not "This page..."), up to the first
 * housekeeping paragraph or about PROSE_CHARS characters. A long first paragraph is cut at a sentence end.
 */
export function proseOf(description: string | null | undefined): string[] {
	if (!description) return []
	const paragraphs = description
		.split(/\n\s*\n/)
		.map((p) => p.replace(/\s+/g, " ").trim())
		.filter(Boolean)
	const start = paragraphs.findIndex((p) => p.length > 60 && !BOILERPLATE.test(p))
	if (start < 0) return []
	const out: string[] = []
	let total = 0
	for (const p of paragraphs.slice(start)) {
		if (out.length && (HOUSEKEEPING.test(p) || total + p.length > PROSE_CHARS)) break
		if (p.length > PROSE_CHARS) {
			let cut = ""
			for (const s of sentencesOf(p)) {
				if (cut && cut.length + 1 + s.length > PROSE_CHARS) break
				cut += cut ? ` ${s}` : s
			}
			out.push(cut)
			break
		}
		out.push(p)
		total += p.length
	}
	return out.map(curly)
}

/** 0: always shown. 1: shown from tablets up. 2: behind "Read more" everywhere. */
export type Tier = 0 | 1 | 2

export interface ProseSentence<L> {
	text: string
	tier: Tier
	/** The sentence's links, in its own offsets. */
	links: L[]
	/** Our own text's emphasis and spoilers, in the sentence's offsets. */
	em: Emphasis[]
	spoilers: Held[]
}

/** How many whole sentences fit a budget; at least the first. A short rest isn't worth a "Read more". */
function within(sentences: string[], budget: number): number {
	let n = 0
	let chars = 0
	for (const s of sentences) {
		if (n && chars + s.length > budget) break
		chars += s.length + 1
		n++
	}
	const rest = sentences.slice(n).reduce((a, s) => a + s.length + 1, 0)
	return rest < 140 ? sentences.length : n
}

/**
 * Each paragraph as sentences with their tier and marks (`links[k]`, `marks.em[k]`, `marks.spoilers[k]` in paragraph
 * k's offsets). `phone` and `wide`: how many characters show before "Read more". A sentence never ends inside a link,
 * an emphasis or a spoiler, so the cuts never split one.
 */
export function tiersOf<L extends readonly [number, number, ...unknown[]]>(
	paragraphs: readonly string[],
	links: readonly (readonly L[] | undefined)[],
	{ phone, wide }: { phone: number; wide: number },
	marks: { em?: readonly (readonly Emphasis[])[]; spoilers?: readonly (readonly Held[])[] } = {},
): ProseSentence<L>[][] {
	const parts = paragraphs.map((p, k) => {
		const em = marks.em?.[k] ?? []
		const spoilers = marks.spoilers?.[k] ?? []
		const whole = [...(links[k] ?? []), ...em, ...spoilers]
		return sentenceRanges(p, sentencesOf(p), whole).map(([a, b]) => ({
			text: p.slice(a, b),
			links: linksWithin(links[k], a, b),
			em: linksWithin(em, a, b),
			spoilers: linksWithin(spoilers, a, b),
		}))
	})
	const flat = parts.flat().map((s) => s.text)
	const small = within(flat, phone)
	const large = Math.max(small, within(flat, wide))
	let i = 0
	return parts.map((sentences) =>
		sentences.map((s) => {
			const at = i++
			return { ...s, tier: (at < small ? 0 : at < large ? 1 : 2) as Tier }
		}),
	)
}
