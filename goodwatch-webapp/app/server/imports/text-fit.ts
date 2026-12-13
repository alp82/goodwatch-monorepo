// Imported words (reviews, comments, Watcharr thoughts) go into indexed Crate TEXT columns, talk_post.body and
// user_score.review, which take at most 32 766 bytes of UTF-8. CJK text reaches that well before the import's
// 20 000-character cap, so the words are trimmed to fit on a character boundary: the member keeps the start of what
// they wrote (Talk keeps anything over its own limit private until shortened) and the row never fails.

/** A margin under Crate's 32 766-byte term limit. */
export const IMPORTED_TEXT_BYTES = 32_000
const IMPORTED_TEXT_CHARS = 20_000

export function fitImportedText(text: string, maxBytes = IMPORTED_TEXT_BYTES): string {
	const trimmed = text.trim()
	if (trimmed.length <= IMPORTED_TEXT_CHARS && Buffer.byteLength(trimmed, "utf8") <= maxBytes)
		return trimmed
	let out = ""
	let size = 0
	let chars = 0
	// By code point, so an emoji or other astral character is kept or dropped whole.
	for (const ch of trimmed) {
		const width = Buffer.byteLength(ch, "utf8")
		if (size + width > maxBytes || chars + ch.length > IMPORTED_TEXT_CHARS) break
		out += ch
		size += width
		chars += ch.length
	}
	return out.trimEnd()
}
