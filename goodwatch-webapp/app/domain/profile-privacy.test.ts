import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, canSee, isOptedOut, setOptOut, seesHotTakes } from "./profile.ts"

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
test("hot takes require both Taste and Scores, even when Seen is visible", () => {
	for (const part of ["taste", "scores"])
		assert.equal(
			seesHotTakes({ viewer: "member", visibility: { ...DEFAULT_VISIBILITY, [part]: "me" } }),
			false,
		)
	assert.equal(seesHotTakes({ viewer: "member", visibility: DEFAULT_VISIBILITY }), true)
})

import { badgeAccess } from "./profile.ts"
test("badge notice is required immediately for visitors, independently of title visibility", () => {
	const v = { ...DEFAULT_VISIBILITY, scores: "me", badges: "members" } as const
	assert.equal(DEFAULT_VISIBILITY.badges, "everyone")
	assert.equal(badgeAccess(v, "guest", true).read, false)
	assert.equal(badgeAccess(v, "member", false).read, false)
	assert.equal(badgeAccess(v, "member", true, true).read, false)
	const allowed = badgeAccess(v, "member", true)
	assert.equal(allowed.read, true)
	assert.equal(allowed.title("scores"), false)
	assert.equal(allowed.title("seen"), true)
	assert.equal(badgeAccess({ ...v, badges: "me" }, "owner", false).read, true)
})
test("opting out keeps private earnings and recap but removes board names and sharing", () => {
	const v = setOptOut(DEFAULT_VISIBILITY, true)
	const owner = badgeAccess(v, "owner", true)
	assert.ok(owner.read && owner.recap)
	assert.equal(owner.shareRecap, false)
	assert.equal(owner.board("lists"), false)
	assert.equal(badgeAccess(v, "member", true).title("seen"), false)
})
