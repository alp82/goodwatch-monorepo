// Talk's write rules against an in-memory store (spec, sections 1–6).
import assert from "node:assert/strict"
import { test } from "node:test"
import { status, store, world } from "./talk.fixture.ts"

const me = { id: "me", email_confirmed_at: "2026-01-01" }
const ana = { id: "ana", email_confirmed_at: "2026-01-01" }
const dune = { mediaType: "movie" as const, tmdbId: 438631 }
const words = "The sandworm ride is huge on a big screen"

test("a clean comment goes live, is stored with its check and fires talk posted without text", async () => {
	const w = world()
	const talk = await store(w)
	const result = await talk.post(me, { place: dune, text: words })
	assert.equal(result.ok, true)
	assert.ok(result.ok && result.state === "live" && result.spoiler === "none")
	const [row] = [...w.posts.values()]
	assert.equal(row.body, words)
	assert.equal(row.state, "live")
	assert.equal((row.check_result as { model: string }).model, "jev-test")
	const posted = w.captured.find(([, e]) => e === "talk posted")!
	assert.ok(!JSON.stringify(posted).includes("sandworm"))
	assert.deepEqual(w.limits, ["talk-comment"])
})

test("refusals keep nothing: short, links, repeats and digs, with the prototype's words", async () => {
	const w = world()
	const talk = await store(w)
	assert.deepEqual(await talk.post(me, { place: dune, text: "So good" }), {
		ok: false,
		reason: "short",
		message: "3 more words",
	})
	const link = await talk.post(me, { place: dune, text: "watch it free on freemovies.to tonight" })
	assert.equal(link.ok === false && link.reason, "link")
	assert.equal(w.reads.length, 0, "code steps never reach Jev")
	assert.deepEqual(w.limits, [], "a refusal in code costs no limit")
	await talk.post(me, { place: dune, text: words })
	const again = await talk.post(me, {
		place: { mediaType: "show", tmdbId: 1 },
		text: words.toUpperCase() + ".",
	})
	assert.deepEqual(again, { ok: false, reason: "repeat", message: "You've already posted this." })
	w.answers = { dig: 0.95, spoiler: 0, spam: 0 }
	const dig = await talk.post(me, {
		place: dune,
		text: "Only an idiot would enjoy this boring film",
	})
	assert.equal(
		dig.ok === false && dig.message,
		"Not posted: this reads like a dig at a person. Say what you think of the show instead.",
	)
	assert.equal(w.posts.size, 1)
})

test("the gate, a staff posting block and the limits stop posting before the check", async () => {
	const w = world({ gateFails: new Set(["me"]) })
	const talk = await store(w)
	await assert.rejects(talk.post(me, { place: dune, text: words }), status(403))
	w.gateFails.clear()
	w.settings.set("me|talk_blocked_until", String(w.clock + 86_400_000))
	await assert.rejects(talk.post(me, { place: dune, text: words }), status(403))
	w.settings.clear()
	w.limited = true
	await assert.rejects(talk.post(me, { place: dune, text: words }), status(429))
	assert.equal(w.reads.length, 0)
	assert.equal(w.posts.size, 0)
})

test("spam is held for staff, spoilers covered, the author's own cover stands", async () => {
	const w = world({ answers: { dig: 0, spoiler: 0, spam: 0.9 } })
	const talk = await store(w)
	const spam = await talk.post(me, {
		place: dune,
		text: "Best giveaway ever join my channel now please",
	})
	assert.ok(spam.ok && spam.state === "held" && spam.held === "spam")
	w.answers = { dig: 0, spoiler: 0.9, spam: 0 }
	const spoiler = await talk.post(me, {
		place: dune,
		text: "Paul drinks the water of life at the end",
	})
	assert.ok(spoiler.ok && spoiler.state === "live" && spoiler.spoiler === "check")
	assert.equal(
		spoiler.ok && spoiler.message,
		"Posted under a spoiler cover: it seems to tell what happens.",
	)
	w.answers = { dig: 0, spoiler: 0, spam: 0 }
	const own = await talk.post(me, {
		place: dune,
		text: "Something happens later that I loved",
		spoiler: true,
	})
	assert.ok(own.ok && own.spoiler === "author")
})

test("It isn't a spoiler undoes the check's cover and records it; a staff cover can't be undone", async () => {
	const w = world({ answers: { dig: 0, spoiler: 0.9, spam: 0 } })
	const talk = await store(w)
	const r = await talk.post(me, { place: dune, text: "Paul drinks the water of life at the end" })
	assert.ok(r.ok)
	await talk.setSpoiler(me, r.target, false)
	const row = [...w.posts.values()][0]
	assert.equal(row.spoiler, "none")
	assert.ok((row.check_result as { undone_by_author?: string }).undone_by_author)
	row.spoiler = "staff"
	await assert.rejects(talk.setSpoiler(me, r.target, false), status(403))
	await assert.rejects(talk.setSpoiler(ana, r.target, true), status(404))
})

test("an unanswered check holds the post for its author; the minute job answers it later", async () => {
	const w = world({ answers: "down" })
	const talk = await store(w)
	const r = await talk.post(me, { place: dune, text: words })
	assert.ok(r.ok && r.state === "held" && r.held === "check")
	assert.equal(r.ok && r.message, "Only you can see this until a check finishes.")
	await talk.retryHeld()
	assert.equal([...w.posts.values()][0].state, "held")
	w.answers = { dig: 0, spoiler: 0, spam: 0 }
	await talk.retryHeld()
	assert.equal([...w.posts.values()][0].state, "live")
})

test("shouting is held a few seconds, then goes live; a loud dig is refused at the stricter threshold", async () => {
	const w = world({ answers: { dig: 0.1, spoiler: 0, spam: 0 } })
	const talk = await store(w)
	const r = await talk.post(me, { place: dune, text: "THIS IS THE BEST MOVIE EVER MADE PERIOD" })
	assert.ok(r.ok && r.state === "held" && r.held === "shouting")
	assert.equal(w.timers.length, 1)
	w.timers[0]()
	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal([...w.posts.values()][0].state, "live")
	w.answers = { dig: 0.5, spoiler: 0, spam: 0 }
	const loud = await talk.post(me, { place: dune, text: "WHOEVER LIKES THIS HAS NO TASTE AT ALL" })
	assert.equal(loud.ok, false)
})

test("edits run the check again, keep refused text out and mark edited", async () => {
	const w = world()
	const talk = await store(w)
	const r = await talk.post(me, { place: dune, text: words })
	assert.ok(r.ok)
	const id = r.target.slice(5)
	w.clock += 1000
	const edited = await talk.edit(me, id, words + " and loud")
	assert.ok(edited.ok)
	assert.equal(w.posts.get(id)!.edited_at, w.clock)
	const bad = await talk.edit(me, id, "see it on freemovies.to now for free")
	assert.equal(bad.ok, false)
	assert.equal(w.posts.get(id)!.body, words + " and loud")
	await assert.rejects(talk.edit(ana, id, words), status(404))
})

test("delete is soft and only yours", async () => {
	const w = world()
	const talk = await store(w)
	const r = await talk.post(me, { place: dune, text: words })
	assert.ok(r.ok)
	await assert.rejects(talk.remove(ana, r.target), status(404))
	await talk.remove(me, r.target)
	assert.ok(w.posts.get(r.target.slice(5))!.deleted_at)
})

test("replies: one level, short is fine, blocked or closed refused, the author hears about it", async () => {
	const w = world()
	const talk = await store(w)
	const c = await talk.post(ana, { place: dune, text: words })
	assert.ok(c.ok)
	const reply = await talk.post(me, { parent: c.target, text: "Agreed!" })
	assert.ok(reply.ok && reply.state === "live")
	const row = w.posts.get(reply.ok ? reply.target.slice(5) : "")!
	assert.equal(row.media_type, "movie")
	assert.equal(row.tmdb_id, 438631)
	assert.equal(row.parent, c.target)
	assert.deepEqual(
		w.events.map((e) => (e as { kind: string }).kind),
		["reply"],
	)
	assert.equal((w.events[0] as { userId: string }).userId, "ana")
	assert.ok(reply.ok)
	await assert.rejects(talk.post(ana, { parent: reply.target, text: "Thanks" }), status(400))
	w.settings.set("ana|talk_replies", "following")
	await assert.rejects(talk.post(me, { parent: c.target, text: "Me too" }), status(403))
	w.follows.add("ana|me")
	assert.ok((await talk.post(me, { parent: c.target, text: "Me too" })).ok)
	w.settings.set("ana|talk_replies", "off")
	await assert.rejects(talk.post(me, { parent: c.target, text: "Again here" }), status(403))
	assert.ok((await talk.post(ana, { parent: c.target, text: "My own reply" })).ok)
	w.settings.clear()
	w.blocks.add("ana|me")
	await assert.rejects(talk.post(me, { parent: c.target, text: "Blocked one" }), status(404))
})

test("reactions: one per member, switch, take back, refused digs, never on held posts or across blocks", async () => {
	const w = world()
	const talk = await store(w)
	const c = await talk.post(ana, { place: dune, text: words })
	assert.ok(c.ok)
	assert.deepEqual(await talk.react(me, c.target, "👍🏽"), { reaction: "👍🏽" })
	assert.deepEqual(await talk.react(me, c.target, "😂"), { reaction: "😂" })
	assert.equal(w.reactions.size, 1)
	assert.deepEqual(await talk.react(me, c.target, "😂"), { reaction: null })
	assert.equal(w.reactions.size, 0)
	await assert.rejects(talk.react(me, c.target, "🖕"), status(422))
	await assert.rejects(talk.react(me, c.target, "👍👍"), status(400))
	await assert.rejects(talk.react(me, "post:nope", "👍"), status(400))
	assert.deepEqual(
		w.events
			.filter((e) => (e as { kind: string }).kind.startsWith("reaction"))
			.map((e) => (e as { kind: string }).kind),
		["reaction", "reaction", "reaction-removed"],
	)
	const helpful = w.captured
		.filter(([, e]) => e === "talk reacted")
		.map(([, , p]) => (p as { helpful: boolean }).helpful)
	assert.deepEqual(helpful, [true, false])
	w.answers = { dig: 0, spoiler: 0, spam: 0.9 }
	const held = await talk.post(ana, {
		place: dune,
		text: "Join my channel for daily movie giveaways",
	})
	assert.ok(held.ok)
	await assert.rejects(talk.react(me, held.target, "👍"), status(404))
	w.blocks.add("me|ana")
	await assert.rejects(talk.react(me, c.target, "👍"), status(404))
})

test("reactions need sign-in only, not the gate", async () => {
	const w = world()
	const talk = await store(w)
	const c = await talk.post(ana, { place: dune, text: words })
	assert.ok(c.ok)
	w.gateFails.add("me")
	assert.deepEqual(await talk.react(me, c.target, "❤️"), { reaction: "❤️" })
})

test("reviews: need a score and 5 words, refused text isn't saved, published_at set once, edits marked", async () => {
	const w = world()
	const talk = await store(w)
	await assert.rejects(talk.saveReview(me, { ...dune, text: words }), status(400))
	w.scores.set("me|movie|438631", { score: 9, review: null })
	const short = await talk.saveReview(me, { ...dune, text: "Great" })
	assert.equal(short.ok, false)
	const link = await talk.saveReview(me, { ...dune, text: "more on my blog at cinema.com for you" })
	assert.equal(
		link.ok === false && link.message,
		"Not saved: links and ads can't go in reviews. Take the link out and save again.",
	)
	assert.equal(w.scores.get("me|movie|438631")!.review, null)
	const ok = await talk.saveReview(me, { ...dune, text: words })
	assert.ok(ok.ok && "target" in ok && ok.target === "review:me:movie:438631")
	const first = w.reviews.get("me|movie|438631")!
	assert.equal(first.state, "live")
	assert.equal(first.published_at, w.clock)
	assert.equal(first.edited_at, null)
	assert.ok(w.captured.some(([, e]) => e === "review saved"))
	const at = w.clock
	w.clock += 60_000
	await talk.saveReview(me, { ...dune, text: words + " and the score is perfect" })
	const second = w.reviews.get("me|movie|438631")!
	assert.equal(second.published_at, at)
	assert.equal(second.edited_at, w.clock)
	await talk.saveReview(me, { ...dune, text: "" })
	assert.ok(w.reviews.get("me|movie|438631")!.deleted_at)
	assert.equal(w.scores.get("me|movie|438631")!.review, null)
})

test("a review is never held for shouting", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 10, review: null })
	const r = await talk.saveReview(me, {
		...dune,
		text: "THE BEST MOVIE I HAVE EVER SEEN IN A CINEMA",
	})
	assert.ok(r.ok && "state" in r && r.state === "live")
})

test("imported reviews: pending until answered; publish runs the check, private never returns", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|1", { score: 8, review: words, updated_at: Date.parse("2026-12-20") })
	w.scores.set("me|movie|2", {
		score: 7,
		review: "see it at freemovies.to right now friends",
		updated_at: Date.parse("2026-12-20"),
	})
	w.scores.set("me|movie|3", {
		score: 6,
		review: "A slow start but a strong finish overall",
		updated_at: Date.parse("2026-12-20"),
	})
	await talk.adoptReviews(Date.parse("2026-12-14"))
	assert.deepEqual(
		[...w.reviews.values()].map((r) => r.state),
		["pending", "pending", "pending"],
	)
	assert.equal(w.reads.length, 0)
	const answered = await talk.answerImported(
		me,
		[
			{ mediaType: "movie", tmdbId: 1 },
			{ mediaType: "movie", tmdbId: 2 },
		],
		"publish",
		"talk",
	)
	assert.deepEqual(
		answered.results.map((r) => [r.ok, r.state]),
		[
			[true, "live"],
			[false, "pending"],
		],
	)
	assert.match(answered.results[1].message!, /links/)
	await talk.answerImported(me, [{ mediaType: "movie", tmdbId: 3 }], "private", "talk")
	assert.equal(w.reviews.get("me|movie|3")!.state, "private")
	assert.deepEqual(
		(await talk.pending(me)).map((r) => r.tmdb_id),
		[2],
	)
})

test("web reviews from before launch are checked and go live at the launch time", async () => {
	const w = world()
	const talk = await store(w)
	const launch = Date.parse("2026-12-14")
	w.scores.set("ana|show|1399", { score: 9, review: words, updated_at: Date.parse("2026-11-01") })
	await talk.adoptReviews(launch)
	const row = w.reviews.get("ana|show|1399")!
	assert.equal(row.state, "live")
	assert.equal(row.published_at, launch)
	assert.equal(row.source, "web")
})

test("share-list comments follow the maker's Who can comment and tell the maker", async () => {
	const w = world()
	w.lists.set("L1", {
		id: "L1",
		user_id: "ana",
		title: "Rainy day",
		visibility: "public",
		comments: null,
	})
	w.lists.set("L2", {
		id: "L2",
		user_id: "ana",
		title: "Mine",
		visibility: "private",
		comments: null,
	})
	const talk = await store(w)
	const r = await talk.post(me, { place: { listId: "L1" }, text: words })
	assert.ok(r.ok)
	assert.deepEqual(
		w.events.map((e) => (e as { kind: string }).kind),
		["list-comment"],
	)
	await assert.rejects(
		talk.post(me, { place: { listId: "L2" }, text: words + " two" }),
		status(404),
	)
	w.lists.get("L1")!.comments = "off"
	await assert.rejects(
		talk.post(me, { place: { listId: "L1" }, text: words + " three" }),
		status(403),
	)
	w.lists.get("L1")!.comments = "following"
	w.follows.add("ana|me")
	assert.ok((await talk.post(me, { place: { listId: "L1" }, text: words + " four" })).ok)
})

test("hide for me is undoable", async () => {
	const w = world()
	const talk = await store(w)
	await talk.hide(me, "post:01KCZ0000000000000000000AA", true)
	assert.equal(w.hidden.size, 1)
	await talk.hide(me, "post:01KCZ0000000000000000000AA", false)
	assert.equal(w.hidden.size, 0)
})

test("only the list's maker sets Who can comment", async () => {
	const w = world()
	w.lists.set("L1", {
		id: "L1",
		user_id: "ana",
		title: "Rainy day",
		visibility: "public",
		comments: null,
	})
	const talk = await store(w)
	await assert.rejects(talk.setListComments(me, "L1", "off"), status(404))
	await talk.setListComments(ana, "L1", "following")
	assert.equal(w.lists.get("L1")!.comments, "following")
	await talk.setListComments(ana, "L1", "everyone")
	assert.equal(w.lists.get("L1")!.comments, null)
})
