import assert from "node:assert/strict"
import { test } from "node:test"
import { adminPages, adminRefusal, ownerId } from "./access.ts"

const env = { FEEDBACK_STAFF_MEMBER_IDS: " owner , staff-2" }
const site = "https://goodwatch.app"
const foreign = { origin: "https://evil.example", expected: site }

test("the owner is the first id in the staff list; no list, no owner", () => {
	assert.equal(ownerId(env), "owner")
	assert.equal(ownerId({ FEEDBACK_STAFF_MEMBER_IDS: " , ,x" }), "x")
	assert.equal(ownerId({}), null)
	assert.equal(ownerId({ FEEDBACK_STAFF_MEMBER_IDS: " , " }), null)
})

test("the menu's Admin pages: the owner gets the Overview and the Weekly email, nobody else gets any", () => {
	assert.deepEqual(adminPages("owner", env), [
		{ id: "admin", label: "Overview", href: "/admin" },
		{ id: "admin-weekly-email", label: "Weekly email", href: "/admin/weekly-email" },
	])
	for (const who of [null, undefined, "", "staff-2", "member", " owner"])
		assert.deepEqual(adminPages(who, env), [], String(who))
	assert.deepEqual(adminPages("owner", {}), [])
})

test("an admin page is a 404 for everyone but the owner, whatever the request's origin", () => {
	for (const who of [null, undefined, "", "staff-2", "member"]) {
		assert.equal(adminRefusal(who, env), 404)
		assert.equal(adminRefusal(who, env, foreign), 404)
	}
	assert.equal(adminRefusal("owner", {}), 404)
	assert.equal(adminRefusal("owner", env), null)
})

test("the owner's post from another site is a 403; only same origin passes", () => {
	assert.equal(adminRefusal("owner", env, { origin: site, expected: site }), null)
	for (const origin of [null, "", "null"])
		assert.equal(adminRefusal("owner", env, { origin, expected: site }), 403)
	assert.equal(adminRefusal("owner", env, foreign), 403)
})
