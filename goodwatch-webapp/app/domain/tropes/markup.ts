// GoodWatch's own trope descriptions (server/browse/trope-descriptions.server.ts) are written in a four-mark subset of
// Markdown: `[anchor](Main/PageId)` links to another trope by its TV Tropes page id, `*italics*`, `**bold**` and
// `||spoiler||`. Nothing else: no headings, lists, quotes, raw addresses or HTML. Pure: browser and server.
//
// `parseMarkup` reads one paragraph into its plain text plus the marks as ranges of that text, so every reader of the
// prose (the opening, the sitemap's check, the sentence tiers) keeps working on plain text. A link is one piece: no
// spoiler starts or ends inside its anchor, though its anchor may set words in italics or bold, closed inside it (TV
// Tropes' own anchors do: `[Who the hell is *this* guy?](Main/SpannerInTheWorks)`). Emphasis and links may sit inside
// a spoiler. A mark left open is read as the literal characters, so a typo shows as text rather than hiding the rest
// of the paragraph.
import type { TextLink } from "./text-links"

/** `[start, end)` of the text set in italics ("i") or bold ("b"). */
export type Emphasis = [start: number, end: number, kind: "i" | "b"]
/** `[start, end)` of the text held back as a spoiler. */
export type Held = [start: number, end: number]

export interface MarkedText {
	text: string
	links: TextLink[]
	em: Emphasis[]
	spoilers: Held[]
}

/** Read in this order: a whole link, then the toggles. A lone `*` or `|` that is no mark stays as it is. */
const TOKEN = /\[([^\]\n]+)\]\(Main\/([A-Za-z0-9]+)\)|\*\*|\*|\|\|/g
/** Emphasis inside a link's anchor: closed where it opens. */
const ANCHOR_EM = /\*\*(.+?)\*\*|\*(.+?)\*/g

/** An anchor's words, and its emphasis in their offsets. */
function anchorOf(raw: string): { text: string; em: Emphasis[] } {
	let text = ""
	let at = 0
	const em: Emphasis[] = []
	for (const m of raw.matchAll(ANCHOR_EM)) {
		text += raw.slice(at, m.index)
		const words = m[1] ?? m[2]
		em.push([text.length, text.length + words.length, m[1] !== undefined ? "b" : "i"])
		text += words
		at = m.index + m[0].length
	}
	return { text: text + raw.slice(at), em }
}

type Toggle = "**" | "*" | "||"

function read(source: string, literal: ReadonlySet<number>): MarkedText | { open: number } {
	let text = ""
	let at = 0
	const links: TextLink[] = []
	const em: Emphasis[] = []
	const spoilers: Held[] = []
	const open = new Map<Toggle, { token: number; from: number }>()
	for (const m of source.matchAll(TOKEN)) {
		const token = m.index
		if (literal.has(token)) continue
		text += source.slice(at, token)
		at = token + m[0].length
		if (m[1] !== undefined) {
			const anchor = anchorOf(m[1])
			const from = text.length
			for (const [a, b, kind] of anchor.em) em.push([from + a, from + b, kind])
			links.push([from, from + anchor.text.length, m[2]])
			text += anchor.text
			continue
		}
		const mark = m[0] as Toggle
		const was = open.get(mark)
		if (!was) {
			open.set(mark, { token, from: text.length })
			continue
		}
		open.delete(mark)
		// An empty mark (`****`) holds nothing.
		if (was.from === text.length) continue
		if (mark === "||") spoilers.push([was.from, text.length])
		else em.push([was.from, text.length, mark === "**" ? "b" : "i"])
	}
	const first = Math.min(...[...open.values()].map((o) => o.token))
	if (Number.isFinite(first)) return { open: first }
	text += source.slice(at)
	const byStart = (a: readonly [number, ...unknown[]], b: readonly [number, ...unknown[]]) =>
		a[0] - b[0]
	return { text, links, em: em.sort(byStart), spoilers: spoilers.sort(byStart) }
}

/** One paragraph's plain text and its marks. */
export function parseMarkup(source: string): MarkedText {
	const literal = new Set<number>()
	for (;;) {
		const out = read(source, literal)
		if (!("open" in out)) return out
		literal.add(out.open)
	}
}

/** What a stored description fails on, for the store's own check; empty when every mark is closed and in the subset. */
export function markupProblems(source: string): string[] {
	const out: string[] = []
	for (const [k, p] of source.split(/\n\s*\n/).entries()) {
		const parsed = parseMarkup(p)
		const rest = p.replace(TOKEN, "")
		const plain = p.replace(TOKEN, (_, anchor?: string) => (anchor ? anchorOf(anchor).text : ""))
		if (parsed.text.length !== plain.length) out.push(`paragraph ${k + 1}: a mark left open`)
		for (const [, anchor] of p.matchAll(TOKEN))
			if (anchor && /\*|\|\|/.test(anchorOf(anchor).text))
				out.push(`paragraph ${k + 1}: a stray mark in the link text "${anchor}"`)
		if (/[*[\]]|\|\||^\s*(?:#|[-+] |\d+\. |>)|https?:\/\/|<[a-z/]/im.test(rest))
			out.push(`paragraph ${k + 1}: markup outside the four marks`)
	}
	return out
}

/** A run of text with the emphasis over it: `at` in the offsets the ranges use. */
export interface EmPiece {
	at: number
	text: string
	i: boolean
	b: boolean
}

/** `text` (which starts at `from` in the ranges' offsets) cut where emphasis starts or ends. */
export function emPieces(text: string, em: readonly Emphasis[] | undefined, from = 0): EmPiece[] {
	const to = from + text.length
	const cuts = new Set([from, to])
	for (const [s, e] of em ?? []) {
		if (s > from && s < to) cuts.add(s)
		if (e > from && e < to) cuts.add(e)
	}
	const points = [...cuts].sort((a, b) => a - b)
	const out: EmPiece[] = []
	for (let k = 0; k + 1 < points.length; k++) {
		const [a, b] = [points[k], points[k + 1]]
		const over = (kind: "i" | "b") => (em ?? []).some(([s, e, w]) => w === kind && s <= a && e >= b)
		out.push({ at: a, text: text.slice(a - from, b - from), i: over("i"), b: over("b") })
	}
	return out
}
