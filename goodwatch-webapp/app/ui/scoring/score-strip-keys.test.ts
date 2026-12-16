import assert from "node:assert/strict"
import { test } from "node:test"
import { blocksRepeat, stripKey, stripPress } from "./score-strip-keys.ts"

const key = (
	k: string,
	more: Partial<{ repeat: boolean; metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {},
) => ({
	key: k,
	repeat: false,
	metaKey: false,
	ctrlKey: false,
	altKey: false,
	...more,
})

test("a press on a key gives its score", () => {
	assert.deepEqual(stripPress(7, null, true), { type: "pick", score: 7 })
	assert.deepEqual(stripPress(7, 3, true), { type: "pick", score: 7 })
})

test("a press on the chosen key clears it where the host can clear", () => {
	assert.deepEqual(stripPress(7, 7, true), { type: "clear" })
})

test("without Clear, the chosen key gives the same score again", () => {
	assert.deepEqual(stripPress(7, 7, false), { type: "pick", score: 7 })
})

test("1 to 9 and 0 give their scores; 0 is 10", () => {
	for (let n = 1; n <= 9; n++)
		assert.deepEqual(stripKey(key(String(n)), null, null, true), { type: "pick", score: n })
	assert.deepEqual(stripKey(key("0"), 4, null, true), { type: "pick", score: 10 })
})

test("the chosen score's digit clears it where the host can clear, and gives it again where it can't", () => {
	assert.deepEqual(stripKey(key("8"), 8, null, true), { type: "clear" })
	assert.deepEqual(stripKey(key("0"), 10, null, true), { type: "clear" })
	assert.deepEqual(stripKey(key("8"), 8, null, false), { type: "pick", score: 8 })
})

test("Delete and Backspace clear a score, and do nothing with no score or no Clear", () => {
	for (const k of ["Delete", "Backspace"]) {
		assert.deepEqual(stripKey(key(k), 6, null, true), { type: "clear" })
		assert.equal(stripKey(key(k), null, null, true), null)
		assert.equal(stripKey(key(k), 6, null, false), null)
	}
})

test("arrows move the focus one key and stop at the ends; Home and End jump to 1 and 10", () => {
	assert.deepEqual(stripKey(key("ArrowRight"), null, 4, true), { type: "focus", score: 5 })
	assert.deepEqual(stripKey(key("ArrowLeft"), null, 4, true), { type: "focus", score: 3 })
	assert.deepEqual(stripKey(key("ArrowRight"), null, 10, true), { type: "focus", score: 10 })
	assert.deepEqual(stripKey(key("ArrowLeft"), null, 1, true), { type: "focus", score: 1 })
	assert.deepEqual(stripKey(key("Home"), 8, 6, true), { type: "focus", score: 1 })
	assert.deepEqual(stripKey(key("End"), 8, 6, true), { type: "focus", score: 10 })
})

test("arrows never save: they only move the focus, from the chosen score when no key has it", () => {
	assert.deepEqual(stripKey(key("ArrowRight"), 7, null, true), { type: "focus", score: 8 })
	assert.deepEqual(stripKey(key("ArrowRight"), null, null, true), { type: "focus", score: 1 })
})

test("a held key's repeat and keys with a modifier answer nothing", () => {
	assert.equal(stripKey(key("7", { repeat: true }), null, null, true), null)
	assert.equal(stripKey(key("Delete", { repeat: true }), 7, null, true), null)
	assert.equal(stripKey(key("7", { metaKey: true }), null, null, true), null)
	assert.equal(stripKey(key("7", { ctrlKey: true }), null, null, true), null)
	assert.equal(stripKey(key("7", { altKey: true }), null, null, true), null)
	assert.equal(stripKey(key("x"), null, null, true), null)
})

test("blocksRepeat stops held Enter, Space, digits, Delete and Backspace, never arrows or fresh presses", () => {
	for (const k of ["Enter", " ", "0", "7", "Delete", "Backspace"]) {
		assert.equal(blocksRepeat(key(k, { repeat: true })), true)
		assert.equal(blocksRepeat(key(k)), false)
	}
	for (const k of ["ArrowLeft", "ArrowRight", "Home", "End", "Tab", "Escape"])
		assert.equal(blocksRepeat(key(k, { repeat: true })), false)
})
