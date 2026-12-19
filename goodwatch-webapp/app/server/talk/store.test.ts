// Talk's write rules against an in-memory store (spec, sections 1–6).
import assert from "node:assert/strict"
import { test } from "node:test"
import { PUBLISH_BATCH } from "../../domain/talk.ts"
import { status, store, world } from "./talk.fixture.ts"

const me = { id: "me", email_confirmed_at: "2026-01-01" }
const ana = { id: "ana", email_confirmed_at: "2026-01-01" }
const dune = { mediaType: "movie" as const, tmdbId: 438631 }
const discussion = {
	mediaType: "show" as const,
	tmdbId: 1399,
	episode: { tmdbId: 63056, season: 1, number: 4 },
}
const words = "The sandworm ride is huge on a big screen"

test("title comments are rejected even from a stale client", async () => {
	const w = world()
	const talk = await store(w)
	for (const mediaType of ["movie", "show"]) {
		const oldRequest = JSON.parse(
			JSON.stringify({ place: { mediaType, tmdbId: 1399, episode: null }, text: words }),
		)
		await assert.rejects(talk.post(me, oldRequest), status(400))
	}
	assert.equal(w.posts.size, 0)
	assert.equal(w.reads.length, 0)
})

test("a clean comment goes live, is stored with its check and fires talk posted without text", async () => {
	const w = world()
	const talk = await store(w)
	const result = await talk.post(me, { place: discussion, text: words })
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
	assert.deepEqual(await talk.post(me, { place: discussion, text: "So good" }), {
		ok: false,
		reason: "short",
		message: "3 more words",
	})
	const link = await talk.post(me, {
		place: discussion,
		text: "watch it free on freemovies.to tonight",
	})
	assert.equal(link.ok === false && link.reason, "link")
	assert.equal(w.reads.length, 0, "code steps never reach Jev")
	assert.deepEqual(w.limits, [], "a refusal in code costs no limit")
	await talk.post(me, { place: discussion, text: words })
	const again = await talk.post(me, {
		place: { ...discussion, tmdbId: 1 },
		text: words.toUpperCase() + ".",
	})
	assert.deepEqual(again, { ok: false, reason: "repeat", message: "You've already posted this." })
	w.answers = { dig: 0.95, spoiler: 0, spam: 0 }
	const dig = await talk.post(me, {
		place: discussion,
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
	await assert.rejects(talk.post(me, { place: discussion, text: words }), status(403))
	w.gateFails.clear()
	w.settings.set("me|talk_blocked_until", String(w.clock + 86_400_000))
	await assert.rejects(talk.post(me, { place: discussion, text: words }), status(403))
	w.settings.clear()
	w.limited = true
	await assert.rejects(talk.post(me, { place: discussion, text: words }), status(429))
	assert.equal(w.reads.length, 0)
	assert.equal(w.posts.size, 0)
})

test("spam is held for staff, spoilers covered, the author's own cover stands", async () => {
	const w = world({ answers: { dig: 0, spoiler: 0, spam: 0.9 } })
	const talk = await store(w)
	const spam = await talk.post(me, {
		place: discussion,
		text: "Best giveaway ever join my channel now please",
	})
	assert.ok(spam.ok && spam.state === "held" && spam.held === "spam")
	w.answers = { dig: 0, spoiler: 0.9, spam: 0 }
	const spoiler = await talk.post(me, {
		place: discussion,
		text: "Paul drinks the water of life at the end",
	})
	assert.ok(spoiler.ok && spoiler.state === "live" && spoiler.spoiler === "check")
	assert.equal(
		spoiler.ok && spoiler.message,
		"Posted under a spoiler cover: it seems to tell what happens.",
	)
	w.answers = { dig: 0, spoiler: 0, spam: 0 }
	const own = await talk.post(me, {
		place: discussion,
		text: "Something happens later that I loved",
		spoiler: true,
	})
	assert.ok(own.ok && own.spoiler === "author")
})

test("It isn't a spoiler undoes the check's cover and records it; a staff cover can't be undone", async () => {
	const w = world({ answers: { dig: 0, spoiler: 0.9, spam: 0 } })
	const talk = await store(w)
	const r = await talk.post(me, {
		place: discussion,
		text: "Paul drinks the water of life at the end",
	})
	assert.ok(r.ok)
	await talk.setSpoiler(me, r.target, false)
	const row = [...w.posts.values()][0]
	assert.equal(row.spoiler, "none")
	assert.ok((row.check_result as { undone_by_author?: string }).undone_by_author)
	row.spoiler = "staff"
	await assert.rejects(talk.setSpoiler(me, r.target, false), status(403))
	await assert.rejects(talk.setSpoiler(ana, r.target, true), status(404))
})

test("the minute job leaves a shouting hold to its own timer, and frees one whose timer was lost", async () => {
	const w = world({ answers: { dig: 0.1, spoiler: 0, spam: 0 } })
	const talk = await store(w)
	const r = await talk.post(me, {
		place: discussion,
		text: "THIS IS THE BEST MOVIE EVER MADE PERIOD",
	})
	assert.ok(r.ok && r.state === "held")
	w.clock += 10_000
	await talk.retryHeld()
	assert.equal([...w.posts.values()][0].state, "held")
	w.clock += 120_000
	await talk.retryHeld()
	assert.equal([...w.posts.values()][0].state, "live")
})

test("an unanswered check holds the post for its author; the minute job answers it later", async () => {
	const w = world({ answers: "down" })
	const talk = await store(w)
	const r = await talk.post(me, { place: discussion, text: words })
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
	const r = await talk.post(me, {
		place: discussion,
		text: "THIS IS THE BEST MOVIE EVER MADE PERIOD",
	})
	assert.ok(r.ok && r.state === "held" && r.held === "shouting")
	assert.equal(w.timers.length, 1)
	w.timers[0]()
	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal([...w.posts.values()][0].state, "live")
	w.answers = { dig: 0.5, spoiler: 0, spam: 0 }
	const loud = await talk.post(me, {
		place: discussion,
		text: "WHOEVER LIKES THIS HAS NO TASTE AT ALL",
	})
	assert.equal(loud.ok, false)
})

test("edits run the check again, keep refused text out and mark edited", async () => {
	const w = world()
	const talk = await store(w)
	const r = await talk.post(me, { place: discussion, text: words })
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
	const r = await talk.post(me, { place: discussion, text: words })
	assert.ok(r.ok)
	await assert.rejects(talk.remove(ana, r.target), status(404))
	await talk.remove(me, r.target)
	assert.ok(w.posts.get(r.target.slice(5))!.deleted_at)
})

test("replies: one level, short is fine, blocked refused, the author hears about it", async () => {
	const w = world()
	const talk = await store(w)
	const c = await talk.post(ana, { place: discussion, text: words })
	assert.ok(c.ok)
	const reply = await talk.post(me, { parent: c.target, text: "Agreed!" })
	assert.ok(reply.ok && reply.state === "live")
	const row = w.posts.get(reply.ok ? reply.target.slice(5) : "")!
	assert.equal(row.media_type, "show")
	assert.equal(row.tmdb_id, 1399)
	assert.equal(row.episode_tmdb_id, 63056)
	assert.equal(row.parent, c.target)
	assert.deepEqual(
		w.events.map((e) => (e as { kind: string }).kind),
		["reply"],
	)
	assert.equal((w.events[0] as { userId: string }).userId, "ana")
	assert.ok(reply.ok)
	await assert.rejects(talk.post(ana, { parent: reply.target, text: "Thanks" }), status(400))
	assert.ok((await talk.post(me, { parent: c.target, text: "Me too" })).ok)
	assert.ok((await talk.post(ana, { parent: c.target, text: "My own reply" })).ok)
	w.settings.clear()
	w.blocks.add("ana|me")
	await assert.rejects(talk.post(me, { parent: c.target, text: "Blocked one" }), status(404))
})

test("reactions: one per member, switch, take back, refused digs, never on held posts or across blocks", async () => {
	const w = world()
	const talk = await store(w)
	const c = await talk.post(ana, { place: discussion, text: words })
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
		place: discussion,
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
	const c = await talk.post(ana, { place: discussion, text: words })
	assert.ok(c.ok)
	w.gateFails.add("me")
	assert.deepEqual(await talk.react(me, c.target, "❤️"), { reaction: "❤️" })
})

test("a review without a rating can be published, replied to, edited and removed", async () => {
	const w = world()
	const talk = await store(w)
	const key = "me|movie|438631"
	const saved = await talk.saveReview(me, { ...dune, text: words })
	assert.ok(saved.ok && "target" in saved)
	assert.equal(saved.target, "review:me:movie:438631")
	assert.deepEqual(w.scores.get(key), { score: null, review: words })
	assert.equal(w.reviews.get(key)?.state, "live")
	assert.equal(w.firsts.get("title|movie:438631")?.scored, false)
	assert.deepEqual(w.credited, [])
	assert.ok((await talk.post(ana, { parent: saved.target, text: "Absolutely!" })).ok)
	await talk.saveReview(me, { ...dune, text: words + " and worth a second watch" })
	assert.equal(w.reviews.size, 1)
	assert.equal(w.scores.get(key)?.score, null)
	await talk.remove(me, saved.target)
	assert.equal(w.scores.get(key)?.review, null)
})

test("short reviews stay private until expanded and can be made private again", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	const mine = () => talk.myReview(me.id, dune.mediaType, dune.tmdbId)
	assert.equal(await mine(), null)
	const short = await talk.saveReview(me, {
		...dune,
		text: " Great ",
		spoiler: true,
		scoredOwner: me.id,
	})
	assert.deepEqual(short, {
		ok: true,
		target: "review:me:movie:438631",
		state: "private",
		spoiler: "author",
	})
	assert.deepEqual(await mine(), {
		text: "Great",
		spoiler: true,
		state: "private",
		updatedAt: w.clock,
	})
	assert.equal(await talk.myReview(null, "movie", dune.tmdbId), null)
	assert.equal(await talk.myReview(ana.id, "movie", dune.tmdbId), null)
	assert.equal(w.reviews.get("me|movie|438631")!.published_at, null)
	w.clock += 1000
	await talk.saveReview(me, { ...dune, text: "The music was great" })
	assert.equal((await mine())?.updatedAt, w.clock)
	assert.equal(w.reads.length, 0)
	assert.deepEqual(w.publications, [])
	await talk.answerImported(me, [dune], "publish", "talk")
	assert.equal((await mine())?.state, "private")
	w.clock += 1000
	await talk.saveReview(me, { ...dune, text: "The music was really great" })
	assert.equal((await mine())?.state, "live")
	assert.equal(w.reads.length, 1)
	assert.equal(w.publications.length, 1)
	await talk.saveReview(me, { ...dune, text: "Lovely" })
	assert.equal((await mine())?.state, "private")
	assert.deepEqual(w.invalidated, [dune])
	// A note the writer meant to keep stays private even when the server counts five words.
	const reads = w.reads.length
	await talk.saveReview(me, { ...dune, text: "good-but-flawed and slow, still", private: true })
	assert.equal((await mine())?.state, "private")
	assert.equal(w.reads.length, reads)
	await talk.saveReview(me, { ...dune, text: "" })
	assert.equal(await mine(), null)
})

test("reviews: refused text isn't saved, published_at set once, edits marked", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	assert.equal((await talk.saveReview(me, { ...dune, text: "cinema.com" })).ok, false)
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

test("a review staff hid can't be put back live by editing it; taking it down still works", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	await talk.saveReview(me, { ...dune, text: words })
	const row = w.reviews.get("me|movie|438631")!
	w.reviews.set("me|movie|438631", {
		...row,
		state: "hidden",
		hidden_by: "staff",
		hidden_at: w.clock,
	})
	await assert.rejects(
		talk.saveReview(me, { ...dune, text: words + " with a fresh line" }),
		status(403),
	)
	assert.equal(w.reviews.get("me|movie|438631")!.state, "hidden")
	assert.equal(w.scores.get("me|movie|438631")!.review, words)
	const removed = await talk.saveReview(me, { ...dune, text: "" })
	assert.ok(removed.ok && "removed" in removed)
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

test("Publish takes imports in batches the browser sends one by one, under their own daily limit", async () => {
	const w = world()
	const talk = await store(w)
	const many = Array.from({ length: PUBLISH_BATCH + 1 }, (_, i) => ({
		mediaType: "movie" as const,
		tmdbId: i + 1,
	}))
	await assert.rejects(talk.answerImported(me, many, "publish", "import"), status(400))
	assert.equal(w.reads.length, 0)
	await talk.answerImported(me, many.slice(0, PUBLISH_BATCH), "publish", "import")
	await talk.answerImported(me, [{ post: "01KCZ0000000000000000000AA" }], "publish", "import")
	assert.deepEqual(w.limits, ["talk-publish", "talk-publish"])
	const kept = await talk.answerImported(me, many, "private", "import")
	assert.deepEqual(kept.results, [])
})

test("an import's review waits as pending with its source and date, and never publishes by itself", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|1", { score: 8, review: words })
	const written = Date.parse("2019-05-04")
	assert.equal(
		await talk.importReview("me", {
			mediaType: "movie",
			tmdbId: 1,
			source: "letterboxd",
			writtenAt: written,
		}),
		"pending",
	)
	const row = w.reviews.get("me|movie|1")!
	assert.equal(row.state, "pending")
	assert.equal(row.source, "letterboxd")
	assert.equal(row.written_at, written)
	assert.equal(row.published_at, null)
	assert.equal(w.reads.length, 0, "an import never runs the check: only the member's Publish does")
	assert.deepEqual(w.limits, [])
	assert.deepEqual(
		(await talk.pending(me)).map((r) => r.source),
		["letterboxd"],
	)
	// The adoption job never turns it into a generic import or publishes it.
	await talk.adoptReviews(Date.parse("2026-12-14"))
	assert.equal(w.reviews.get("me|movie|1")!.source, "letterboxd")
	assert.equal(w.reviews.get("me|movie|1")!.state, "pending")
})

test("an import never touches a published review; a private one asks again with the new words", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	await talk.saveReview(me, { ...dune, text: words })
	const live = structuredClone(w.reviews.get("me|movie|438631")!)
	assert.equal(await talk.reviewPublished("me", "movie", 438631), true)
	assert.equal(
		await talk.importReview("me", {
			...dune,
			source: "letterboxd",
			writtenAt: null,
		}),
		"published",
	)
	assert.deepEqual(w.reviews.get("me|movie|438631"), live)
	w.scores.set("me|movie|2", { score: 6, review: words })
	await talk.importReview("me", { mediaType: "movie", tmdbId: 2, source: "csv", writtenAt: null })
	await talk.answerImported(me, [{ mediaType: "movie", tmdbId: 2 }], "private", "scores")
	assert.equal(await talk.reviewPublished("me", "movie", 2), false)
	await talk.importReview("me", { mediaType: "movie", tmdbId: 2, source: "csv", writtenAt: null })
	assert.equal(w.reviews.get("me|movie|2")!.state, "pending")
})

test("over-long imported text stays whole and private until shortened; the prompt's words say why", async () => {
	const w = world()
	const talk = await store(w)
	const long = "A long review that keeps going. ".repeat(80)
	assert.ok(long.length > 2000)
	w.scores.set("me|movie|1", { score: 7, review: long })
	await talk.importReview("me", {
		mediaType: "movie",
		tmdbId: 1,
		source: "letterboxd",
		writtenAt: null,
	})
	const answered = await talk.answerImported(
		me,
		[{ mediaType: "movie", tmdbId: 1 }],
		"publish",
		"import",
	)
	assert.deepEqual(
		answered.results.map((r) => [r.ok, r.state]),
		[[false, "pending"]],
	)
	assert.equal(answered.results[0].message, "Not saved: reviews can be up to 2,000 characters.")
	assert.equal(w.scores.get("me|movie|1")!.review, long, "kept whole on the score")
	assert.equal(w.reads.length, 0)
	const comment = await talk.importComment("me", {
		place: { mediaType: "show", tmdbId: 1399, episode: { tmdbId: 63056, season: 1, number: 4 } },
		text: "So much happens in this episode. ".repeat(40),
		source: "tvtime",
		writtenAt: null,
	})
	assert.ok("id" in comment)
	const tried = await talk.answerImported(me, [{ post: comment.id }], "publish", "talk")
	assert.equal(tried.results[0].ok, false)
	assert.equal(tried.results[0].message, "Not posted: comments can be up to 1,000 characters.")
	assert.equal(w.posts.get(comment.id)!.state, "pending")
	assert.equal(w.posts.get(comment.id)!.body, "So much happens in this episode. ".repeat(40).trim())
})

test("an import's comment lands pending on its episode with source and date, only its member sees it", async () => {
	const w = world()
	const talk = await store(w)
	const written = Date.parse("2021-03-02T20:15:00Z")
	const episode = { tmdbId: 63056, season: 1, number: 4 }
	const landed = await talk.importComment("me", {
		place: { mediaType: "show", tmdbId: 1399, episode },
		text: words,
		source: "tvtime",
		writtenAt: written,
		spoiler: true,
	})
	assert.ok("id" in landed)
	const row = w.posts.get(landed.id)!
	assert.equal(row.state, "pending")
	assert.equal(row.source, "tvtime")
	assert.equal(row.written_at, written)
	assert.equal(row.episode_tmdb_id, 63056)
	assert.equal(row.season_number, 1)
	assert.equal(row.episode_number, 4)
	assert.equal(row.spoiler, "author")
	assert.equal(w.reads.length, 0)
	assert.deepEqual(w.events, [], "nothing announced while pending")
	// The same comment again (a second import of the archive) is kept, not doubled.
	assert.deepEqual(
		await talk.importComment("me", {
			place: { mediaType: "show", tmdbId: 1399, episode },
			text: words,
			source: "tvtime",
			writtenAt: written,
		}),
		{ kept: true },
	)
	assert.equal(w.posts.size, 1)
	// Nobody can reply to or react on it while it waits.
	await assert.rejects(talk.react(ana, `post:${landed.id}`, "👍"), status(404))
	assert.deepEqual(
		(await talk.pendingComments(me)).map((p) => p.id),
		[landed.id],
	)
	assert.deepEqual(await talk.pendingComments(ana), [])
})

test("an imported comment the check holds as spam on Publish opens a staff thread", async () => {
	const w = world()
	const talk = await store(w)
	const landed = await talk.importComment("me", {
		place: discussion,
		text: "Season two of this was a real step up for everyone",
		source: "tvtime",
		writtenAt: null,
	})
	assert.ok("id" in landed)
	w.answers = { dig: 0, spoiler: 0, spam: 0.9 }
	const answered = await talk.answerImported(me, [{ post: landed.id }], "publish", "import")
	assert.deepEqual(
		answered.results.map((r) => r.state),
		["held"],
	)
	assert.equal(w.posts.get(landed.id)!.hidden_by, "spam")
	assert.equal(w.staff.length, 1)
})

test("an imported review's words don't count as a repeat until they're published", async () => {
	const w = world()
	const talk = await store(w)
	const loved = "Loved it from start to finish, truly"
	for (const id of [1, 2]) {
		w.scores.set(`me|movie|${id}`, { score: 9, review: loved })
		await talk.importReview("me", {
			mediaType: "movie",
			tmdbId: id,
			source: "letterboxd",
			writtenAt: null,
		})
	}
	const first = await talk.answerImported(
		me,
		[{ mediaType: "movie", tmdbId: 1 }],
		"publish",
		"import",
	)
	assert.deepEqual(
		first.results.map((r) => [r.ok, r.state]),
		[[true, "live"]],
	)
	const second = await talk.answerImported(
		me,
		[{ mediaType: "movie", tmdbId: 2 }],
		"publish",
		"import",
	)
	assert.deepEqual(
		second.results.map((r) => [r.ok, r.message]),
		[[false, "You've already posted this."]],
	)
})

test("imported comments: Publish runs the check and goes live now, Keep private never returns", async () => {
	const w = world()
	const talk = await store(w)
	const place = discussion
	const one = await talk.importComment("me", {
		place,
		text: words,
		source: "trakt",
		writtenAt: null,
	})
	const two = await talk.importComment("me", {
		place,
		text: "watch the rest free at freemovies.to tonight",
		source: "trakt",
		writtenAt: null,
	})
	const three = await talk.importComment("me", {
		place,
		text: "The pacing in the middle season drags a lot",
		source: "trakt",
		writtenAt: null,
	})
	assert.ok("id" in one && "id" in two && "id" in three)
	w.clock += 60_000
	const answered = await talk.answerImported(
		me,
		[{ post: one.id }, { post: two.id }],
		"publish",
		"import",
	)
	assert.deepEqual(
		answered.results.map((r) => [r.target, r.ok, r.state]),
		[
			[`post:${one.id}`, true, "live"],
			[`post:${two.id}`, false, "pending"],
		],
	)
	assert.match(answered.results[1].message!, /links/)
	assert.equal(w.posts.get(one.id)!.created_at, w.clock, "it shows as new when published")
	assert.deepEqual(w.limits, ["talk-publish"])
	await talk.answerImported(me, [{ post: three.id }], "private", "talk")
	assert.equal(w.posts.get(three.id)!.state, "private")
	assert.deepEqual(
		(await talk.pendingComments(me)).map((p) => p.id),
		[two.id],
	)
	// Someone else's comment can't be answered for them, and a live one isn't moved back.
	await talk.answerImported(ana, [{ post: two.id }], "private", "talk")
	assert.equal(w.posts.get(two.id)!.state, "pending")
	await talk.answerImported(me, [{ post: one.id }], "private", "talk")
	assert.equal(w.posts.get(one.id)!.state, "live")
})

test("editing a pending imported comment is the member's Publish: checked, live, not marked edited", async () => {
	const w = world()
	const talk = await store(w)
	const landed = await talk.importComment("me", {
		place: discussion,
		text: "Far too long ".repeat(100),
		source: "trakt",
		writtenAt: null,
	})
	assert.ok("id" in landed)
	const edited = await talk.edit(me, landed.id, words)
	assert.ok(edited.ok && edited.state === "live")
	assert.equal(w.posts.get(landed.id)!.edited_at, null)
	assert.equal(w.posts.get(landed.id)!.source, "trakt")
})

test("undoing an import takes back its waiting comments and reviews, never published ones", async () => {
	const w = world()
	const talk = await store(w)
	const place = discussion
	const waiting = await talk.importComment("me", {
		place,
		text: words,
		source: "trakt",
		writtenAt: null,
	})
	const out = await talk.importComment("me", {
		place,
		text: "A slow start but a strong finish overall",
		source: "trakt",
		writtenAt: null,
	})
	assert.ok("id" in waiting && "id" in out)
	await talk.answerImported(me, [{ post: out.id }], "publish", "talk")
	assert.equal(await talk.undoImportedComment("me", waiting.id), "reverted")
	assert.ok(w.posts.get(waiting.id)!.deleted_at)
	assert.equal(await talk.undoImportedComment("me", out.id), "left")
	assert.equal(w.posts.get(out.id)!.deleted_at, null)
	assert.equal(await talk.undoImportedComment("ana", waiting.id), "left")

	w.scores.set("me|movie|1", { score: 8, review: words })
	await talk.importReview("me", {
		mediaType: "movie",
		tmdbId: 1,
		source: "letterboxd",
		writtenAt: null,
	})
	assert.equal(await talk.undoImportedReview("me", "movie", 1, null), "reverted")
	assert.ok(w.reviews.get("me|movie|1")!.deleted_at)
	// A review the import replaced gets its earlier row back.
	w.scores.set("me|movie|2", { score: 8, review: words })
	await talk.importReview("me", { mediaType: "movie", tmdbId: 2, source: "csv", writtenAt: null })
	await talk.answerImported(me, [{ mediaType: "movie", tmdbId: 2 }], "private", "scores")
	const before = structuredClone(w.reviews.get("me|movie|2")!)
	await talk.importReview("me", {
		mediaType: "movie",
		tmdbId: 2,
		source: "letterboxd",
		writtenAt: null,
	})
	assert.equal(await talk.undoImportedReview("me", "movie", 2, before), "reverted")
	assert.deepEqual(w.reviews.get("me|movie|2"), before)
	// Published since the import: Undo leaves it.
	w.scores.set("me|movie|3", {
		score: 8,
		review: "The score and the sound design carry every scene",
	})
	await talk.importReview("me", {
		mediaType: "movie",
		tmdbId: 3,
		source: "letterboxd",
		writtenAt: null,
	})
	await talk.answerImported(me, [{ mediaType: "movie", tmdbId: 3 }], "publish", "talk")
	assert.equal(await talk.undoImportedReview("me", "movie", 3, null), "left")
	assert.equal(w.reviews.get("me|movie|3")!.state, "live")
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

test("reviews an import wrote before launch wait for their member; they never go live by themselves", async () => {
	const w = world()
	const talk = await store(w)
	const launch = Date.parse("2026-12-14")
	w.scores.set("ana|movie|1", { score: 8, review: words, updated_at: Date.parse("2026-11-01") })
	w.scores.set("bo|movie|2", { score: 7, review: words, updated_at: Date.parse("2026-11-01") })
	w.reviewImporters.add("ana")
	await talk.adoptReviews(launch)
	const imported = w.reviews.get("ana|movie|1")!
	assert.equal(imported.state, "pending")
	assert.equal(imported.published_at, null)
	assert.equal(w.reviews.get("bo|movie|2")!.state, "live")
	assert.equal(w.reads.length, 1)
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

test("replies under a share list's comments follow its maker's Who can comment", async () => {
	const w = world()
	w.lists.set("L1", {
		id: "L1",
		user_id: "ana",
		title: "Rainy day",
		visibility: "public",
		comments: null,
	})
	const talk = await store(w)
	const c = await talk.post(me, { place: { listId: "L1" }, text: words })
	assert.ok(c.ok)
	w.lists.get("L1")!.comments = "off"
	await assert.rejects(
		talk.post({ id: "bob" }, { parent: c.target, text: "Sneaky reply" }),
		status(403),
	)
	assert.ok((await talk.post(ana, { parent: c.target, text: "The maker can" })).ok)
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

test("taking words down clears the cached guest copy where they showed", async () => {
	const w = world()
	w.lists.set("L1", {
		id: "L1",
		user_id: "ana",
		title: "Rainy day",
		visibility: "public",
		comments: null,
	})
	const talk = await store(w)
	const review = await talk.saveReview(ana, { ...dune, text: words })
	assert.ok(review.ok && "target" in review)
	const c = await talk.post(me, { parent: review.target, text: words })
	const l = await talk.post(me, { place: { listId: "L1" }, text: words + " on a list" })
	assert.ok(c.ok && l.ok)
	assert.deepEqual(w.invalidated, [])
	await talk.remove(me, c.target)
	await talk.remove(me, l.target)
	assert.deepEqual(w.invalidated, [dune, { listId: "L1" }])
	w.scores.set("me|movie|438631", { score: 9, review: null })
	await talk.saveReview(me, { ...dune, text: words + " and more" })
	await talk.saveReview(me, { ...dune, text: words + " edited later" })
	await talk.saveReview(me, { ...dune, text: "" })
	assert.deepEqual(w.invalidated, [dune, { listId: "L1" }, dune, dune])
})

test("account deletion clears the cached guest copies of the member's words", async () => {
	const w = world()
	const talk = await store(w)
	assert.ok((await talk.saveReview(me, { ...dune, text: words })).ok)
	assert.ok(
		(await talk.saveReview(me, { mediaType: "show", tmdbId: 1399, text: words + " too" })).ok,
	)
	assert.ok((await talk.post(me, { parent: "review:me:movie:438631", text: "One more thing" })).ok)
	await talk.deleteMember("me")
	assert.deepEqual(w.invalidated, [dune, { mediaType: "show", tmdbId: 1399 }])
	assert.equal(
		[...w.posts.values()].every((p) => p.deleted_at && p.body === ""),
		true,
	)
})

test("activity reactions require the gate, a live row and no block either way, then switch and clear", async () => {
	const w = world()
	const talk = await store(w)
	const target = "activity:ana:rated:movie:10"
	w.gateFails.add("me")
	await assert.rejects(talk.react(me, target, "🍿"), status(403))
	w.gateFails.clear()
	for (const block of ["ana|me", "me|ana"]) {
		w.blocks.add(block)
		await assert.rejects(talk.react(me, target, "🍿"), status(404))
		w.blocks.clear()
	}
	await assert.rejects(talk.react(me, target + "0", "🍿"), status(404))
	await assert.rejects(talk.react(me, target, "🖕🏽"), status(422))
	await assert.rejects(talk.react(me, target, "❤️❤️"), status(400))
	assert.equal(w.events.length, 0)
	await talk.react(me, target, "🍿")
	await talk.react(me, target, "🔥")
	assert.deepEqual(w.reactionClaims, [["ana", "me", target]])
	assert.equal(w.reactions.size, 1)
	const [row] = w.reactions.values()
	assert.equal(row.target_user_id, "ana")
	assert.equal(row.reaction, "🔥")
	await talk.react(me, target, null)
	assert.equal(w.reactions.size, 0)
	assert.deepEqual(
		w.events.map((e) => (e as { kind: string }).kind),
		["reaction", "reaction", "reaction-removed"],
	)
})

test("a failed activity claim leaves a retryable first reaction, except before schema rollout", async () => {
	const target = "activity:ana:rated:movie:10"
	const w = world({ claimError: new Error("claim timeout") })
	const talk = await store(w)
	await assert.rejects(talk.react(me, target, "🔥"), status(503))
	assert.equal(w.reactions.size, 0)
	assert.equal(w.events.length, 0)
	delete w.claimError
	await talk.react(me, target, "🔥")
	assert.deepEqual(w.reactionClaims, [["ana", "me", target]])
	assert.equal(w.reactions.size, 1)
	const before = world({
		claimError: new Error("RelationUnknown[Relation 'doc.badge_activity_reaction' unknown]"),
	})
	await (await store(before)).react(me, target, "🔥")
	assert.equal(before.reactions.size, 1)
	assert.equal(before.reactionClaims.length, 0)
})

test("Review more only fills a blank review on the signed-in owner's scored title", async () => {
	const w = world()
	const talk = await store(w)
	const input = { ...dune, scoredOwner: me.id, text: words, spoiler: true }
	const key = "me|movie|438631"
	await assert.rejects(talk.saveReview(me, input), status(409))
	w.scores.set(key, { score: 9, review: null })
	await assert.rejects(talk.saveReview(ana, input), status(403))
	const result = await talk.saveReview(me, input)
	assert.ok(result.ok && "spoiler" in result && result.spoiler === "author")
	await assert.rejects(
		talk.saveReview(me, { ...input, text: "A second review from a stale browser" }),
		status(409),
	)
	await assert.rejects(talk.saveReview(me, { ...input, text: "" }), status(409))
	assert.deepEqual(w.scores.get(key), { score: 9, review: words })
})
