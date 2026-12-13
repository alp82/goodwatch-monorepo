import assert from "node:assert/strict"
import { test } from "node:test"
import {
	DEFAULT_VISIBILITY,
	canSee,
	isOptedOut,
	setOptOut,
	seesHotTakes,
	seesProfileTitles,
} from "./profile.ts"

test("the preset changes only four audiences and follows individual changes", () => {
	const before = {
		...DEFAULT_VISIBILITY,
		scores: "members",
		lists: "me",
		activity: "members",
	} as const
	const hidden = setOptOut(before, true)
	assert.deepEqual(hidden, { ...before, scores: "me", seen: "me", wishlist: "me", shows: "me" })
	assert.equal(isOptedOut(hidden), true)
	assert.equal(isOptedOut({ ...hidden, shows: "members" }), false)
	assert.deepEqual(setOptOut(hidden, false), { ...before, scores: "everyone" })
	assert.equal(canSee(hidden, "scores", "owner"), true)
	assert.equal(canSee(hidden, "scores", "member"), false)
})
test("link preview posters require public scores or public Seen", () => {
	const visibility = { ...setOptOut(DEFAULT_VISIBILITY, true), seen: "members" } as const
	assert.equal(seesProfileTitles({ visibility, viewer: "guest" }), false)
	assert.equal(seesProfileTitles({ visibility, viewer: "member" }), true)
})
test("hot takes require both Taste and Scores, even when Seen is visible", () => {
	for (const part of ["taste", "scores"])
		assert.equal(
			seesHotTakes({ viewer: "member", visibility: { ...DEFAULT_VISIBILITY, [part]: "me" } }),
			false,
		)
	assert.equal(seesHotTakes({ viewer: "member", visibility: DEFAULT_VISIBILITY }), true)
})
