// Talk's Inbox lines: events to addLine / removeActor, and the read-time view of each key for one reader.
import assert from "node:assert/strict"
import { test } from "node:test"
import { type ViewDeps, type ViewPost, toInbox, viewTalkObjects } from "./inbox.server.ts"

const scope = {
	mediaType: "show" as const,
	tmdbId: 1,
	episodeTmdbId: null,
	seasonNumber: null,
	episodeNumber: null,
}

test("replies and list comments gather per post or list; a switched reaction replaces the old emoji; own acts write nothing", async () => {
	const calls: unknown[][] = []
	const inbox = {
		addLine: async (...args: unknown[]) => void calls.push(["add", ...args]),
		removeActor: async (...args: unknown[]) => void calls.push(["remove", ...args]),
	}
	await toInbox(
		{
			kind: "reply",
			userId: "me",
			actorId: "ana",
			target: "post:01KCZ00000000000000000000A",
			reply: "post:01KCZ00000000000000000000R",
			scope,
		},
		inbox,
	)
	await toInbox(
		{
			kind: "reaction",
			userId: "me",
			actorId: "ana",
			target: "post:01KCZ00000000000000000000A",
			reaction: "😂",
			scope,
		},
		inbox,
	)
	await toInbox(
		{
			kind: "reaction-removed",
			userId: "me",
			actorId: "ana",
			target: "post:01KCZ00000000000000000000A",
		},
		inbox,
	)
	await toInbox(
		{ kind: "list-comment", userId: "me", actorId: "bob", listId: "L", comment: "post:C" },
		inbox,
	)
	await toInbox(
		{
			kind: "reply-removed",
			userId: "me",
			actorId: "ana",
			target: "post:01KCZ00000000000000000000A",
			reply: "post:01KCZ00000000000000000000R",
		},
		inbox,
	)
	await toInbox(
		{
			kind: "reply",
			userId: "me",
			actorId: "me",
			target: "post:01KCZ00000000000000000000A",
			reply: "post:S",
			scope,
		},
		inbox,
	)
	assert.deepEqual(calls, [
		[
			"add",
			"me",
			{ kind: "reply", object: "replies:post:01KCZ00000000000000000000A", actorId: "ana" },
		],
		["remove", "me", "reaction", "post:01KCZ00000000000000000000A", "ana"],
		[
			"add",
			"me",
			{
				kind: "reaction",
				object: "post:01KCZ00000000000000000000A",
				actorId: "ana",
				reaction: "😂",
			},
		],
		["remove", "me", "reaction", "post:01KCZ00000000000000000000A", "ana"],
		["add", "me", { kind: "list-comment", object: "list:L", actorId: "bob" }],
		["remove", "me", "reply", "replies:post:01KCZ00000000000000000000A", "ana"],
	])
})

const post = (over: Partial<ViewPost> & { id: string; userId: string }): ViewPost => ({
	body: "First line of it\nsecond line",
	spoiler: "none",
	live: true,
	parent: null,
	listId: null,
	mediaType: "show",
	tmdbId: 1,
	episodeTmdbId: null,
	season: null,
	episode: null,
	at: 1,
	...over,
})

function deps(over: Partial<ViewDeps> = {}): ViewDeps {
	const posts: Record<string, ViewPost> = {
		"01KCZ00000000000000000000A": post({ id: "01KCZ00000000000000000000A", userId: "me" }),
		"01KCZ00000000000000000000E": post({
			id: "01KCZ00000000000000000000E",
			userId: "me",
			episodeTmdbId: 9,
			season: 2,
			episode: 4,
		}),
		"01KCZ00000000000000000000R": post({
			id: "01KCZ00000000000000000000R",
			userId: "ana",
			parent: "post:01KCZ00000000000000000000A",
		}),
		"01KCZ0000000000000000000Q1": post({
			id: "01KCZ0000000000000000000Q1",
			userId: "bob",
			listId: "L",
			mediaType: null,
			tmdbId: null,
		}),
	}
	return {
		hiddenFrom: async () => new Set(),
		post: async (id) => posts[id] ?? null,
		review: async () => ({ live: true, spoiler: "none" }),
		replies: async (target) => Object.values(posts).filter((p) => p.parent === target),
		listComments: async () => [posts["01KCZ0000000000000000000Q1"]],
		list: async () => ({ userId: "me", title: "Rainy day", path: "/u/me/lists/L", private: false }),
		title: async () => ({ name: "Severance", poster: "/p.jpg", path: "/show/1-severance" }),
		watched: async () => true,
		replyAudience: async () => "everyone",
		following: async () => new Set(),
		...over,
	}
}

test("a reply line links to the reply and quotes its first line", async () => {
	const views = await viewTalkObjects(
		"me",
		[
			"replies:post:01KCZ00000000000000000000A",
			"post:01KCZ00000000000000000000A",
			"review:me:show:1",
			"list:L",
		],
		deps(),
	)
	assert.deepEqual(views.get("replies:post:01KCZ00000000000000000000A"), {
		href: "/show/1-severance#post-01KCZ00000000000000000000R",
		about: "your comment on",
		title: { name: "Severance", poster: "/p.jpg" },
		quote: "First line of it",
	})
	assert.equal(
		views.get("post:01KCZ00000000000000000000A")?.href,
		"/show/1-severance#post-01KCZ00000000000000000000A",
	)
	assert.equal(views.get("review:me:show:1")?.about, "your review of")
	assert.deepEqual(views.get("list:L"), {
		href: "/u/me/lists/L#post-01KCZ0000000000000000000Q1",
		about: "your share list",
		detail: "Rainy day",
		quote: "First line of it",
	})
})

test("covered for the reader: an unwatched episode, a spoiler reply, a spoiler list comment", async () => {
	const d = deps({
		watched: async () => false,
		replies: async (target) =>
			target === "post:01KCZ00000000000000000000E"
				? [
						post({
							id: "01KCZ0000000000000000000R2",
							userId: "ana",
							parent: "post:01KCZ00000000000000000000E",
						}),
					]
				: [
						post({
							id: "01KCZ00000000000000000000R",
							userId: "ana",
							parent: "post:01KCZ00000000000000000000A",
							spoiler: "check",
						}),
					],
		listComments: async () => [
			post({ id: "01KCZ0000000000000000000Q1", userId: "bob", listId: "L", spoiler: "author" }),
		],
	})
	const views = await viewTalkObjects(
		"me",
		[
			"replies:post:01KCZ00000000000000000000E",
			"replies:post:01KCZ00000000000000000000A",
			"list:L",
		],
		d,
	)
	assert.equal(
		views.get("replies:post:01KCZ00000000000000000000E")?.covered,
		"Covered until you've watched S2 E4",
	)
	assert.equal(views.get("replies:post:01KCZ00000000000000000000E")?.quote, undefined)
	assert.equal(
		views.get("replies:post:01KCZ00000000000000000000A")?.covered,
		"Covered until you've seen Severance",
	)
	assert.equal(views.get("list:L")?.covered, "Covered because it gives something away")
})

test("gone, held, blocked, someone else's or private: the line drops", async () => {
	const views = await viewTalkObjects(
		"me",
		[
			"replies:post:01KCZ00000000000000000000A",
			"post:01KCZ00000000000000000000X",
			"review:ana:show:1",
			"list:L",
		],
		deps({
			hiddenFrom: async () => new Set(["ana"]),
			list: async () => ({ userId: "me", title: "t", path: "/l", private: true }),
		}),
	)
	assert.deepEqual([...views.keys()], [])
	const held = await viewTalkObjects(
		"me",
		["post:01KCZ00000000000000000000A"],
		deps({ post: async (id) => post({ id, userId: "me", live: false }) }),
	)
	assert.equal(held.size, 0)
})

test("with replies Off the reply lines go; with People I follow only theirs stay; reactions stay either way", async () => {
	const keys = ["replies:post:01KCZ00000000000000000000A", "post:01KCZ00000000000000000000A"]
	const off = await viewTalkObjects("me", keys, deps({ replyAudience: async () => "off" }))
	assert.equal(off.has(keys[0]), false)
	assert.equal(off.has(keys[1]), true)
	const notFollowed = await viewTalkObjects(
		"me",
		keys,
		deps({ replyAudience: async () => "following", following: async () => new Set(["bob"]) }),
	)
	assert.equal(notFollowed.has(keys[0]), false)
	const followed = await viewTalkObjects(
		"me",
		keys,
		deps({ replyAudience: async () => "following", following: async () => new Set(["ana"]) }),
	)
	assert.equal(followed.get(keys[0])?.quote, "First line of it")
})
