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

import { badgeAccess, parseVisibility } from "./profile.ts"
test("badges show to others right away, without a recorded notice (owner, Q88)", () => {
	assert.equal(DEFAULT_VISIBILITY.badges, "everyone")
	const open = badgeAccess(DEFAULT_VISIBILITY, "guest")
	assert.ok(open.read && open.recap && open.shareRecap && open.board("lists"))
	assert.equal(open.title("scores"), true)
})
test("members who kept every saved part private keep Badges private until they set it (Q88)", () => {
	const hidden = { scores: "me", seen: "me", wishlist: "me", shows: "me", lists: "me", taste: "me" }
	assert.equal(parseVisibility(hidden).badges, "me")
	assert.equal(badgeAccess(parseVisibility(hidden), "guest").read, false)
	assert.equal(parseVisibility({ ...hidden, badges: "everyone" }).badges, "everyone")
	assert.equal(parseVisibility({ ...hidden, lists: "members" }).badges, "everyone")
	assert.equal(parseVisibility({}).badges, "everyone")
	assert.equal(parseVisibility(null).badges, "everyone")
})
test("the Badges part, blocks and title parts still decide who sees what", () => {
	const v = { ...DEFAULT_VISIBILITY, scores: "me", badges: "members" } as const
	assert.equal(badgeAccess(v, "guest").read, false)
	assert.equal(badgeAccess(v, "member", true).read, false)
	const allowed = badgeAccess(v, "member")
	assert.equal(allowed.read, true)
	assert.equal(allowed.title("scores"), false)
	assert.equal(allowed.title("seen"), true)
	assert.equal(badgeAccess({ ...v, badges: "me" }, "member").read, false)
	assert.equal(badgeAccess({ ...v, badges: "me" }, "owner").read, true)
})
test("opting out keeps private earnings and recap but removes board names and sharing", () => {
	const v = setOptOut(DEFAULT_VISIBILITY, true)
	const owner = badgeAccess(v, "owner")
	assert.ok(owner.read && owner.recap)
	assert.equal(owner.shareRecap, false)
	assert.equal(owner.board("lists"), false)
	assert.equal(badgeAccess(v, "member").title("seen"), false)
})
