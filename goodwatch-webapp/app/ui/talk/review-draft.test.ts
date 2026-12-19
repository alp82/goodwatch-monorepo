import assert from "node:assert/strict"
import test from "node:test"
import { destinationOf, draftAfterDelete, unchangedReview } from "./review-draft.ts"

const five = "Quiet, patient and very sad"

test("words go nowhere, to a private note, or to Talk by their count", () => {
	assert.equal(destinationOf("   "), "none")
	assert.equal(destinationOf("Loved it"), "private")
	assert.equal(destinationOf(five), "talk")
})

test("a private note long enough for Talk is a change even unchanged, so Post publishes it", () => {
	const note = { text: five, spoiler: false, state: "private" as const }
	assert.equal(unchangedReview(note, { text: five, spoiler: false }, true), false)
	const short = { text: "Loved it", spoiler: false, state: "private" as const }
	assert.equal(unchangedReview(short, { text: "Loved it ", spoiler: false }, true), true)
	const live = { text: five, spoiler: false, state: "live" as const }
	assert.equal(unchangedReview(live, { text: ` ${five}`, spoiler: false }, true), true)
	assert.equal(unchangedReview(live, { text: five, spoiler: true }, true), false)
	assert.equal(unchangedReview(null, { text: five, spoiler: false }, true), false)
})

test("Done on an unchanged private note saves nothing, so it is never published", () => {
	const note = { text: five, spoiler: false, state: "private" as const }
	assert.equal(unchangedReview(note, { text: ` ${five} `, spoiler: false }, false), true)
	// A change is still saved by Done.
	assert.equal(unchangedReview(note, { text: `${five} indeed`, spoiler: false }, false), false)
})

test("a delete empties the field, unless other words were written while it was on its way", () => {
	const review = { text: five, spoiler: true }
	assert.deepEqual(draftAfterDelete(review, review), { text: "", spoiler: false })
	assert.deepEqual(draftAfterDelete({ ...review }, review), { text: "", spoiler: false })
	const typed = { text: "Something new", spoiler: false }
	assert.deepEqual(draftAfterDelete(typed, review), typed)
	assert.deepEqual(draftAfterDelete({ text: five, spoiler: false }, review), {
		text: five,
		spoiler: false,
	})
})
