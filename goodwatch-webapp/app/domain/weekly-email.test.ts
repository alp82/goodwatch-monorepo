import assert from "node:assert/strict"
import { test } from "node:test"
import type { InboxLineView } from "./inbox.ts"
import {
	lastDays,
	rangeLabel,
	weekKey,
	weekWindow,
	weeklyContent,
	weeklyHeadline,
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
	assert.deepEqual(weeklyHeadline(c), {
		subject: "GoodWatch Weekly · New on Netflix",
		preheader: "Wildwood is ready to watch from your Want to See list.",
	})
})

const title = (name: string) => ({ name, poster: null })
const arrival = line({ kind: "available", at: inWeek, title: title("Dune"), service: "Max" })
const reply = line({
	kind: "reply",
	at: inWeek,
	handles: ["Sam"],
	about: "your review of",
	title: title("Heat"),
	quote: "do not expose",
	covered: "Spoiler",
})
const follow = line({ kind: "follow", at: inWeek + 1, handles: ["Mia"] })
const reaction = line({
	kind: "reaction",
	at: inWeek,
	handles: ["Jo"],
	about: "your review of",
	title: title("Arrival"),
	reactions: [["❤️", 1]],
})
const badge = line({
	kind: "badge",
	at: inWeek,
	badge: { id: "apps-in-conversation", index: 4, label: "In conversation: 1 title" },
})
const launch = line({ kind: "badge-launch", at: inWeek + 1 })
function headline(lines: InboxLineView[], options: Parameters<typeof weeklyHeadline>[1] = {}) {
	const c = weeklyContent(lines, window)
	assert.ok(c)
	const result = weeklyHeadline(c, options)
	assert.ok(result.subject.length <= 40)
	assert.doesNotMatch(
		result.subject + result.preheader,
		/do not expose|Spoiler|In conversation|1 title|AI connected|[\r\n]/,
	)
	return result
}
test("a playable Wishlist title wins, even before a newer reply, with long names in the preview", () => {
	assert.deepEqual(headline([reply, { ...arrival, at: inWeek - 1 }, follow]), {
		subject: "GoodWatch Weekly · Dune is on Max",
		preheader: "It’s on your Want to See list. Sam also replied to your review of Heat.",
	})
	assert.deepEqual(
		headline([
			arrival,
			{
				...arrival,
				at: inWeek + 1,
				title: title("Everything Everywhere All at Once"),
				service: "Netflix",
			},
		]),
		{
			subject: "GoodWatch Weekly · New on Netflix",
			preheader: "Everything Everywhere All at Once is ready to watch from your Want to See list.",
		},
	)
	assert.equal(
		headline([{ ...arrival, service: "your services" }, reply]).subject,
		"GoodWatch Weekly · A reply on Heat",
	)
	assert.equal(
		headline([
			{ ...arrival, service: "A very long streaming service", title: title("Dune\r\nTwo") },
		]).subject,
		"GoodWatch Weekly · From Want to See",
	)
})
test("the newest reply or list comment leads over follows, then reactions", () => {
	assert.deepEqual(headline([reply, follow, reaction, badge]), {
		subject: "GoodWatch Weekly · A reply on Heat",
		preheader: "Sam replied to your review. Mia also followed you.",
	})
	assert.deepEqual(
		headline([reply, { ...reply, at: inWeek + 1, kind: "list-comment", detail: "do not expose" }]),
		{
			subject: "GoodWatch Weekly · A list comment",
			preheader: "Sam commented on your share list.",
		},
	)
	assert.deepEqual(headline([follow, reaction]), {
		subject: "GoodWatch Weekly · Mia followed you",
		preheader: "See Mia’s profile in your Inbox.",
	})
	assert.deepEqual(headline([{ ...follow, handles: ["Mia", "Jo"] }]), {
		subject: "GoodWatch Weekly · New followers",
		preheader: "Mia and Jo followed you. See their profiles in your Inbox.",
	})
	assert.equal(
		headline([{ ...follow, handles: ["a_long_member_handle"] }]).subject,
		"GoodWatch Weekly · New follower",
	)
	assert.deepEqual(headline([reaction, badge]), {
		subject: "GoodWatch Weekly · A heart on Arrival",
		preheader: "Jo left a heart on your review of Arrival.",
	})
	assert.equal(
		headline([
			{
				...reaction,
				reactions: [
					["🔥", 1],
					["❤️", 1],
				],
			},
		]).subject,
		"GoodWatch Weekly · New reaction",
	)
})
test("earned badges lead over picks, use verified facts only and never copy labels or counts", () => {
	const other = {
		...badge,
		at: inWeek - 1,
		badge: { id: "apps-ai-connected", index: 3, label: "AI connected" },
	}
	assert.deepEqual(
		headline([launch, badge, other], {
			aiRating: "show",
			pick: { title: "Past Lives", service: "Max" },
		}),
		{ subject: "GoodWatch Weekly · New badges", preheader: "You rated a show through an AI app." },
	)
	assert.deepEqual(headline([badge]), {
		subject: "GoodWatch Weekly · New badge",
		preheader: "You earned a badge for rating through an AI app.",
	})
	assert.equal(
		headline([{ ...badge, badge: { index: 1, label: "Unknown: 1 title" } }]).preheader,
		"See which badge you earned this week.",
	)
	assert.equal(headline([launch]).subject, "GoodWatch Weekly · Meet your badges")
})
test("a quiet launch week can feature a real pick without inventing a reason", () => {
	assert.deepEqual(headline([launch], { pick: { title: "Past Lives", service: "Max" } }), {
		subject: "GoodWatch Weekly · Try Past Lives",
		preheader: "A pick for your taste, streaming on Max.",
	})
	assert.deepEqual(
		headline([launch], { pick: { title: "Everything Everywhere All at Once", service: null } }),
		{
			subject: "GoodWatch Weekly · A pick for you",
			preheader: "Try Everything Everywhere All at Once.",
		},
	)
})

test("tracked shows that land aren't described as Wishlist titles", () => {
	const tracked = { ...arrival, onWishlist: false }
	assert.equal(headline([tracked, reply]).subject, "GoodWatch Weekly · A reply on Heat")
	assert.deepEqual(headline([tracked]), {
		subject: "GoodWatch Weekly · Now streaming",
		preheader: "Dune is now on Max.",
	})
})

test("Activity reactions name the actual target without revealing private details", () => {
	for (const [about, target] of [
		["your rating of", "your rating of Arrival"],
		["your activity on", "your activity on Arrival"],
		["your badge", "your badge"],
		["your share list", "your share list"],
	]) {
		const item = {
			...reaction,
			about,
			title: target.includes("Arrival") ? reaction.title : undefined,
			detail: "do not expose",
		}
		assert.equal(headline([item]).preheader, `Jo left a heart on ${target}.`)
	}
})
