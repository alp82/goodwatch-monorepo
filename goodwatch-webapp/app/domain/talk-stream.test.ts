// A Talk stream as one reader sees it (spec, sections 3, 4 and 7).
import test from "node:test"
import assert from "node:assert/strict"
import {
	type RawPost,
	type StreamInput,
	afterPick,
	buildStream,
	episodeGate,
	guestStreamParams,
	pendingHere,
	previewCards,
} from "./talk-stream.ts"

const post = (over: Partial<RawPost> & { target: string; userId: string }): RawPost => ({
	kind: "comment",
	body: "words words words words words",
	spoiler: "none",
	state: "live",
	deleted: false,
	parent: null,
	at: 1,
	edited: false,
	score: null,
	listId: null,
	episodeTmdbId: null,
	hiddenBy: null,
	source: "web",
	writtenAt: null,
	why: null,
	...over,
})

const authors = new Map(["me", "ana", "bob", "cy"].map((id) => [id, { handle: id, avatar: null }]))
const input = (over: Partial<StreamInput> = {}): StreamInput => ({
	posts: [],
	reactions: [],
	reader: {
		id: "me",
		hiddenFrom: new Set(),
		hiddenForMe: new Set(),
		following: new Set(),
		followers: new Set(),
	},
	authors,
	audiences: new Map(),
	authorFollows: new Map(),
	watchedTitle: false,
	coverReason: "Covered until you've seen Dune",
	sort: "best",
	offset: 0,
	limit: 5,
	...over,
})

test("covered text never leaves the server; the author sees theirs and gets It isn't a spoiler", () => {
	const posts = [
		post({ target: "post:A", userId: "ana", spoiler: "check" }),
		post({ target: "post:B", userId: "me", spoiler: "check" }),
	]
	const s = buildStream(input({ posts }))
	const ana = s.cards.find((c) => c.target === "post:A")!
	assert.equal(ana.text, null)
	assert.equal(ana.cover, "Covered until you've seen Dune")
	const mine = s.cards.find((c) => c.target === "post:B")!
	assert.equal(mine.text, "words words words words words")
	assert.equal(mine.checkCover, true)
	const watched = buildStream(input({ posts, watchedTitle: true }))
	assert.equal(
		watched.cards.find((c) => c.target === "post:A")!.text,
		"words words words words words",
	)
	assert.equal(watched.cards.find((c) => c.target === "post:A")!.spoiler, true)
})

test("blocked, held, hidden-for-me and staff-hidden posts drop for others; deleted with replies leaves a stub", () => {
	const posts = [
		post({ target: "post:A", userId: "ana" }),
		post({ target: "post:B", userId: "bob", state: "held", hiddenBy: "spam" }),
		post({ target: "post:C", userId: "cy", deleted: true }),
		post({ target: "post:D", userId: "ana", parent: "post:C", kind: "reply", body: "yes" }),
		post({ target: "post:E", userId: "me", state: "held", hiddenBy: "check" }),
		post({ target: "post:F", userId: "cy", state: "hidden" }),
		post({ target: "post:G", userId: "bob" }),
	]
	const s = buildStream(
		input({
			posts,
			reader: {
				id: "me",
				hiddenFrom: new Set(["ana"]),
				hiddenForMe: new Set(["post:G"]),
				following: new Set(),
				followers: new Set(),
			},
		}),
	)
	assert.deepEqual(s.cards.map((c) => c.target).sort(), ["post:E"])
	const guest = buildStream(
		input({
			posts,
			reader: {
				id: null,
				hiddenFrom: new Set(),
				hiddenForMe: new Set(),
				following: new Set(),
				followers: new Set(),
			},
		}),
	)
	const stub = guest.cards.find((c) => c.target === "post:C")!
	assert.equal(stub.deleted, true)
	assert.equal(stub.text, null)
	assert.equal(stub.replies.length, 1)
	assert.equal(
		buildStream(input({ posts })).cards.find((c) => c.target === "post:E")!.note,
		"held-check",
	)
})

test("replies: oldest first, two shown, the author's Off hides them without losing them", () => {
	const posts = [
		post({ target: "post:A", userId: "ana" }),
		...[3, 1, 2].map((at) =>
			post({
				target: `post:R${at}`,
				userId: "bob",
				parent: "post:A",
				kind: "reply",
				at,
				body: `r${at}`,
			}),
		),
	]
	const s = buildStream(input({ posts }))
	assert.deepEqual(
		s.cards[0].replies.map((r) => r.text),
		["r1", "r2"],
	)
	assert.equal(s.cards[0].replyCount, 3)
	assert.equal(s.cards[0].canReply, true)
	const off = buildStream(input({ posts, audiences: new Map([["ana", "off"]]) }))
	assert.equal(off.cards[0].replyCount, 0)
	assert.equal(off.cards[0].canReply, false)
	const following = buildStream(
		input({
			posts,
			audiences: new Map([["ana", "following"]]),
			authorFollows: new Map([["ana", new Set(["bob"])]]),
		}),
	)
	assert.equal(following.cards[0].replyCount, 3)
	assert.equal(following.cards[0].canReply, false)
})

test("reaction pills: counts, most used first, yours marked, blocked reactors left out, Best counts others", () => {
	const posts = [
		post({ target: "post:A", userId: "ana", at: 1 }),
		post({ target: "post:B", userId: "cy", at: 2 }),
	]
	const reactions = [
		{ target: "post:A", userId: "me", reaction: "👍" },
		{ target: "post:A", userId: "bob", reaction: "😂" },
		{ target: "post:A", userId: "cy", reaction: "😂" },
		{ target: "post:B", userId: "bob", reaction: "❤️" },
	]
	const s = buildStream(input({ posts, reactions }))
	assert.deepEqual(s.cards[0].target, "post:A")
	assert.deepEqual(s.cards[0].reactions, [
		{ emoji: "😂", count: 2, names: ["@bob", "@cy"], mine: false },
		{ emoji: "👍", count: 1, names: ["you"], mine: true },
	])
	const blocked = buildStream(
		input({
			posts,
			reactions,
			reader: {
				id: "me",
				hiddenFrom: new Set(["bob"]),
				hiddenForMe: new Set(),
				following: new Set(),
				followers: new Set(),
			},
		}),
	)
	assert.deepEqual(
		blocked.cards.find((c) => c.target === "post:A")!.reactions.map((p) => p.count),
		[1, 1],
	)
})

test("following count, Friend, and pages of the stream", () => {
	const posts = Array.from({ length: 7 }, (_, i) =>
		post({ target: `post:${i}`, userId: i % 2 ? "ana" : "bob", at: i }),
	)
	const reader = {
		id: "me",
		hiddenFrom: new Set<string>(),
		hiddenForMe: new Set<string>(),
		following: new Set(["ana"]),
		followers: new Set(["ana"]),
	}
	const s = buildStream(input({ posts, reader }))
	assert.equal(s.total, 7)
	assert.equal(s.followingCount, 3)
	assert.equal(s.cards.length, 5)
	assert.equal(s.nextOffset, 5)
	assert.equal(s.cards[0].author.friend, true)
	assert.equal(buildStream(input({ posts, reader, offset: 5 })).nextOffset, null)
})

test("the guest preview leaves out spoilers, held and deleted posts", () => {
	const posts = [
		post({ target: "post:A", userId: "ana" }),
		post({ target: "post:B", userId: "bob", spoiler: "author" }),
		post({ target: "post:C", userId: "cy", state: "held" }),
	]
	const s = previewCards({
		posts,
		reactions: [],
		authors,
		audiences: new Map(),
		authorFollows: new Map(),
		limit: 5,
	})
	assert.deepEqual(
		s.cards.map((c) => c.target),
		["post:A"],
	)
	assert.ok(!JSON.stringify(s).includes("held"))
})

test("share-list comments flagged as spoilers stay covered for everyone, even after watching", () => {
	const posts = [post({ target: "post:A", userId: "ana", spoiler: "author", listId: "L" })]
	const s = buildStream(input({ posts, watchedTitle: true }))
	assert.equal(s.cards[0].cover, "Covered because it gives something away")
})

test("picking a reaction switches yours, picking it again takes it back", () => {
	const pills = [
		{ emoji: "😂", count: 2, names: ["@bob", "@cy"], mine: false },
		{ emoji: "👍", count: 1, names: ["you"], mine: true },
	]
	assert.deepEqual(afterPick(pills, "😂"), [
		{ emoji: "😂", count: 3, names: ["you", "@bob", "@cy"], mine: true },
	])
	assert.deepEqual(afterPick(pills, "👍"), [
		{ emoji: "😂", count: 2, names: ["@bob", "@cy"], mine: false },
	])
	assert.deepEqual(
		afterPick(pills, "🍿").map((p) => [p.emoji, p.count, p.mine]),
		[
			["😂", 2, false],
			["🍿", 1, true],
		],
	)
})

test("a share list's Who can comment hides comments without deleting them", () => {
	const posts = [
		post({ target: "post:A", userId: "ana", listId: "L" }),
		post({ target: "post:B", userId: "bob", listId: "L" }),
	]
	const maker = (audience: "everyone" | "following" | "off") =>
		buildStream(
			input({ posts, list: { makerId: "ana", audience, makerFollows: new Set(["bob"]) } }),
		).cards.map((c) => c.target)
	assert.deepEqual(maker("everyone").sort(), ["post:A", "post:B"])
	assert.deepEqual(maker("following").sort(), ["post:A", "post:B"])
	assert.deepEqual(
		buildStream(
			input({ posts, list: { makerId: "ana", audience: "following", makerFollows: new Set() } }),
		).cards.map((c) => c.target),
		["post:A"],
	)
	assert.deepEqual(maker("off"), [])
})

test("a share list's comments are gone for a member blocked either way with its maker", () => {
	const posts = [post({ target: "post:A", userId: "bob", listId: "L" })]
	const list = { makerId: "ana", audience: "everyone" as const, makerFollows: new Set<string>() }
	const reader = {
		id: "me",
		hiddenFrom: new Set(["ana"]),
		hiddenForMe: new Set<string>(),
		following: new Set<string>(),
		followers: new Set<string>(),
	}
	const stream = buildStream(input({ posts, list, reader }))
	assert.deepEqual(stream.cards, [])
	assert.equal(stream.total, 0)
})

test("the publish prompt: a title asks about its pending review and title comments, an episode about its own", () => {
	const review = {
		userId: "me",
		mediaType: "show" as const,
		tmdbId: 1399,
		score: 8,
		text: "A review from Letterboxd with enough words",
		source: "letterboxd",
		writtenAt: 1,
		why: null,
	}
	const comment = (
		id: string,
		episode: { tmdbId: number; season: number; number: number } | null,
		over: { tmdbId?: number; text?: string } = {},
	) => ({
		id,
		mediaType: "show" as const,
		tmdbId: over.tmdbId ?? 1399,
		episode,
		text: over.text ?? "A comment from TV Time with words",
		source: "tvtime",
		writtenAt: 2,
		why: null,
	})
	const comments = [
		comment("SHOW", null),
		comment("E4", { tmdbId: 63056, season: 1, number: 4 }),
		comment("LONG", { tmdbId: 63057, season: 1, number: 5 }, { text: "x".repeat(1001) }),
		comment("OTHER", null, { tmdbId: 1 }),
	]
	assert.deepEqual(
		pendingHere({ mediaType: "show", tmdbId: 1399 }, [review], comments).map((p) => [
			p.kind,
			p.target,
			p.episode,
			p.tooLong,
		]),
		[
			["review", "review:me:show:1399", null, false],
			["comment", "post:SHOW", null, false],
		],
	)
	assert.deepEqual(
		pendingHere({ mediaType: "show", tmdbId: 1399, episodeTmdbId: 63056 }, [review], comments).map(
			(p) => [p.kind, p.target, p.episode],
		),
		[["comment", "post:E4", { season: 1, number: 4 }]],
	)
	const long = pendingHere({ mediaType: "show", tmdbId: 1399, episodeTmdbId: 63057 }, [], comments)
	assert.equal(long[0].tooLong, true)
	assert.deepEqual(pendingHere({ mediaType: "movie", tmdbId: 1399 }, [], comments), [])
})

test("a guest's stream request maps to one shared cache entry: nothing a member sends changes it", () => {
	const base = {
		place: { mediaType: "show" as const, tmdbId: 1399, episodeTmdbId: null },
		sort: "best" as const,
		offset: 0,
		anyway: false,
		coverReason: "Covered until you've seen Severance",
		thread: null,
		season: 2,
		keep: ["post:01KCZ0000000000000000000AA"],
	}
	const key = guestStreamParams(base)
	assert.ok(key)
	assert.deepEqual(guestStreamParams({ ...base, keep: [] }), key)
	assert.equal("keep" in key, false)
	assert.equal(guestStreamParams({ ...base, offset: 7 }), null)
	assert.notEqual(guestStreamParams({ ...base, offset: 20 }), null)
	assert.equal(guestStreamParams({ ...base, coverReason: "x".repeat(81) }), null)
})

test("a covered episode's gate counts its talk as shapes only: up to three placeholder cards, never words", () => {
	const posts = [
		post({ target: "post:A", userId: "ana", episodeTmdbId: 9 }),
		post({ target: "post:B", userId: "bob", episodeTmdbId: 9 }),
		post({ target: "post:C", userId: "ana", episodeTmdbId: 9 }),
		post({ target: "post:D", userId: "lou", episodeTmdbId: 9 }),
		post({ target: "post:E", userId: "blocked", episodeTmdbId: 9 }),
	]
	const reader = {
		id: "me",
		hiddenFrom: new Set(["blocked"]),
		hiddenForMe: new Set<string>(),
		following: new Set<string>(),
		followers: new Set<string>(),
	}
	const stream = buildStream(input({ posts, reader }))
	const gate = episodeGate({ stream, posts, hidden: reader.hiddenFrom, covered: true })
	assert.deepEqual(gate, { count: 3, placeholders: 3 })
	assert.equal(JSON.stringify(gate).includes("text"), false)
	const one = buildStream(input({ posts: posts.slice(0, 1), reader }))
	assert.deepEqual(
		episodeGate({
			stream: one,
			posts: posts.slice(0, 1),
			hidden: reader.hiddenFrom,
			covered: true,
		}),
		{
			count: 1,
			placeholders: 1,
		},
	)
	assert.equal(episodeGate({ stream, posts, hidden: reader.hiddenFrom, covered: false }), null)
	const empty = buildStream(input({ posts: [], reader }))
	assert.equal(
		episodeGate({ stream: empty, posts: [], hidden: reader.hiddenFrom, covered: true }),
		null,
	)
})
