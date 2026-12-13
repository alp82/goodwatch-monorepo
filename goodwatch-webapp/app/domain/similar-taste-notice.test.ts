import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, owesSimilarTasteNotice } from "./profile.ts"
test("the strip waits for the older notice and stays until acknowledgement", () => {
	const owes = (
		handle: string | null,
		older: boolean,
		seen: boolean,
		scores: "members" | "everyone" | "me" = "everyone",
	) => owesSimilarTasteNotice(handle, { ...DEFAULT_VISIBILITY, scores }, older, seen)
	assert.equal(owes(null, false, false), false)
	assert.equal(owes("ana", true, false), false)
	assert.equal(owes("ana", false, false, "me"), false)
	assert.equal(owes("ana", false, false, "members"), true)
	assert.equal(owes("ana", false, false), true)
	assert.equal(owes("ana", false, true), false)
})
