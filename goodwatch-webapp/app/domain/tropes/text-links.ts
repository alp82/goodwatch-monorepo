// The links TV Tropes sets inside a trope text, laid over the text the site shows. Pure: browser and server.
//
// Every surface keeps the string it shows (an opening cut at a sentence, a write-up's first point, a paragraph run).
// A `Source` is the same words with their links: a description document's block, or a write-up's HTML. `overlay`
// walks both and gives the links back in the shown string's own offsets, so whatever cut or tidied the string, the
// offsets are right; a link the cut went through is left out rather than split. `resolveLinks` then keeps the links
// that lead to a trope page of ours.

/** `[start, end)` in UTF-16 units of the text, and the TV Tropes Main page it names ("OhCrap"). */
export type TextLink = [start: number, end: number, page: string]

/** A link to one of our trope pages: `[start, end)`, the trope's address segment, and its group color. */
export type TropeLinkTo = [start: number, end: number, slug: string, color: string]

export interface Source {
	text: string
	/** Every link to a Main page, in order, each trimmed to its words. Links elsewhere never become ours. */
	links: TextLink[]
}

const MAIN = /\/pmwiki\/pmwiki\.php\/Main\/([A-Za-z0-9]+)(?:[?#].*)?$/

/** The Main page a TV Tropes address names; null for a work, a creator, another namespace or anything else. */
export const mainPageOf = (href: string): string | null => MAIN.exec(href)?.[1] ?? null

const isSpace = (c: string) => c === " " || c === "\n" || c === "\t" || c === "\r" || c === " "

function trimmed(text: string, start: number, end: number): [number, number] {
	let a = start
	let b = end
	while (a < b && isSpace(text[a])) a++
	while (b > a && isSpace(text[b - 1])) b--
	return [a, b]
}

function mainLink(text: string, start: number, end: number, href: string): TextLink | null {
	const page = mainPageOf(href)
	if (!page) return null
	const [a, b] = trimmed(text, start, end)
	return b > a ? [a, b, page] : null
}

/** A description document's paragraph or list item (links as full TV Tropes addresses) as a source. */
export function sourceOfBlock(block: { text: string; links?: [number, number, string][] }): Source {
	return {
		text: block.text,
		links: (block.links ?? []).flatMap(([s, e, href]) => {
			const link = mainLink(block.text, s, e, href)
			return link ? [link] : []
		}),
	}
}

/** Every paragraph and list item of a description document as a source, in order. */
export function sourcesOfDoc(
	blocks: readonly (
		| { kind: "p" | "heading"; text: string; links?: [number, number, string][] }
		| { kind: "list"; items: { text: string; links?: [number, number, string][] }[] }
	)[],
): Source[] {
	return blocks.flatMap((b) =>
		b.kind === "p" ? [sourceOfBlock(b)] : b.kind === "list" ? b.items.map(sourceOfBlock) : [],
	)
}

const OPEN = ""
const CLOSE = ""

/**
 * A write-up's HTML as a source: its text as `toText` reads it (tags gone, entities read) with the anchors kept as
 * ranges.
 */
export function sourceOfHtml(html: string, toText: (html: string) => string): Source {
	const hrefs: string[] = []
	const marked = html
		.replace(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (_, a, b) => {
			hrefs.push(a ?? b ?? "")
			return ` ${OPEN}`
		})
		.replace(/<\/a\s*>/gi, `${CLOSE} `)
	let text = ""
	const links: TextLink[] = []
	let n = 0
	let open = -1
	let href = ""
	for (const ch of toText(marked)) {
		if (ch === OPEN) {
			open = text.length
			href = hrefs[n++] ?? ""
		} else if (ch === CLOSE) {
			const link = open >= 0 ? mainLink(text, open, text.length, href) : null
			if (link) links.push(link)
			open = -1
		} else text += ch
	}
	return { text, links }
}

const DOUBLE = new Set(['"', "“", "”"])
const SINGLE = new Set(["'", "‘", "’"])
/** The same character, give or take its case and the typographic quotes the prose is set with. */
function same(a: string, b: string): boolean {
	if (a === b) return true
	if (DOUBLE.has(a)) return DOUBLE.has(b)
	if (SINGLE.has(a)) return SINGLE.has(b)
	return a.toLowerCase() === b.toLowerCase()
}

interface Hit {
	links: TextLink[]
	/** Where the walk stopped in the source, for the text that follows. */
	end: number
}

/**
 * The source's links in the offsets of `shown`, a text made from the source from `from` on: cut somewhere, its spaces
 * tidied, its quotes curled, its first letter raised. Null when the two don't read the same.
 */
function overlayFrom(shown: string, source: Source, from: number): Hit | null {
	const t = source.text
	// Source offset → offset in `shown`, for the characters both have.
	const at = new Map<number, number>()
	let i = 0
	let j = from
	while (i < shown.length) {
		const a = shown[i]
		if (j >= t.length) {
			if (isSpace(a) || a === "…") {
				i++
				continue
			}
			return null
		}
		const b = t[j]
		if (same(a, b)) {
			at.set(j, i)
			i++
			j++
		} else if (isSpace(b)) j++
		else if (isSpace(a)) i++
		else if (a === "…" && t.startsWith("...", j)) {
			at.set(j, i)
			at.set(j + 2, i)
			i++
			j += 3
		}
		// A cut marks its end.
		else if (a === "…" && i === shown.length - 1) i++
		// TV Tropes' "invoked" icon label and the wiki's own spoiler marks are taken out of what is shown.
		else if (t.startsWith("invoked", j)) j += 7
		else if (t.startsWith("[[spoiler:", j)) j += 10
		else if (t.startsWith("]]", j)) j += 2
		else return null
	}
	const links: TextLink[] = []
	for (const [s, e, page] of source.links) {
		if (s < from || e > j) continue
		const a = at.get(s)
		const b = at.get(e - 1)
		if (a === undefined || b === undefined || b < a) continue
		links.push([a, b + 1, page])
	}
	return { links, end: j }
}

const WORD = /[\p{L}\p{N}]/u

/** Where a text starts in a source, at or after `from`, with its links; null when the source doesn't read like it. */
export function locate(shown: string, source: Source, from = 0): Hit | null {
	const text = shown.trim()
	if (!text) return null
	const lead = shown.length - shown.trimStart().length
	const t = source.text
	for (let j = from; j < t.length; j++) {
		if (!same(text[0], t[j])) continue
		// A text starts where a word does.
		if (j > 0 && WORD.test(t[j - 1]) && WORD.test(t[j])) continue
		const hit = overlayFrom(text, source, j)
		if (hit)
			return lead
				? { links: hit.links.map(([s, e, x]) => [s + lead, e + lead, x]), end: hit.end }
				: hit
	}
	return null
}

/** The links of a text that starts anywhere in one of the sources; none when no source reads like it. */
export function overlay(shown: string, sources: readonly Source[]): TextLink[] {
	for (const source of sources) {
		if (!source.links.length) continue
		const hit = locate(shown, source)
		if (hit) return hit.links
	}
	return []
}

/** The links inside `[from, to)`, in that part's own offsets. One that crosses an edge is left out, never split. */
export function linksWithin<L extends readonly [number, number, ...unknown[]]>(
	links: readonly L[] | undefined,
	from: number,
	to: number,
): L[] {
	const out: L[] = []
	for (const link of links ?? [])
		if (link[0] >= from && link[1] <= to)
			out.push([link[0] - from, link[1] - from, ...link.slice(2)] as unknown as L)
	return out
}

/** Our trope pages for the links that have one (`target`); the others stay plain text. */
export function resolveLinks(
	links: readonly TextLink[] | undefined,
	target: (page: string) => { slug: string; color: string } | null,
): TropeLinkTo[] {
	const out: TropeLinkTo[] = []
	for (const [s, e, page] of links ?? []) {
		const to = target(page)
		if (to) out.push([s, e, to.slug, to.color])
	}
	return out
}

/** The text as plain and linked runs, in order. Links out of order or out of bounds are dropped. */
export function linkRuns<L extends readonly [number, number, ...unknown[]]>(
	text: string,
	links: readonly L[] | undefined,
): { at: number; text: string; link: L | null }[] {
	const out: { at: number; text: string; link: L | null }[] = []
	let at = 0
	for (const link of links ?? []) {
		const [s, e] = link
		if (s < at || e > text.length || e <= s) continue
		if (s > at) out.push({ at, text: text.slice(at, s), link: null })
		out.push({ at: s, text: text.slice(s, e), link })
		at = e
	}
	if (at < text.length) out.push({ at, text: text.slice(at), link: null })
	return out
}

/** Sentence ranges of a text whose sentences are `sentences` in order; one that would end inside a link runs on. */
export function sentenceRanges(
	text: string,
	sentences: readonly string[],
	links: readonly (readonly [number, number, ...unknown[]])[],
): [number, number][] {
	const out: [number, number][] = []
	let at = 0
	let start = -1
	for (const s of sentences) {
		const found = text.indexOf(s, at)
		if (found < 0) return [[0, text.length]]
		if (start < 0) start = found
		const end = found + s.length
		at = end
		if (links.some(([a, b]) => a < end && b > end)) continue
		out.push([start, end])
		start = -1
	}
	if (start >= 0) out.push([start, text.length])
	return out
}
