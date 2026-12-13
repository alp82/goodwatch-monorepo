import assert from "node:assert/strict"
import { test } from "node:test"
import {
	type ReadContext,
	type StoredLine,
	dayGroup,
	gatherId,
	inboxNumber,
	keepLine,
	kindsOn,
	markText,
	namesLine,
	parseBadgeObject,
	reactionCounts,
} from "./inbox.ts"

const now = Date.parse("2026-12-13T12:00:00Z")
const H = 3_600_000
const row = (over: Partial<StoredLine>): StoredLine => ({
	id: "follow::2026-12-13",
	kind: "follow",
	object: "",
	actor_ids: ["ana"],
	reactions: null,
	counts: true,
	updated_at: now - H,
	read_at: null,
	...over,
})
const ctx = (over: Partial<ReadContext> = {}): ReadContext => ({
	now,
	on: kindsOn({}),
	hidden: new Set(),
	handles: new Map(["ana", "ben", "cy", "dee"].map((id) => [id, id])),
	followers: new Set(["ana", "ben", "cy", "dee"]),
	unseenSteps: new Set(),
	objects: new Map([["comment:1", { href: "/movie/1-dune#comment-1", about: "your comment on" }]]),
	...over,
})

test("a line gathers per kind, object and UTC day", () => {
	assert.equal(
		gatherId("follow", "", Date.parse("2026-12-13T23:59:00+01:00")),
		"follow::2026-12-13",
	)
	assert.equal(
		gatherId("follow", "", Date.parse("2026-12-14T00:30:00+01:00")),
		"follow::2026-12-13",
	)
	assert.equal(gatherId("reaction", "comment:9", now), "reaction:comment:9:2026-12-13")
	assert.deepEqual(parseBadgeObject("badge:took-a-chance:3"), { badge: "took-a-chance", step: 3 })
	assert.equal(parseBadgeObject("comment:3"), null)
})

test("names gather into one line", () => {
	assert.equal(namesLine(["ana"]), "@ana")
	assert.equal(namesLine(["ana", "ben"]), "@ana and @ben")
	assert.equal(namesLine(["ana", "ben", "cy"]), "@ana, @ben and @cy")
	assert.equal(namesLine(["ana", "ben", "cy", "dee", "eve", "fay"]), "@ana, @ben and 4 others")
	assert.equal(markText(9), "9")
	assert.equal(markText(10), "9+")
})

test("day groups follow the spec's hours", () => {
	assert.equal(dayGroup(now - 11 * H, now), "Today")
	assert.equal(dayGroup(now - 13 * H, now), "Yesterday")
	assert.equal(dayGroup(now - 40 * H, now), "Earlier this week")
	assert.equal(dayGroup(now - 8 * 24 * H, now), "Last week")
	assert.equal(dayGroup(now - 15 * 24 * H, now), "Earlier")
})

test("actors newest first; blocked, deleted and unfollowed actors drop out", () => {
	const line = row({ actor_ids: ["ana", "ben", "gone", "cy", "dee"] })
	assert.deepEqual(keepLine(line, ctx())?.actors, ["dee", "cy", "ben", "ana"])
	const kept = keepLine(
		line,
		ctx({ hidden: new Set(["cy"]), followers: new Set(["ana", "cy", "dee"]) }),
	)
	assert.deepEqual(kept?.actors, ["dee", "ana"])
})

test("a line with no actors left is not shown and doesn't count", () => {
	const line = row({ actor_ids: ["ana"] })
	assert.equal(keepLine(line, ctx({ hidden: new Set(["ana"]) })), null)
	assert.equal(keepLine(line, ctx({ followers: new Set() })), null)
	assert.equal(keepLine(line, ctx({ handles: new Map() })), null)
	assert.equal(inboxNumber([line], ctx({ hidden: new Set(["ana"]) })), 0)
	assert.equal(inboxNumber([line], ctx()), 1)
})

test("a read line stops counting; a switched-off kind hides and uncounts, and comes back", () => {
	const line = row({})
	assert.equal(keepLine({ ...line, read_at: now }, ctx())?.unread, false)
	const off = ctx({ on: kindsOn({ inbox_follow: "off" }) })
	assert.equal(keepLine(line, off), null)
	assert.equal(inboxNumber([line], off), 0)
	assert.equal(inboxNumber([line], ctx({ on: kindsOn({ inbox_follow: "on" }) })), 1)
})

test("lines are kept a year", () => {
	assert.ok(keepLine(row({ updated_at: now - 364 * 24 * H }), ctx()))
	assert.equal(keepLine(row({ updated_at: now - 366 * 24 * H }), ctx()), null)
})

test("a badge line is new until its step is seen anywhere", () => {
	const line = row({
		id: "badge:badge:night-owl:2:2026-12-13",
		kind: "badge",
		object: "badge:night-owl:2",
		actor_ids: [],
	})
	assert.equal(keepLine(line, ctx({ unseenSteps: new Set(["night-owl:2"]) }))?.unread, true)
	assert.equal(keepLine(line, ctx())?.unread, false)
	assert.equal(keepLine(line, ctx({ on: kindsOn({ inbox_badge: "off" }) })), null)
})

test("Talk lines need a post the reader may still see", () => {
	const reply = row({ id: "reply:comment:1:2026-12-13", kind: "reply", object: "comment:1" })
	assert.ok(keepLine(reply, ctx()))
	assert.equal(keepLine({ ...reply, object: "comment:2" }, ctx()), null)
	assert.equal(keepLine(reply, ctx({ on: kindsOn({ inbox_reply: "off" }) })), null)
	const comment = row({
		id: "list-comment:list:7:2026-12-13",
		kind: "list-comment",
		object: "list:7",
	})
	assert.equal(keepLine(comment, ctx()), null)
	assert.ok(
		keepLine(
			comment,
			ctx({ objects: new Map([["list:7", { href: "/l#c", about: "your share list" }]]) }),
		),
	)
})

test("reaction counts come from the visible actors only", () => {
	const reactions = { ana: ["👍"], ben: ["👍", "🍿"], cy: ["🤯"] }
	assert.deepEqual(reactionCounts(reactions, ["ana", "ben", "cy"]), [
		["👍", 2],
		["🍿", 1],
		["🤯", 1],
	])
	const line = row({
		id: "reaction:comment:1:2026-12-13",
		kind: "reaction",
		object: "comment:1",
		actor_ids: ["ana", "ben", "cy"],
		reactions,
	})
	const kept = keepLine(line, ctx({ hidden: new Set(["ben"]) }))
	assert.deepEqual(kept?.reactions, [
		["🤯", 1],
		["👍", 1],
	])
	assert.deepEqual(kept?.actors, ["cy", "ana"])
	assert.equal(keepLine({ ...line, reactions: {} }, ctx()), null)
})
