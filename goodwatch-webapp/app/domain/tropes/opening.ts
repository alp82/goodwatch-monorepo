// A trope description's opening, cut at sentence ends. It always starts where the paragraph starts and never skips
// text: a sentence may end inside a quote or bracket (`"Follow that car!".`), and "etc.," or "e.g." ends none. Pure.

/** The opening stays within about this many characters, but always has one whole sentence. */
const OPENING_CHARS = 280
/** One sentence longer than this is cut at a word. */
const LONGEST = 420

const ABBREVIATION =
	/(?:^|[\s("“])(?:e\.g|i\.e|etc|vs|cf|mr|mrs|ms|dr|st|jr|sr|no|vol|approx|[a-z])\.$/i
// After an end mark (and any closing quotes or brackets), before something a sentence can start with.
const BOUNDARY = /(?<=[.!?…]["”’')\]]*\.?)\s+(?=["“‘'([]*[\p{Lu}\p{N}])/gu

export function sentencesOf(paragraph: string): string[] {
	const out: string[] = []
	let from = 0
	for (const m of paragraph.matchAll(BOUNDARY)) {
		const sentence = paragraph.slice(from, m.index)
		if (ABBREVIATION.test(sentence)) continue
		out.push(sentence)
		from = m.index + m[0].length
	}
	out.push(paragraph.slice(from))
	return out.filter(Boolean)
}

/** The first whole sentences of a paragraph. `cut`: the text was cut off, so its last sentence may be incomplete. */
export function openingOf(paragraph: string, cut = false): string {
	const text = paragraph
		.replace(/\s+/g, " ")
		.replace(/^[\s.…]+/, "")
		.trim()
	const sentences = sentencesOf(text)
	if (cut && sentences.length > 1) sentences.pop()
	let out = sentences[0] ?? ""
	for (const s of sentences.slice(1)) {
		if (out.length + 1 + s.length > OPENING_CHARS) break
		out += ` ${s}`
	}
	if (out.length > LONGEST) out = `${out.slice(0, LONGEST).replace(/\s+\S*$/, "")}…`
	// A first letter left lowercase by a leading "..." starts the sentence now.
	return out.replace(/^\p{Ll}/u, (c) => c.toUpperCase())
}
