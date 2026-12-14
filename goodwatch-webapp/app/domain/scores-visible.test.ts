// Scores are always visible (Q97, docs/implementation/community-talk/README.md section 11): they have no audience of
// their own, a Scores audience saved before is ignored, and the next save drops it.
import assert from "node:assert/strict"
import { test } from "node:test"
import { recapReadable } from "../server/recap/model.ts"
import { publicVisibility } from "../server/discord/audience.server.ts"
import { memberCounts } from "../server/stats/members.ts"
import { publicProfileSearchable } from "../server/profile/search-eligibility.server.ts"
import { namedOnBoard } from "./leaderboards.ts"
import {
	DEFAULT_VISIBILITY,
	OPT_OUT_PARTS,
	PROFILE_PARTS,
	badgeAccess,
	isOptedOut,
	parseVisibility,
	seesHotTakes,
	setOptOut,
} from "./profile.ts"

const ONLY_ME = { scores: "me", seen: "everyone" }
const ID = "00000000-0000-4000-8000-000000000001"

test("Scores aren't a part members choose; the opt-out is Wishlist, Seen and Shows", () => {
	assert.equal((PROFILE_PARTS as readonly string[]).includes("scores"), false)
	assert.equal("scores" in DEFAULT_VISIBILITY, false)
	assert.deepEqual([...OPT_OUT_PARTS].sort(), ["seen", "shows", "wishlist"])
	const out = setOptOut(DEFAULT_VISIBILITY, true)
	assert.equal(isOptedOut(out), true)
	assert.equal("scores" in out, false, "the opt-out leaves Scores alone")
})

test("a saved Scores audience is ignored", () => {
	assert.equal("scores" in parseVisibility(ONLY_ME), false)
	assert.equal("scores" in parseVisibility({ scores: "members" }), false)
	assert.equal("scores" in publicVisibility(JSON.stringify(ONLY_ME)), false)
})

test("a member with a saved Scores Only me shows scores on every surface", () => {
	const v = parseVisibility({ ...ONLY_ME, taste: "everyone" })
	for (const viewer of ["guest", "member"] as const) {
		assert.equal(badgeAccess(v, viewer).title("scores"), true, viewer)
		assert.equal(badgeAccess(v, viewer).recap, true, viewer)
		assert.equal(recapReadable(viewer, v), true, viewer)
		assert.equal(
			namedOnBoard(
				{ id: "m", handle: "m", visibility: v },
				null,
				{ id: "x", kind: viewer },
				new Set(),
			),
			true,
		)
		assert.equal(seesHotTakes({ viewer, visibility: v }), true, viewer)
	}
	assert.equal(badgeAccess(v, "guest").shareRecap, true)
	assert.equal(publicProfileSearchable(20, null, false), true, "sitemap and member search")
	assert.equal(
		memberCounts([{ userId: ID, value: JSON.stringify({ ...ONLY_ME, seen: "me" }) }])(ID, "seen"),
		false,
	)
})

test("Badges stay private for a member who kept every other saved part to themselves", () => {
	const allMe = { scores: "me", seen: "me", wishlist: "me", shows: "me" }
	assert.equal(parseVisibility(allMe).badges, "me")
	assert.equal(parseVisibility({ ...allMe, badges: "everyone" }).badges, "everyone")
	// A saved Scores audience alone no longer counts: nothing else was narrowed.
	assert.equal(parseVisibility({ scores: "me" }).badges, "everyone")
})
