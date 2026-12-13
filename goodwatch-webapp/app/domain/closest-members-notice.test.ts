import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, owesClosestMembersNotice, toldAboutClosestMembers } from "./profile.ts"
const now = Date.parse("2026-12-13T00:00:00.000Z")
test("discovery requires acknowledgement or a full week after actual display", () => {
	for (const stamp of [
		null,
		undefined,
		"",
		"invalid",
		"2026",
		"2026-12-06T00:00:00.001Z",
		"2026-12-14T00:00:00.000Z",
	])
		assert.equal(toldAboutClosestMembers(false, stamp, now), false)
	assert.equal(toldAboutClosestMembers(false, "2026-12-06T00:00:00.000Z", now), true)
	assert.equal(toldAboutClosestMembers(true, null, now), true)
})
test("the strip waits for the older notice and stays until acknowledgement regardless of time elapsed", () => {
	const owes = (
		handle: string | null,
		older: boolean,
		seen: boolean,
		scores: "members" | "everyone" | "me" = "everyone",
	) => owesClosestMembersNotice(handle, { ...DEFAULT_VISIBILITY, scores }, older, seen)
	assert.equal(owes(null, false, false), false)
	assert.equal(owes("ana", true, false), false)
	assert.equal(owes("ana", false, false, "me"), false)
	assert.equal(owes("ana", false, false, "members"), true)
	assert.equal(owes("ana", false, false), true)
	assert.equal(owes("ana", false, true), false)
})
