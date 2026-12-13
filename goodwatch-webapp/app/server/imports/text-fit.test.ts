// Imported words go into indexed Crate TEXT columns (talk_post.body, user_score.review), which take at most 32 KB of
// UTF-8: longer text is trimmed to fit, never a failed row.
import assert from "node:assert/strict"
import { test } from "node:test"
import { IMPORTED_TEXT_BYTES, fitImportedText } from "./text-fit.ts"

const bytes = (text: string) => Buffer.byteLength(text, "utf8")

test("short text stays as it is, trimmed of spaces", () => {
	assert.equal(fitImportedText("  Loved it  "), "Loved it")
})

test("CJK text over 32 KB of UTF-8 is cut to fit, on a character boundary", () => {
	const long = "ネタバレ注意".repeat(4000) // 24 000 characters, 72 000 bytes
	const fitted = fitImportedText(long)
	assert.ok(bytes(fitted) <= IMPORTED_TEXT_BYTES)
	assert.ok(long.startsWith(fitted))
	assert.ok(fitted.length > 10_000)
})

test("an emoji at the cut is dropped whole, never split into a lone surrogate", () => {
	const fitted = fitImportedText("a" + "😀".repeat(10_000), 7)
	assert.equal(fitted, "a😀")
	assert.doesNotMatch(fitImportedText("😀".repeat(30_000)), /[\uD800-\uDBFF]$/)
})

test("ASCII keeps the 20 000-character cap", () => {
	assert.equal(fitImportedText("x".repeat(25_000)).length, 20_000)
})
