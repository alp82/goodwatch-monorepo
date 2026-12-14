// The owner's one-time badge notice (#810): who has it, when Got it closes it, and the Badges tab's New mark.
import assert from "node:assert/strict"
import test from "node:test"
import { badgeNotice, badgeNoticeDue, badgesTabNews } from "./badge-notice.ts"

test("only the owner in their own view has the notice, until it is seen", () => {
	assert.equal(badgeNoticeDue({ viewer: "owner", asVisitor: false, seen: false }), true)
	assert.equal(badgeNoticeDue({ viewer: "owner", asVisitor: false, seen: true }), false)
	assert.equal(badgeNoticeDue({ viewer: "owner", asVisitor: true, seen: false }), false)
	assert.equal(badgeNoticeDue({ viewer: "member", asVisitor: false, seen: false }), false)
	assert.equal(badgeNoticeDue({ viewer: "guest", asVisitor: false, seen: false }), false)
})

test("the notice stays open until Got it is saved", () => {
	assert.deepEqual(badgeNotice(true, { state: "idle" }), { open: true, busy: false, failed: false })
	assert.deepEqual(badgeNotice(true, { state: "submitting" }), {
		open: true,
		busy: true,
		failed: false,
	})
	assert.deepEqual(badgeNotice(true, { state: "idle", data: { ok: true } }), {
		open: false,
		busy: false,
		failed: false,
	})
})

test("a failed save keeps the notice open and says so", () => {
	assert.deepEqual(badgeNotice(true, { state: "idle", data: { ok: false } }), {
		open: true,
		busy: false,
		failed: true,
	})
})

test("a notice that isn't due never opens", () => {
	assert.equal(badgeNotice(false, { state: "idle" }).open, false)
})

test("the Badges tab carries the New mark only while the notice is open", () => {
	const news = badgesTabNews(true)
	assert.equal(news?.badge, "New")
	assert.ok(news?.label)
	assert.equal(badgesTabNews(false), undefined)
})
