// Talk's pure rules (docs/implementation/community-talk/README.md, sections 3–7).
import test from "node:test"
import assert from "node:assert/strict"
import {
	type Reader,
	codeSteps,
	countWords,
	covered,
	decide,
	hasLink,
	isHelpful,
	isOneEmoji,
	isRefusedReaction,
	isShouting,
	parseTarget,
	postTarget,
	listCommentAllowed,
	reviewTarget,
	sameText,
	seenBy,
	sortPosts,
	ulid,
} from "./talk.ts"

test("comments and published reviews need five words, notes and replies can be shorter", () => {
	assert.deepEqual(codeSteps("Loved it so much", "comment"), {
		ok: false,
		reason: "short",
		more: 1,
	})
	assert.equal(codeSteps("Loved it so much honestly", "comment").ok, true)
	assert.equal(codeSteps("Loved it so much", "review").ok, true)
	assert.equal(codeSteps("Loved it so much", "review", "publish").ok, false)
	assert.equal(codeSteps("   ", "review").ok, false)
	assert.deepEqual(codeSteps("cinema.com", "review"), { ok: false, reason: "link" })
	assert.deepEqual(codeSteps("a".repeat(2001), "review"), { ok: false, reason: "long" })
	assert.equal(codeSteps("Same", "reply").ok, true)
	assert.equal(codeSteps("   ", "reply").ok, false)
	assert.equal(countWords("Das Ende hat mich wirklich überrascht"), 6)
	assert.equal(
		countWords("この映画は本当に素晴らしかったです"),
		countWords("この映画は本当に素晴らしかったです"),
	)
	assert.ok(countWords("この映画は本当に素晴らしかったです") >= 5)
})

test("links, bare domains and ads are refused; ordinary words with dots are not", () => {
	for (const text of [
		"watch it free at https://example.org right now",
		"go to www.pirate.site and see it",
		"find it on freemovies.to tonight please",
		"use my promo code for a free month",
		"follow me for more takes like this",
	])
		assert.ok(hasLink(text), text)
	for (const text of [
		"The ending. Wow. I did not expect that at all.",
		"Season 2 is better than season 1, e.g. the pacing",
		"Dr. Who fans will love this one a lot",
	])
		assert.ok(!hasLink(text), text)
	assert.deepEqual(codeSteps("great movie, more at cinema.com for you", "comment"), {
		ok: false,
		reason: "link",
	})
})

test("shouting: caps over 60%, three bangs or six repeats; caseless scripts skip the caps rule", () => {
	assert.ok(isShouting("THIS IS THE BEST SHOW EVER MADE"))
	assert.ok(isShouting("best show ever!!!"))
	assert.ok(isShouting("noooooooo why did they do that"))
	assert.ok(!isShouting("The BBC version is better than the US one"))
	assert.ok(!isShouting("この映画は本当に素晴らしかったです"))
	assert.ok(!isShouting("OK"))
})

test("over-long text is refused per kind", () => {
	assert.equal(codeSteps("word ".repeat(201), "comment").ok, false)
	assert.equal(codeSteps("word ".repeat(201), "review").ok, true)
})

test("the truth table: digs refused, spam held, shouting held, spoilers covered, no answer held", () => {
	const calm = { dig: 0.1, spoiler: 0.1, spam: 0.05 }
	assert.deepEqual(decide(calm, false, "comment"), { kind: "live", spoiler: false })
	assert.deepEqual(decide({ ...calm, dig: 0.9 }, false, "comment"), {
		kind: "refused",
		reason: "dig",
	})
	assert.deepEqual(decide({ ...calm, spam: 0.9 }, false, "comment"), { kind: "held", why: "spam" })
	assert.deepEqual(decide({ ...calm, spoiler: 0.8 }, false, "comment"), {
		kind: "live",
		spoiler: true,
	})
	assert.deepEqual(decide(calm, true, "comment"), { kind: "held", why: "shouting" })
	assert.deepEqual(decide({ ...calm, dig: 0.5 }, true, "comment"), {
		kind: "refused",
		reason: "dig",
	})
	assert.deepEqual(decide({ ...calm, dig: 0.5 }, false, "comment"), {
		kind: "live",
		spoiler: false,
	})
	assert.deepEqual(decide(calm, true, "review"), { kind: "live", spoiler: false })
	assert.deepEqual(decide(null, false, "comment"), { kind: "held", why: "check" })
})

test("repeats compare words, not case or punctuation", () => {
	assert.equal(sameText("Loved it!! So good."), sameText("loved it so   good"))
	assert.notEqual(sameText("Loved it"), sameText("Hated it"))
})

test("reactions take exactly one emoji, keep skin tones, refuse digs, map Helpful", () => {
	for (const ok of ["👍", "👍🏽", "❤️", "🍿", "👩‍👩‍👧", "🏳️‍🌈", "🇩🇪"]) assert.ok(isOneEmoji(ok), ok)
	for (const bad of ["", "a", "👍👍", "👍 ", ":)", "1", 5, null])
		assert.ok(!isOneEmoji(bad), String(bad))
	assert.ok(isRefusedReaction("🖕"))
	assert.ok(isRefusedReaction("🖕🏿"))
	assert.ok(isHelpful("👍🏾"))
	assert.ok(isHelpful("❤️"))
	assert.ok(isHelpful("❤"))
	assert.ok(!isHelpful("😂"))
})

test("target keys round-trip and refuse anything else", () => {
	const id = ulid(1_700_000_000_000)
	assert.equal(id.length, 26)
	assert.deepEqual(parseTarget(postTarget(id)), { kind: "post", id })
	assert.deepEqual(parseTarget(reviewTarget("u-1", "show", 1399)), {
		kind: "review",
		userId: "u-1",
		mediaType: "show",
		tmdbId: 1399,
	})
	assert.equal(parseTarget("post:'; DROP"), null)
	assert.equal(parseTarget("review:u:book:1"), null)
	assert.ok(ulid(1) < ulid(2))
})

const reader = (id: string | null, over: Partial<Reader> = {}): Reader => ({
	id,
	hiddenFrom: new Set(),
	hiddenForMe: new Set(),
	...over,
})
const post = (over = {}) => ({
	userId: "ana",
	state: "live" as const,
	deleted: false,
	target: "post:A",
	...over,
})

test("who sees what: deleted, blocks, staff hides, holds, pending, hide for me", () => {
	assert.equal(seenBy(post(), reader(null)), "show")
	assert.equal(seenBy(post({ deleted: true }), reader("me")), "drop")
	assert.equal(seenBy(post({ deleted: true }), reader("me"), true), "deleted")
	assert.equal(seenBy(post(), reader("me", { hiddenFrom: new Set(["ana"]) })), "drop")
	assert.equal(seenBy(post(), reader(null, { hiddenFrom: new Set(["ana"]) })), "show")
	for (const state of ["hidden", "held", "pending", "private"] as const) {
		assert.equal(seenBy(post({ state }), reader("me")), "drop", state)
		assert.equal(seenBy(post({ state }), reader("ana")), "show", state)
		assert.equal(seenBy(post({ state }), reader(null)), "drop", state)
	}
	assert.equal(seenBy(post(), reader("me", { hiddenForMe: new Set(["post:A"]) })), "drop")
})

test("a list's comment audience always includes its owner", () => {
	assert.ok(listCommentAllowed("everyone", false, false))
	assert.ok(!listCommentAllowed("following", false, false))
	assert.ok(listCommentAllowed("following", true, false))
	assert.ok(!listCommentAllowed("off", true, false))
	assert.ok(listCommentAllowed("off", false, true))
})

test("covers: until watched on titles, always on share lists, never for the author", () => {
	assert.ok(!covered({ userId: "ana", spoiler: "none" }, "me", false))
	assert.ok(covered({ userId: "ana", spoiler: "check" }, "me", false))
	assert.ok(covered({ userId: "ana", spoiler: "author" }, null, false))
	assert.ok(!covered({ userId: "ana", spoiler: "check" }, "me", true))
	assert.ok(!covered({ userId: "ana", spoiler: "check" }, "ana", false))
	assert.ok(covered({ userId: "ana", spoiler: "author", listId: "L" }, "me", true))
})

test("sorts: yours first, Best by follows, reactors, reviews, newest; Following filters", () => {
	const p = (userId: string, kind: "review" | "comment", at: number, reactors = 0) => ({
		userId,
		kind,
		at,
		reactors,
	})
	const posts = [
		p("bob", "comment", 5, 3),
		p("cy", "review", 4, 3),
		p("ana", "comment", 1),
		p("me", "comment", 0),
		p("dee", "comment", 9),
	]
	const following = new Set(["ana"])
	assert.deepEqual(
		sortPosts(posts, "best", "me", following).map((x) => x.userId),
		["me", "ana", "cy", "bob", "dee"],
	)
	assert.deepEqual(
		sortPosts(posts, "newest", "me", following).map((x) => x.userId),
		["me", "dee", "bob", "cy", "ana"],
	)
	assert.deepEqual(
		sortPosts(posts, "following", "me", following).map((x) => x.userId),
		["me", "ana"],
	)
})
