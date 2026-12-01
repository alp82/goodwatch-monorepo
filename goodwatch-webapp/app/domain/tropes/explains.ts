// Whether TV Tropes' opening says by itself what a trope is. Pure.
import { openingOf, sentencesOf } from "./opening"

// A last sentence that leads into a list or trails off ("the three defining criteria are:").
const DANGLING =
	/(?::|…|\.\.\.)$|\b(?:reasons? for this|as follows|the following|(?:several|many|various|number of|couple of) (?:ways|reasons|types|kinds|forms|variations|versions))\b[^.]*\.?$/i
// A first sentence that tells a story or talks to the reader, where a definition should be.
const STORY =
	/\b(?:you|your|you're|you've|we|we're|we've|our|us|alice|bob|imagine|picture|let's|i|my|me|suppose)\b|[?!]|\bha[sd] been\b|^so\b/i
// A first sentence about the craft ("Building up suspense without boring the audience is not easy.").
const CRAFT = /\b(?:is|are) (?:not |never )?(?:easy|hard|difficult|tricky|a funny thing)\b/i
// How a definition starts: "A fight that...", "When a bad guy...", "This is when...", "Using ...".
const DEFINES =
	/^(?:(?:this|it) (?:is|occurs|happens|refers|describes|covers|trope)|when |whenever |the act of |refers to |sometimes,? (?:an? |the |when )|(?:an?|any|the|two|three|someone|something|somebody|one|characters?|using|having|being|non-[a-z]+|[a-z]+ing)\b)/i
const ENDED = /[.!?…]["”’')\]]*\.?$/

const flat = (text: string) =>
	text
		.replace(/^(?:the|an?)\s+/i, "")
		.toLowerCase()
		.replace(/[^a-z0-9]/g, "")

/**
 * The opening of a trope's description, when it explains the trope: it starts with the trope's name or the way a
 * definition starts, not with a story, a quote or a question, and it doesn't end by leading into a list. Null
 * otherwise: our one-liner then stands alone. `head`: how the description's first paragraph starts; it may stop
 * mid-sentence.
 */
export function explainedOpening(label: string, head: string | null | undefined): string | null {
	if (!head) return null
	const cut = !ENDED.test(head)
	const opening = openingOf(head, cut)
	const sentences = sentencesOf(opening)
	// The one sentence there is was cut off.
	if (cut && !ENDED.test(opening)) return null
	while (sentences.length && DANGLING.test(sentences[sentences.length - 1])) sentences.pop()
	const first = sentences[0]
	if (!first || /^["“”'‘’([—–-]/.test(first) || STORY.test(first) || CRAFT.test(first)) return null
	const name = flat(label)
	const named = name.length >= 4 && flat(first).startsWith(name)
	if (!named && !DEFINES.test(first)) return null
	const kept = [first]
	for (const s of sentences.slice(1)) {
		if (STORY.test(s)) break
		kept.push(s)
	}
	const out = kept.join(" ")
	return out.length >= 40 ? out : null
}
