// A badge's colours: its duotone pair and the blends the page, the effects and the link preview draw with.
import test from "node:test"
import assert from "node:assert/strict"
import { INK, badgeHue, blend, mix, rgb } from "./badge-colours.ts"

test("colours blend the same way for the effects and the link preview", () => {
	assert.deepEqual(rgb("#0b0f19"), [11, 15, 25])
	assert.deepEqual(mix(rgb("#ffffff"), rgb(INK), 0.5), [133, 135, 140])
	assert.equal(blend("#ffffff", INK, 0.5), "rgb(133, 135, 140)")
	assert.equal(blend("#e11d48", INK, 1), "rgb(225, 29, 72)")
})

test("each badge has a light and a deep tone, repeating by catalogue order", () => {
	assert.deepEqual(badgeHue(0), ["#68efd5", "#0e9282"])
	assert.deepEqual(badgeHue(14), badgeHue(0))
})
