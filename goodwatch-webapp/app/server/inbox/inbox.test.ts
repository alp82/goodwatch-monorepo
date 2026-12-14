import assert from "node:assert/strict"
import { test } from "node:test"
import { inboxFixture } from "./fixture.ts"

const request = new Request("http://localhost/inbox")
const at = (iso: string) => new Date(iso)
const now = Date.parse("2026-12-13T18:00:00Z")
const DAY = 86_400_000

async function setup() {
	const inbox = await inboxFixture()
	Object.assign(inbox.db.handles, { me: "me", ana: "ana", ben: "ben", cy: "cy" })
	inbox.db.followers = ["ana", "ben", "cy"]
	return inbox
}

test("follows on one day gather into one line, newest last, and a new actor reopens a read line", async () => {
	const { db, addLine, markViewed, inboxCount } = await setup()
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-13T08:00:00Z") })
	await markViewed("me", ["follow::2026-12-13"])
	assert.equal((await inboxCount("me", now)).count, 0)
	await addLine("me", { kind: "follow", actorId: "ben", at: at("2026-12-13T09:00:00Z") })
	assert.equal(db.rows.length, 1)
	assert.deepEqual(db.rows[0].actor_ids, ["ana", "ben"])
	assert.equal(db.rows[0].read_at, null)
	assert.equal((await inboxCount("me", now)).count, 1)
	await addLine("me", { kind: "follow", actorId: "cy", at: at("2026-12-14T09:00:00Z") })
	assert.equal(db.rows.length, 2)
})

test("no second follow line for the same pair within 30 days, and no line about yourself", async () => {
	const { db, addLine } = await setup()
	assert.equal(
		await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-01T08:00:00Z") }),
		true,
	)
	assert.equal(
		await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-20T08:00:00Z") }),
		false,
	)
	assert.equal(
		await addLine("me", { kind: "follow", actorId: "ana", at: at("2027-01-02T08:00:00Z") }),
		true,
	)
	assert.equal(await addLine("me", { kind: "follow", actorId: "me" }), false)
	assert.equal(db.rows.length, 2)
})

test("a producer never fails over the Inbox", async () => {
	const { db, addLine } = await setup()
	db.rows = null as unknown as never[]
	const warn = console.warn
	console.warn = () => {}
	try {
		assert.equal(await addLine("me", { kind: "follow", actorId: "ana" }), false)
	} finally {
		console.warn = warn
	}
})

test("the bell reads follows, drops blocked, deleted and unfollowed actors, and offers Follow back to one follower", async () => {
	const { db, addLine, readInbox } = await setup()
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-13T08:00:00Z") })
	await addLine("me", { kind: "follow", actorId: "ben", at: at("2026-12-12T08:00:00Z") })
	await addLine("me", { kind: "follow", actorId: "cy", at: at("2026-12-12T09:00:00Z") })
	await addLine("me", { kind: "follow", actorId: "gone", at: at("2026-12-12T10:00:00Z") })
	let page = await readInbox(request, "me", { limit: 15, now })
	assert.deepEqual(
		page.lines.map((l: { handles: string[] }) => l.handles),
		[["ana"], ["cy", "ben"]],
	)
	assert.equal(page.lines[0].href, "/u/ana")
	assert.equal(page.lines[0].follow, "followsYou")
	assert.equal(page.lines[1].href, "/u/me/follows?tab=followers")
	assert.equal(page.count, 2)
	db.hidden = ["cy"]
	db.followers = ["ana"]
	page = await readInbox(request, "me", { limit: 15, now })
	assert.deepEqual(
		page.lines.map((l: { handles: string[] }) => l.handles),
		[["ana"]],
	)
	assert.equal(page.count, 1)
})

test("a badge line counts until its step is seen anywhere; viewing it in the Inbox marks the step seen", async () => {
	const { db, addLine, readInbox, inboxCount, markViewed } = await setup()
	db.unseen = ["feature-found-it:2"]
	await addLine("me", {
		kind: "badge",
		object: "badge:feature-found-it:2",
		at: at("2026-12-13T08:00:00Z"),
	})
	const page = await readInbox(request, "me", { limit: 15, now })
	assert.equal(page.lines[0].href, "/u/me/badges/feature-found-it")
	assert.equal(page.lines[0].badge.label, "Found it: 10 titles")
	assert.equal(page.lines[0].unread, true)
	assert.equal(page.count, 1)
	db.unseen = []
	assert.equal((await inboxCount("me", now)).count, 0)
	db.unseen = ["feature-found-it:2"]
	assert.equal((await markViewed("me", [page.lines[0].id])).count, 0)
	assert.deepEqual(db.steps, [["feature-found-it", 2]])
	assert.deepEqual(
		db.events.map((e: unknown[]) => e[1]),
		["badge seen"],
	)
})

test("a switched-off kind hides and uncounts its lines, and switching it on shows them again", async () => {
	const { db, addLine, readInbox } = await setup()
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-13T08:00:00Z") })
	db.settings = { inbox_follow: "off" }
	let page = await readInbox(request, "me", { limit: 15, now })
	assert.equal(page.lines.length, 0)
	assert.equal(page.count, 0)
	db.settings = { inbox_follow: "on" }
	page = await readInbox(request, "me", { limit: 15, now })
	assert.equal(page.lines.length, 1)
	assert.equal(page.count, 1)
})

test("the badge launch line shows without counting, until opened from anywhere", async () => {
	const { db, readInbox, markViewed } = await setup()
	db.launch = { inbox_line: "Your badges are here", opened_at: null }
	db.launchedAt = now - 3 * DAY
	const page = await readInbox(request, "me", { limit: 15, now })
	assert.deepEqual(
		page.lines.map((l: { kind: string; href: string }) => [l.kind, l.href]),
		[["badge-launch", "/u/me/badges"]],
	)
	assert.equal(page.lines[0].unread, false)
	assert.equal(page.count, 0)
	assert.deepEqual(page.groups, ["badges"])
	await markViewed("me", ["badge-launch"])
	assert.ok(
		db.writes.some(([sql]: [string]) => /UPDATE doc\.user_badge_launch SET opened_at/.test(sql)),
	)
	db.settings = { inbox_badge: "off" }
	assert.equal((await readInbox(request, "me", { limit: 15, now })).lines.length, 0)
})

test("newly available titles show without counting and never clear the Watch key's number", async () => {
	const { db, readInbox, markAllRead } = await setup()
	db.landed = {
		movies: [
			{
				mediaType: "movie",
				tmdbId: 7,
				title: "Wildwood",
				poster_path: "/w.jpg",
				at: now - DAY,
				days: 1,
				service: { name: "Netflix" },
			},
			{
				mediaType: "movie",
				tmdbId: 8,
				title: "Old",
				poster_path: null,
				at: now - 20 * DAY,
				days: 20,
				service: null,
			},
		],
		shows: [],
	}
	const page = await readInbox(request, "me", { limit: 15, now })
	assert.deepEqual(
		page.lines.map((l: { kind: string }) => l.kind),
		["available"],
		"only the 14 days of Recently landed",
	)
	assert.equal(page.lines[0].service, "Netflix")
	assert.equal(page.lines[0].href, "/movie/7-wildwood")
	assert.equal(page.lines[0].unread, false)
	assert.equal(page.count, 0)
	assert.deepEqual(page.groups, ["wishlist"])
	// The Watch key's number is the newly available signal's own: the Inbox never writes the My movies or My shows visit.
	await markAllRead("me")
	assert.ok(db.writes.every(([sql]: [string]) => !/visit/i.test(sql)))
	// Nothing is stored: a title that left the member's services is simply no longer in Recently landed.
	assert.ok(db.writes.every(([sql]: [string]) => !/INSERT/i.test(sql)))
	db.landed = { movies: [], shows: [] }
	assert.equal((await readInbox(request, "me", { limit: 15, now })).lines.length, 0)
	db.landed = {
		movies: [
			{
				mediaType: "movie",
				tmdbId: 7,
				title: "Wildwood",
				poster_path: null,
				at: now - DAY,
				days: 1,
				service: null,
			},
		],
		shows: [],
	}
	db.settings = { inbox_available: "off" }
	assert.equal((await readInbox(request, "me", { limit: 15, now })).lines.length, 0)
})

test("Talk lines plug in through addLine and show once Talk resolves their post", async () => {
	const { db, addLine, readInbox, removeActor } = await setup()
	await addLine("me", {
		kind: "reply",
		object: "comment:1",
		actorId: "ana",
		at: at("2026-12-13T08:00:00Z"),
	})
	await addLine("me", {
		kind: "reaction",
		object: "review:9",
		actorId: "ana",
		reaction: "👍",
		at: at("2026-12-13T09:00:00Z"),
	})
	await addLine("me", {
		kind: "reaction",
		object: "review:9",
		actorId: "ben",
		reaction: "👍",
		at: at("2026-12-13T09:10:00Z"),
	})
	await addLine("me", {
		kind: "reaction",
		object: "review:9",
		actorId: "ben",
		reaction: "🍿",
		at: at("2026-12-13T09:20:00Z"),
	})
	await addLine("me", {
		kind: "list-comment",
		object: "list:3",
		actorId: "cy",
		at: at("2026-12-13T10:00:00Z"),
	})
	let page = await readInbox(request, "me", { limit: 15, now })
	assert.equal(page.lines.length, 0, "no Talk post resolves yet")
	assert.equal(page.count, 0)
	db.objects = {
		"comment:1": {
			href: "/show/1-severance#comment-1",
			about: "your comment on",
			title: { name: "Severance", poster: null },
			detail: "S2 E4",
			covered: "Covered until you've watched S2 E4",
			quote: "secret",
		},
		"review:9": {
			href: "/movie/9-dune#review-ana",
			about: "your review of",
			title: { name: "Dune", poster: null },
		},
		"list:3": {
			href: "/u/me/lists/3#comment-5",
			about: "your share list",
			detail: "Comfort rewatches",
			quote: "Such a mood.",
		},
	}
	page = await readInbox(request, "me", { limit: 15, now })
	const byKind = Object.fromEntries(page.lines.map((l: { kind: string }) => [l.kind, l]))
	assert.equal(byKind.reply.href, "/show/1-severance#comment-1")
	assert.equal(byKind.reply.quote, undefined, "a covered reply never shows its words")
	assert.equal(byKind.reply.covered, "Covered until you've watched S2 E4")
	assert.deepEqual(byKind.reaction.reactions, [
		["👍", 2],
		["🍿", 1],
	])
	assert.deepEqual(byKind.reaction.handles, ["ben", "ana"])
	assert.equal(byKind["list-comment"].quote, "Such a mood.")
	assert.equal(page.count, 3)
	await removeActor("me", "reaction", "review:9", "ben", "👍")
	await removeActor("me", "reaction", "review:9", "ana", "👍")
	page = await readInbox(request, "me", { limit: 15, now })
	const reaction = page.lines.find((l: { kind: string }) => l.kind === "reaction")
	assert.deepEqual(reaction.reactions, [["🍿", 1]])
	assert.deepEqual(reaction.handles, ["ben"])
	await removeActor("me", "reaction", "review:9", "ben")
	assert.equal(db.rows.filter((r: { kind: string }) => r.kind === "reaction").length, 0)
	assert.equal((await readInbox(request, "me", { limit: 15, group: "talk", now })).lines.length, 2)
})

test("viewed lines lower the number one by one; Mark all read clears the rest", async () => {
	const { addLine, markViewed, markAllRead, inboxCount, viewedIds } = await setup()
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-13T08:00:00Z") })
	await addLine("me", { kind: "follow", actorId: "ben", at: at("2026-12-12T08:00:00Z") })
	await addLine("me", { kind: "follow", actorId: "cy", at: at("2026-12-11T08:00:00Z") })
	assert.equal((await inboxCount("me", now)).count, 3)
	assert.deepEqual(await markViewed("me", ["follow::2026-12-13", "someone-elses-line"]), {
		count: 2,
		fresh: { people: 2 },
	})
	assert.deepEqual(await markAllRead("me"), { before: 2, count: 0, fresh: {} })
	assert.deepEqual(viewedIds(["a", "a", 3, "b"]), ["a", "b"])
	assert.equal(viewedIds("a").length, 0)
})

test("the bell's number is cached per member and kinds switched on, and every write to it resets it", async () => {
	const { db, addLine, markViewed, markAllRead, removeActor, cachedInboxCount } = await setup()
	assert.equal(db.cacheDeclared.staleMinutes, 0, "a member's number is never served stale")
	assert.ok(db.cacheDeclared.ttlMinutes <= 1)
	const key = (on: string) => ({ name: db.cacheDeclared.name, params: { userId: "me", on } })
	const all = "available,badge,badge-launch,follow,list-comment,reaction,reply"
	assert.equal((await cachedInboxCount("me")).count, 0)
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-13T08:00:00Z") })
	assert.deepEqual(db.resets.at(-1), key(all), "a new line resets the member's number")
	assert.equal((await cachedInboxCount("me")).count, 1)
	const reads = db.reads.length
	assert.equal((await cachedInboxCount("me")).count, 1)
	assert.equal(db.reads.length, reads, "a second page load is answered from the cache")
	db.settings = { inbox_follow: "off" }
	assert.equal((await cachedInboxCount("me")).count, 0, "a switch change reads its own entry")
	assert.deepEqual(db.cacheReads.at(-1), key(all.replace("follow,", "")))
	db.settings = {}
	db.resets = []
	await markViewed("me", ["follow::2026-12-13"])
	await markAllRead("me")
	await addLine("me", { kind: "reply", object: "comment:1", actorId: "ana" })
	await removeActor("me", "reply", "comment:1", "ana")
	assert.deepEqual(db.resets, [key(all), key(all), key(all), key(all)])
	assert.equal((await cachedInboxCount("me")).count, 0)
})

test("no Inbox statement names the reserved word object", async () => {
	const { db, addLine, removeActor, readInbox, markViewed, markAllRead, inboxCount } = await setup()
	db.objects = { "comment:1": { href: "/x", about: "your comment on" } }
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-13T08:00:00Z") })
	await addLine("me", {
		kind: "badge",
		object: "badge:feature-found-it:1",
		at: at("2026-12-13T09:00:00Z"),
	})
	await addLine("me", { kind: "reaction", object: "comment:1", actorId: "ben", reaction: "👍" })
	db.unseen = ["feature-found-it:1"]
	const page = await readInbox(request, "me", { limit: 15, now })
	assert.equal(page.lines.length, 3, "every stored line still reads back")
	await markViewed("me", ["badge:badge:feature-found-it:1:2026-12-13"])
	assert.deepEqual(
		db.steps,
		[["feature-found-it", 1]],
		"a viewed badge line still marks its step seen",
	)
	await removeActor("me", "reaction", "comment:1", "ben")
	await markAllRead("me")
	await inboxCount("me", now)
	const statements = [...db.reads, ...db.writes]
		.map(([sql]: [string]) => sql)
		.filter((sql: string) => sql.includes("user_inbox"))
	assert.ok(statements.length > 8)
	// CrateDB refuses object as a column name; the column is subject.
	assert.deepEqual(
		statements.filter((sql: string) => /\bobject\b/i.test(sql)),
		[],
	)
})

test("pages go back 30 at a time and stop at a year", async () => {
	const { db, addLine, readInbox } = await setup()
	for (let i = 0; i < 70; i++) {
		db.handles["m" + i] = "m" + i
		db.followers.push("m" + i)
		await addLine("me", { kind: "follow", actorId: "m" + i, at: new Date(now - i * 6 * DAY) })
	}
	const first = await readInbox(request, "me", { limit: 30, now })
	assert.equal(first.lines.length, 30)
	assert.equal(first.more, true)
	const second = await readInbox(request, "me", { limit: 30, before: first.next, now })
	assert.equal(second.lines.length, 30)
	assert.ok(second.lines[0].at < first.lines.at(-1).at)
	const third = await readInbox(request, "me", { limit: 30, before: second.next, now })
	// 70 lines six days apart reach back 414 days; a year keeps 61 of them.
	assert.equal(first.lines.length + second.lines.length + third.lines.length, 61)
	assert.equal(third.more, false)
	assert.equal(third.next, null)
})

test("lines sharing a moment all survive a page boundary", async () => {
	const { db, addLine, readInbox } = await setup()
	// Titles that landed on one day share its midnight; badge steps from one count can share a millisecond.
	db.landed = {
		movies: Array.from({ length: 10 }, (_, i) => ({
			mediaType: "movie",
			tmdbId: 100 + i,
			title: "Landed " + i,
			poster_path: null,
			at: Date.parse("2026-12-11T00:00:00Z"),
			days: 2,
			service: null,
		})),
		shows: [],
	}
	for (let i = 0; i < 4; i++)
		await addLine("me", {
			kind: "badge",
			object: `badge:feature-found-it:${i + 1}`,
			at: at("2026-12-10T12:00:00Z"),
		})
	for (let i = 0; i < 25; i++) {
		db.handles["m" + i] = "m" + i
		db.followers.push("m" + i)
		await addLine("me", {
			kind: "follow",
			actorId: "m" + i,
			at: new Date(now - i * DAY - 3_600_000),
		})
	}
	const seen: string[] = []
	let before: unknown
	for (let pages = 0; pages < 5; pages++) {
		const page = await readInbox(request, "me", { limit: 12, before, now })
		seen.push(...page.lines.map((l: { id: string }) => l.id))
		if (!page.next) break
		before = page.next
	}
	assert.equal(new Set(seen).size, seen.length, "no line twice")
	assert.equal(seen.length, 25 + 10 + 4)
})

test("a page that has to drop many lines never skips older ones", async () => {
	const { db, addLine, readInbox } = await setup()
	// 60 replies on deleted posts: more dropped lines than the margin a page reads past its size.
	for (let i = 0; i < 60; i++)
		await addLine("me", {
			kind: "reply",
			object: "comment:" + i,
			actorId: "ben",
			at: new Date(now - i * 60_000),
		})
	await addLine("me", { kind: "follow", actorId: "ana", at: at("2026-12-11T08:00:00Z") })
	db.landed = {
		movies: [
			{
				mediaType: "movie",
				tmdbId: 7,
				title: "Wildwood",
				poster_path: null,
				at: Date.parse("2026-12-10T00:00:00Z"),
				days: 3,
				service: null,
			},
		],
		shows: [],
	}
	const seen: string[] = []
	let before: unknown
	for (let pages = 0; pages < 10; pages++) {
		const page = await readInbox(request, "me", { limit: 15, before, now })
		seen.push(...page.lines.map((l: { kind: string }) => l.kind))
		if (!page.next) break
		before = page.next
	}
	assert.deepEqual(seen, ["follow", "available"], "the follow line comes before the older arrival")
})

test("activity reactions gather on the actor's row and drop blocked members, switches and withdrawals", async () => {
	const { toInbox } = await import("../talk/inbox.server.ts")
	const inbox = await setup()
	const { db, readInbox } = inbox
	const target = "activity:me:rated:movie:10"
	db.objects[target] = {
		href: "/movie/10",
		about: "your rating of",
		title: { name: "Film", poster: null },
	}
	const read = async () => (await readInbox(request, "me", { limit: 15, now: Date.now() })).lines
	const react = (actorId: string, reaction: string) =>
		toInbox(
			{ kind: "reaction", target, userId: "me", actorId, reaction, scope: { activity: target } },
			inbox,
		)
	await react("ana", "👍")
	await react("ben", "🍿")
	await react("ana", "🍿")
	const lines = await read()
	assert.equal(lines.length, 1)
	assert.deepEqual(lines[0].reactions, [["🍿", 2]])
	db.hidden = ["ana"]
	assert.deepEqual((await read())[0].reactions, [["🍿", 1]])
	await toInbox({ kind: "reaction-removed", target, userId: "me", actorId: "ben" }, inbox)
	assert.equal((await read()).length, 0)
})

test("reaction changes are searchable before a quick switch, withdrawal or bell read", async () => {
	const { db, addLine, removeActor } = await setup()
	const object = "activity:me:rated:movie:10"
	for (const actorId of ["ana", "ben"]) {
		await addLine("me", { kind: "reaction", object, actorId, reaction: "🍿" })
		assert.equal(db.writes.at(-1)[0], "REFRESH TABLE doc.user_inbox")
	}
	for (const actorId of ["ana", "ben"]) {
		await removeActor("me", "reaction", object, actorId)
		assert.equal(db.writes.at(-1)[0], "REFRESH TABLE doc.user_inbox")
	}
	assert.equal(db.rows.length, 0)
})

test("daily upkeep refreshes then removes only picks older than the eight prior Berlin weeks", async () => {
	const { db, pruneInbox } = await setup()
	await pruneInbox(Date.parse("2027-01-10T23:30Z"))
	assert.deepEqual(
		db.writes.filter(([sql]: [string]) => sql.includes("user_weekly_pick")),
		[
			["REFRESH TABLE doc.user_weekly_pick", []],
			["DELETE FROM doc.user_weekly_pick WHERE week < ?", ["2026-W47"]],
		],
	)
})
