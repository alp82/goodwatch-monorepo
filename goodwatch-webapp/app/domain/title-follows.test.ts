// Who shows beside the score on a title page, and which review previews show or stay covered.
import assert from "node:assert/strict"
import test from "node:test"
import {
	type FollowedProfile,
	type TitleFollowsInput,
	TITLE_FOLLOWS_MAX,
	peopleOnTitle,
	reviewPreview,
} from "./title-follows.ts"

const profile = (handle: string, extra: Partial<FollowedProfile> = {}): FollowedProfile => ({
	handle,
	claimedAt: "2026-11-01T00:00:00.000Z",
	noticeSeen: false,
	visibility: undefined,
	...extra,
})

function input(over: Partial<TitleFollowsInput> = {}): TitleFollowsInput {
	return {
		viewer: "me",
		mediaType: "movie",
		tmdbId: 603,
		following: new Set(["ana", "bo", "cy"]),
		hidden: new Set(),
		scores: [
			{ userId: "ana", score: 8, review: null },
			{ userId: "bo", score: 9, review: null },
			{ userId: "cy", score: 6, review: null },
		],
		profiles: new Map([
			["ana", profile("ana")],
			["bo", profile("bo")],
			["cy", profile("cy")],
		]),
		reviews: [],
		hiddenForMe: new Set(),
		watched: false,
		...over,
	}
}

const handles = (i: TitleFollowsInput) => peopleOnTitle(i).people.map((p) => p.handle)

test("lists the people you follow who scored the title, highest score first", () => {
	assert.deepEqual(handles(input()), ["bo", "ana", "cy"])
	assert.deepEqual(peopleOnTitle(input()).people[0], { userId: "bo", handle: "bo", score: 9 })
})

test("nobody you follow scored it: nothing", () => {
	assert.deepEqual(peopleOnTitle(input({ scores: [] })), { people: [], more: 0 })
})

test("only current follows count", () => {
	assert.deepEqual(handles(input({ following: new Set(["ana"]) })), ["ana"])
})

test("blocks either way hide the person", () => {
	assert.deepEqual(handles(input({ hidden: new Set(["bo"]) })), ["ana", "cy"])
})

test("the viewer never lists themselves", () => {
	const i = input({ following: new Set(["ana", "me"]) })
	i.scores.push({ userId: "me", score: 10, review: null })
	i.profiles.set("me", profile("me"))
	assert.deepEqual(handles(i), ["ana"])
})

test("members without a live handle don't show", () => {
	const profiles = new Map([["ana", profile("ana")]])
	assert.deepEqual(handles(input({ profiles })), ["ana"])
})

test("members who still owe the profiles strip don't show", () => {
	const i = input()
	i.profiles.set("ana", profile("ana", { claimedAt: "2026-09-01T00:00:00.000Z" }))
	assert.deepEqual(handles(i), ["bo", "cy"])
	i.profiles.set("ana", profile("ana", { claimedAt: "2026-09-01T00:00:00.000Z", noticeSeen: true }))
	assert.deepEqual(handles(i), ["bo", "ana", "cy"])
})

test("scores are always visible (Q97): a saved Scores “Only me” or the opt-out still shows the person", () => {
	const i = input()
	i.profiles.set("ana", profile("ana", { visibility: '{"scores":"me"}' }))
	i.profiles.set(
		"bo",
		profile("bo", { visibility: '{"scores":"me","wishlist":"me","seen":"me","shows":"me"}' }),
	)
	assert.deepEqual(handles(i), ["bo", "ana", "cy"])
})

test("an unreadable stored visibility keeps the person out", () => {
	const i = input()
	i.profiles.set("ana", profile("ana", { visibility: "{nope" }))
	assert.deepEqual(handles(i), ["bo", "cy"])
})

test("cleared or zero scores don't count, and duplicates count once", () => {
	const i = input({
		scores: [
			{ userId: "ana", score: 0, review: null },
			{ userId: "bo", score: 7, review: null },
			{ userId: "bo", score: 7, review: null },
		],
	})
	assert.deepEqual(handles(i), ["bo"])
})

const live = { state: "live", spoiler: "none" as const, deleted: false }

test("a live review shows its preview and links to its Talk card; reviewers come first", () => {
	const i = input({ reviews: [{ userId: "cy", ...live }] })
	i.scores[2].review = "A slow start, then it never lets go."
	const out = peopleOnTitle(i)
	assert.deepEqual(
		out.people.map((p) => p.handle),
		["cy", "bo", "ana"],
	)
	assert.deepEqual(out.people[0].review, {
		anchor: "review-cy-movie-603",
		text: "A slow start, then it never lets go.",
	})
	assert.equal(out.people[1].review, undefined)
})

test("held, hidden, pending, private or deleted reviews show only the score", () => {
	for (const review of [
		{ ...live, state: "held" },
		{ ...live, state: "hidden" },
		{ ...live, state: "pending" },
		{ ...live, state: "private" },
		{ ...live, deleted: true },
	]) {
		const i = input({ reviews: [{ userId: "ana", ...review }] })
		i.scores[0].review = "Words that would be the review."
		const ana = peopleOnTitle(i).people.find((p) => p.handle === "ana")!
		assert.equal(ana.review, undefined, JSON.stringify(review))
		assert.equal(ana.score, 8)
	}
})

test("a review the viewer hid or reported in Talk shows only the score", () => {
	const i = input({
		reviews: [{ userId: "ana", ...live }],
		hiddenForMe: new Set(["review:ana:movie:603"]),
	})
	i.scores[0].review = "Words that would be the review."
	assert.equal(peopleOnTitle(i).people.find((p) => p.handle === "ana")!.review, undefined)
})

test("a spoiler review stays covered until the viewer has watched, like Talk", () => {
	for (const spoiler of ["author", "check"] as const) {
		const i = input({ reviews: [{ userId: "ana", ...live, spoiler }] })
		i.scores[0].review = "The ending reveals everything about the twin."
		assert.deepEqual(peopleOnTitle(i).people[0].review, {
			anchor: "review-ana-movie-603",
			text: null,
		})
		assert.equal(
			peopleOnTitle({ ...i, watched: true }).people[0].review?.text,
			"The ending reveals everything about the twin.",
		)
	}
})

test("long reviews are cut at a word", () => {
	const text = "word ".repeat(100)
	const out = reviewPreview(text, 30)
	assert.ok(out.endsWith("…"))
	assert.ok(out.length <= 31)
	assert.equal(reviewPreview("  short \n text  "), "short text")
})

test("the panel lists at most TITLE_FOLLOWS_MAX people and counts the rest", () => {
	const ids = Array.from({ length: TITLE_FOLLOWS_MAX + 7 }, (_, n) => `m${n}`)
	const out = peopleOnTitle(
		input({
			following: new Set(ids),
			scores: ids.map((userId) => ({ userId, score: 7, review: null })),
			profiles: new Map(ids.map((id) => [id, profile(id)])),
		}),
	)
	assert.equal(out.people.length, TITLE_FOLLOWS_MAX)
	assert.equal(out.more, 7)
})
