import assert from "node:assert/strict"
import { test } from "node:test"
import { ago, change, count, rangeOf, savedText, shortDay } from "./days.ts"

const TODAY = 20806
test("days read as words when they are recent and as a month when they aren't", () => {
	assert.equal(shortDay(TODAY), "Dec 19")
	assert.deepEqual(
		[0, 1, 44, 45].map((n) => ago(TODAY - n, TODAY)),
		["Today", "Yesterday", "44 days ago", "Nov 2026"],
	)
})
test("a range compares with the one before it, and only when that one is whole and not empty", () => {
	assert.deepEqual(change([1, 1, 2, 2], 2), { now: 4, percent: 100 })
	assert.deepEqual(change([1, 2, 2], 2), { now: 4, percent: null })
	assert.deepEqual(change([0, 0, 2, 2], 2), { now: 4, percent: null })
})
test("an unknown range is 30 days", () => {
	assert.equal(rangeOf(new URLSearchParams("days=90")), 90)
	assert.equal(rangeOf(new URLSearchParams("days=12")), 30)
})
test("saves and counts", () => {
	assert.equal(
		savedText({ ratings: 1, want: 2, skips: 1200 }),
		"1 rating, 2 Want to See, 1,200 skips",
	)
	assert.equal(count(8.46), "8.5")
})
