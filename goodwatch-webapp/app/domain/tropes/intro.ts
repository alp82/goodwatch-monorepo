import { type Emphasis, type Held, parseMarkup } from "./markup"
import { openingOf, sentencesOf } from "./opening"
import { curly, proseOf } from "./prose"
import { type TextLink, linksWithin } from "./text-links"

const OPENING_READ = 900

/** The first paragraph that says something, cut at a sentence end; `raw` may stop mid-sentence. */
function openingOfRaw(raw: string): string | null {
	const para = raw
		.split(/\n\s*\n/)
		.map((p) => p.replace(/\s+/g, " ").trim())
		.find((p) => p.length > 60 && !/^(?:This|The following) (?:page|trope) /i.test(p))
	if (!para) return null
	// The read stops at OPENING_READ characters: the last paragraph's last sentence may be cut off.
	const cut = raw.length >= OPENING_READ && raw.replace(/\s+/g, " ").trim().endsWith(para)
	return openingOf(para, cut)
}

/** Our own paragraph's marks, in the offsets of its plain text (domain/tropes/markup.ts). */
export interface ProseMarks {
	links: TextLink[]
	em: Emphasis[]
	spoilers: Held[]
}

export interface TropeIntro {
	source: "goodwatch" | "tv-tropes"
	/** The first sentences, as plain text. Never any of a spoiler: it is also the page's meta description. */
	opening: string | null
	prose: string[]
	/** Our own text only: each paragraph's marks, and the opening's links (it never holds a spoiler). */
	marks?: { prose: ProseMarks[]; openingLinks: TextLink[] }
}

/** The opening of our first paragraph: whole sentences that end before its first spoiler, or none. */
function ownOpening(text: string, marks: ProseMarks): TropeIntro["opening"] {
	const held = marks.spoilers[0]?.[0]
	if (held === undefined) return openingOf(text) || null
	const before = text.slice(0, held)
	const sentences = sentencesOf(before.trim())
	// A spoiler that starts inside the first sentence leaves no opening.
	if (sentences.length < 2 && !/[.!?…]["”’')\]]*\s*$/.test(before)) return null
	return openingOf(before, !/[.!?…]["”’')\]]*\s*$/.test(before)) || null
}

/** One source for both layouts. Our descriptions are editorial paragraphs in the four-mark format. */
export function tropeIntro(raw: string, original?: string): TropeIntro {
	if (original?.trim()) {
		const parsed = original
			.trim()
			.split(/\n\s*\n/)
			// Ellipses first: "..." to "…" changes the length, the quotes after it don't.
			.map((p) =>
				parseMarkup(
					p
						.replace(/\s+/g, " ")
						.trim()
						.replace(/\.\.\./g, "…"),
				),
			)
			.map((p) => ({ ...p, text: curly(p.text) }))
		const prose = parsed.map((p) => p.text)
		const opening = ownOpening(prose[0], parsed[0])
		const end = opening?.endsWith("…") ? opening.length - 1 : (opening?.length ?? 0)
		// openingOf may drop a leading "…" or raise a first letter: then its offsets aren't the paragraph's.
		const aligned = Boolean(opening) && prose[0].startsWith(opening!.slice(0, end))
		return {
			source: "goodwatch",
			opening,
			prose,
			marks: {
				prose: parsed.map(({ links, em, spoilers }) => ({ links, em, spoilers })),
				openingLinks: aligned ? linksWithin(parsed[0].links, 0, end) : [],
			},
		}
	}
	return {
		source: "tv-tropes",
		opening: openingOfRaw(raw.slice(0, OPENING_READ)),
		prose: proseOf(raw),
	}
}

export function showsTvTropesProse(intro: TropeIntro, layout: "full" | "short"): boolean {
	return (
		intro.source === "tv-tropes" &&
		(layout === "full" ? intro.prose.length > 0 : Boolean(intro.opening))
	)
}

/** Whether a layout shows intro text of either source: our own as much as TV Tropes'. */
export function showsIntro(intro: TropeIntro, layout: "full" | "short"): boolean {
	return layout === "full" ? intro.prose.length > 0 : Boolean(intro.opening)
}
