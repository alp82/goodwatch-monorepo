import assert from "node:assert/strict"
import { test } from "node:test"
import type { InboxLineView } from "./inbox.ts"
import {
	lastDays,
	rangeLabel,
	weekKey,
	weekWindow,
	weeklyContent,
	weeklyPreheader,
	weeklySubject,
} from "./weekly-email.ts"

const face = (handle: string) => ({ handle, avatar: { url: null, color: "amber" as const } })
const line = (
	over: Partial<InboxLineView> & Pick<InboxLineView, "kind" | "at">,
): InboxLineView => ({
	id: `${over.kind}:${over.at}`,
	unread: false,
	actors: (over.handles ?? []).slice(0, 2).map(face),
	handles: [],
	total: over.handles?.length ?? 0,
	href: "/somewhere",
	...over,
})

test("a week key is the ISO week of the sending Wednesday in Berlin", () => {
	assert.equal(weekKey(Date.parse("2026-12-16T13:00:00Z")), "2026-W51")
	// Late Sunday in Berlin is still that ISO week, though it is Monday in UTC+14 and Sunday in UTC.
	assert.equal(weekKey(Date.parse("2026-12-20T22:30:00Z")), "2026-W51")
	assert.equal(weekKey(Date.parse("2026-12-20T23:30:00Z")), "2026-W52")
	// ISO years: 2027-01-01 is a Friday in week 53 of 2026.
	assert.equal(weekKey(Date.parse("2027-01-01T12:00:00Z")), "2026-W53")
	assert.equal(weekKey(Date.parse("2027-01-06T12:00:00Z")), "2027-W01")
})

test("the week an email covers runs Wednesday to Tuesday, midnight to midnight in Berlin", () => {
	const w = weekWindow("2026-W51")
	assert.ok(w)
	assert.equal(new Date(w.start).toISOString(), "2026-12-08T23:00:00.000Z")
	assert.equal(new Date(w.end).toISOString(), "2026-12-15T23:00:00.000Z")
	assert.equal(rangeLabel(w), "December 9 to 15")
	// Summer time: Berlin is UTC+2.
	const summer = weekWindow("2027-W27")
	assert.ok(summer)
	assert.equal(new Date(summer.end).toISOString(), "2027-07-06T22:00:00.000Z")
	// Weeks follow each other with no gap and no overlap.
	assert.equal(weekWindow("2026-W52")?.start, w.end)
	assert.equal(weekWindow("2027-W01")?.start, weekWindow("2026-W53")?.end)
	assert.equal(weekWindow("2026-W60"), null)
	assert.equal(weekWindow("nonsense"), null)
})

test("a range across months names both", () => {
	const w = weekWindow("2026-W49")
	assert.ok(w)
	assert.equal(rangeLabel(w), "November 25 to December 1")
	const days = lastDays(Date.parse("2026-12-13T18:00:00Z"))
	assert.equal(rangeLabel(days), "December 6 to 13")
})

const window = weekWindow("2026-W51") as { start: number; end: number }
const inWeek = Date.parse("2026-12-12T10:00:00Z")

test("nothing worth sending: no lines, or lines only outside the week", () => {
	assert.equal(weeklyContent([], window), null)
	const before = line({ kind: "follow", at: window.start - 1, handles: ["ana"] })
	const after = line({ kind: "follow", at: window.end, handles: ["ana"] })
	assert.equal(weeklyContent([before, after], window), null)
})

test("lines sort into the email's parts, followers gathered across days, newest first", () => {
	const c = weeklyContent(
		[
			line({ kind: "follow", at: inWeek + 2, handles: ["cy"] }),
			line({
				kind: "available",
				at: inWeek + 1,
				title: { name: "Wildwood", poster: "/w.jpg" },
				service: "Netflix",
			}),
			line({
				kind: "reply",
				at: inWeek,
				handles: ["ana"],
				about: "your comment on",
				quote: "Yes!",
			}),
			line({ kind: "list-comment", at: inWeek - 1, handles: ["ben"], about: "your share list" }),
			line({
				kind: "reaction",
				at: inWeek - 2,
				handles: ["ana", "ben"],
				reactions: [
					["😂", 2],
					["🔥", 1],
				],
			}),
			line({ kind: "reaction", at: inWeek - 3, handles: ["cy"], reactions: [["🔥", 3]] }),
			line({ kind: "follow", at: inWeek - 4, handles: ["ana", "cy", "dee"] }),
			line({
				kind: "badge",
				at: inWeek - 5,
				badge: { index: 2, label: "Took a chance: 25 titles" },
			}),
			line({
				kind: "badge-launch",
				at: inWeek - 6,
				badge: { index: 1, label: "Your badges are here" },
			}),
		],
		window,
	)
	assert.ok(c)
	assert.deepEqual(c.followers.handles, ["cy", "ana", "dee"])
	assert.deepEqual(
		c.followers.faces.map((f) => f.handle),
		["cy", "ana"],
	)
	assert.deepEqual(
		c.replies.map((l) => l.kind),
		["reply", "list-comment"],
	)
	assert.equal(c.reactions.length, 2)
	assert.deepEqual(c.emoji, [
		["🔥", 4],
		["😂", 2],
	])
	assert.equal(c.arrivals.length, 1)
	assert.deepEqual(
		c.badges.map((l) => l.kind),
		["badge", "badge-launch"],
	)
	assert.equal(c.memberLines, 6)
	assert.equal(weeklySubject(c), "ana replied to your comment, and Wildwood is on Netflix now")
	assert.equal(
		weeklyPreheader(c),
		"3 new followers, 2 replies, 6 reactions, 1 badge step and 1 Wishlist title landed.",
	)
})

test("the subject puts the most personal line first, then what landed", () => {
	const arrival = line({
		kind: "available",
		at: inWeek,
		title: { name: "Wildwood", poster: null },
		service: "Netflix",
	})
	const one = (l: InboxLineView, ...more: InboxLineView[]) =>
		weeklySubject(
			weeklyContent([l, ...more], window) as NonNullable<ReturnType<typeof weeklyContent>>,
		)
	assert.equal(
		one(line({ kind: "follow", at: inWeek, handles: ["ana"] }), arrival),
		"ana followed you, and Wildwood is on Netflix now",
	)
	assert.equal(
		one(line({ kind: "follow", at: inWeek, handles: ["ana", "ben", "cy"] })),
		"ana and 2 others followed you",
	)
	assert.equal(
		one(
			line({
				kind: "reaction",
				at: inWeek,
				handles: ["ana"],
				about: "your review of",
				reactions: [["🔥", 1]],
			}),
		),
		"ana reacted to your review",
	)
	assert.equal(
		one(line({ kind: "list-comment", at: inWeek, handles: ["ana"], about: "your share list" })),
		"ana commented on your share list",
	)
	assert.equal(one(arrival), "Wildwood is on Netflix now")
	assert.equal(
		one(
			arrival,
			line({
				kind: "available",
				at: inWeek - 1,
				title: { name: "Dune", poster: null },
				service: "Max",
			}),
		),
		"Wildwood and 1 more Wishlist title landed on your services",
	)
	assert.equal(
		one(
			line({ kind: "badge", at: inWeek, badge: { index: 2, label: "Took a chance: 25 titles" } }),
		),
		"You reached Took a chance: 25 titles",
	)
})

test("a week with only arrivals says so in the preheader", () => {
	const c = weeklyContent(
		[
			line({
				kind: "available",
				at: inWeek,
				title: { name: "Wildwood", poster: null },
				service: "Netflix",
			}),
		],
		window,
	)
	assert.ok(c)
	assert.equal(c.memberLines, 0)
	assert.equal(
		weeklyPreheader(c),
		"A quiet week among members, but something you wanted landed on your services.",
	)
})
