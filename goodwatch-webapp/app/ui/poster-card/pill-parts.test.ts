import assert from "node:assert/strict"
import { test } from "node:test"
import { pillParts } from "./pill-parts.ts"

test("your score never shows alone: GoodWatch beside it at every size", () => {
	const parts = pillParts("auto", true, true, false)
	assert.equal(parts.gw, "")
	for (const size of ["S", "M", "L"] as const)
		assert.equal(pillParts(size, true, true, true).gw, "")
	assert.equal(parts.mark, "")
	assert.equal(parts.logo, "hidden")
})

test("in a card without your score, GoodWatch always and the icon at every width", () => {
	const parts = pillParts("auto", false, true, true)
	assert.equal(parts.gw, "")
	assert.equal(parts.mark, "")
	assert.equal(parts.logo, "hidden", "no logo beside the icon")
	assert.equal(pillParts("auto", false, true, false).logo, "score-logo")
})

test("a card's pill with only an icon stays visible under 7.5rem", () => {
	assert.equal(pillParts("auto", false, false, true).pill, "")
	assert.equal(pillParts("auto", true, false, false).pill, "")
})

test("a compact scored poster puts the status beneath the numbers", () => {
	const parts = pillParts("auto", true, true, true)
	assert.match(parts.mark, /inline-flex/)
	assert.match(parts.mark, /top-full/)
	assert.equal(parts.pill, "relative")
})

test("a card hides the you label visually under 6.5rem, a fixed size never", () => {
	assert.equal(pillParts("auto", true, true, false).label, "sr-only @min-[6.5rem]/card:not-sr-only")
	assert.equal(pillParts("M", true, true, true).label, "")
})

test("fixed sizes keep every part", () => {
	assert.deepEqual(pillParts("L", true, true, true), {
		gw: "",
		mark: "",
		label: "",
		logo: "h-3.5",
		pill: "",
	})
	const s = pillParts("S", true, true, true)
	assert.equal(s.gw, "")
	assert.equal(s.mark, "")
})
