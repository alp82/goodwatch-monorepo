import assert from "node:assert/strict"
import test from "node:test"
import { destinationOf, unchangedReview } from "./review-draft.ts"

const five = "Quiet, patient and very sad"

test("words go nowhere, to a private note, or to Talk by their count", () => {
	assert.equal(destinationOf("   "), "none")
	assert.equal(destinationOf("Loved it"), "private")
	assert.equal(destinationOf(five), "talk")
})

test("a private note long enough for Talk is a change even unchanged, so Post publishes it", () => {
	const note = { text: five, spoiler: false, state: "private" as const }
	assert.equal(unchangedReview(note, { text: five, spoiler: false }), false)
	const short = { text: "Loved it", spoiler: false, state: "private" as const }
	assert.equal(unchangedReview(short, { text: "Loved it ", spoiler: false }), true)
	const live = { text: five, spoiler: false, state: "live" as const }
	assert.equal(unchangedReview(live, { text: ` ${five}`, spoiler: false }), true)
	assert.equal(unchangedReview(live, { text: five, spoiler: true }), false)
	assert.equal(unchangedReview(null, { text: five, spoiler: false }), false)
})
