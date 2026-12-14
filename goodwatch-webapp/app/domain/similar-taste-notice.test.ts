import assert from "node:assert/strict"
import { test } from "node:test"
import { owesSimilarTasteNotice } from "./profile.ts"
test("the strip waits for the older notice and stays until acknowledgement", () => {
	assert.equal(owesSimilarTasteNotice(null, false, false), false)
	assert.equal(owesSimilarTasteNotice("ana", true, false), false)
	// Scores always show (Q97), so every member with a handle is in Similar taste.
	assert.equal(owesSimilarTasteNotice("ana", false, false), true)
	assert.equal(owesSimilarTasteNotice("ana", false, true), false)
})
