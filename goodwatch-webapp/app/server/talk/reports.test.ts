// Reports, spam holds and the staff's decisions against the in-memory store (spec, section 6).
import assert from "node:assert/strict"
import { test } from "node:test"
import { type World, status, store, world } from "./talk.fixture.ts"

const me = { id: "me", email_confirmed_at: "2026-01-01" }
const ana = { id: "ana", email_confirmed_at: "2026-01-01" }
const bob = { id: "bob", email_confirmed_at: "2026-01-01" }
const dune = { mediaType: "movie" as const, tmdbId: 438631 }
const discussion = {
	mediaType: "show" as const,
	tmdbId: 1399,
	episode: { tmdbId: 63056, season: 1, number: 4 },
}
const words = "The sandworm ride is huge on a big screen"
const staffer = "123456789012345678"

async function anaPosts(w: World, text = words) {
	const talk = await store(w)
	const r = await talk.post(ana, { place: discussion, text })
	assert.ok(r.ok)
	return { talk, target: r.target, id: r.target.slice(5) }
}

const onlyReport = (w: World) => {
	assert.equal(w.reports.size, 1)
	return [...w.reports.values()][0]
}

test("a report hides the post for the reporter and opens one staff thread with what staff need", async () => {
	const w = world()
	w.joined.set("ana", Date.parse("2026-09-01"))
	const { talk, target, id } = await anaPosts(w)
	w.gateFails.add("me")
	const answer = await talk.report(me, {
		target,
		reason: "other",
		note: "  Reads like an ad to me  ",
	})
	assert.deepEqual(answer, {
		reported: true,
		hidden: true,
		message: "Thanks. You reported this and it's hidden for you.",
	})
	assert.ok(w.hidden.has(`me|${target}`), "hidden for the reporter")
	assert.ok(w.limits.includes("talk-report"))
	const row = onlyReport(w)
	assert.equal(row.kind, "talk")
	assert.equal(row.dedupe_key, `talk:${target}`)
	assert.equal(row.message, words)
	assert.equal(row.member_id, "me")
	assert.equal(row.status, "new")
	assert.equal(row.discord_thread_id, "800000000000000001")
	assert.equal(w.staff.length, 1)
	const sent = w.staff[0]
	assert.equal(sent.duplicate, undefined)
	assert.equal(sent.memberHandle, "me")
	const meta = sent.report.metadata as Record<string, unknown>
	assert.equal(meta.target, target)
	assert.equal(meta.reason, "other")
	assert.equal(meta.note, "Reads like an ad to me")
	assert.equal(meta.where, "show 1399 · S1 E4")
	assert.equal(meta.url, `/show/1399-show-1399#post-${id}`)
	assert.equal(meta.post, "comment")
	assert.deepEqual(meta.author, { id: "ana", handle: "ana", joinedAt: Date.parse("2026-09-01") })
	assert.equal((meta.check as { verdict: string }).verdict, "live")
	const event = w.captured.find(([, e]) => e === "talk reported")!
	assert.deepEqual(event, ["me", "talk reported", { reason: "other" }])
})

test("more reports on a post raise the count on its one thread; the same member twice counts once", async () => {
	const w = world()
	const { talk, target } = await anaPosts(w)
	await talk.report(me, { target, reason: "spoiler" })
	await talk.report(bob, { target, reason: "mean" })
	await talk.report(me, { target, reason: "spam" })
	const row = onlyReport(w)
	assert.equal(row.duplicate_count, 2)
	assert.equal(w.staff.length, 2)
	assert.deepEqual(w.staff[1].duplicate, { count: 2, threadId: "800000000000000001" })
	assert.equal((w.staff[1].report.metadata as { reason: string }).reason, "mean")
	assert.equal(w.staff[1].memberHandle, "bob")
})

test("several reports never hide a post for anyone; only the reporters stop seeing it", async () => {
	const w = world()
	const { talk, target, id } = await anaPosts(w)
	for (const reporter of ["me", "bob", "cat", "dan", "eve", "fay"])
		await talk.report({ id: reporter, email_confirmed_at: null }, { target, reason: "spam" })
	const post = w.posts.get(id)!
	assert.equal(post.state, "live")
	assert.equal(post.hidden_by, null)
	assert.equal(post.spoiler, "none")
	assert.equal(onlyReport(w).duplicate_count, 6)
	assert.equal(w.hidden.size, 6)
	assert.ok(!w.hidden.has(`gus|${target}`))
})

test("reports: 20 a day, never your own post, never one you can't see, nothing kept when refused", async () => {
	const w = world()
	const { talk, target } = await anaPosts(w)
	w.limited = true
	await assert.rejects(talk.report(me, { target, reason: "spam" }), status(429))
	w.limited = false
	await assert.rejects(talk.report(ana, { target, reason: "spam" }), status(400))
	w.blocks.add("me|ana")
	await assert.rejects(talk.report(me, { target, reason: "spam" }), status(404))
	w.blocks.clear()
	await assert.rejects(talk.report(me, { target: "post:nope", reason: "spam" }), status(400))
	assert.equal(w.hidden.size, 0)
	assert.equal(w.reports.size, 0)
	assert.equal(w.staff.length, 0)
})

test("a Discord failure never fails the report: the hide and the row stay", async () => {
	const w = world({ discordDown: true })
	const { talk, target } = await anaPosts(w)
	const answer = await talk.report(me, { target, reason: "spoiler" })
	assert.equal(answer.reported, true)
	assert.ok(w.hidden.has(`me|${target}`))
	assert.equal(onlyReport(w).discord_thread_id, null)
})

test("Hide for me is undoable; undoing after a report brings the post back but keeps the report", async () => {
	const w = world()
	const { talk, target } = await anaPosts(w)
	await talk.report(me, { target, reason: "spam" })
	await talk.hide(me, target, false)
	assert.equal(w.hidden.size, 0)
	assert.equal(w.reports.size, 1)
})

test("Keep closes the thread and Undo opens it again", async () => {
	const w = world()
	const { talk, target, id } = await anaPosts(w)
	await talk.report(me, { target, reason: "spam" })
	const reportId = onlyReport(w).id
	assert.deepEqual(await talk.decide(reportId, "keep", staffer), {
		action: "keep",
		seq: 1,
		until: null,
	})
	assert.equal(w.reports.get(reportId)!.status, "done")
	assert.equal(w.reports.get(reportId)!.handled_by, staffer)
	assert.equal(w.posts.get(id)!.state, "live")
	await talk.undo(reportId, 1, staffer)
	assert.equal(w.reports.get(reportId)!.status, "new")
	await assert.rejects(talk.undo(reportId, 1, staffer), status(409))
})

test("Cover puts a staff cover the author can't take off or edit away; Undo takes it off", async () => {
	const w = world()
	const { talk, target, id } = await anaPosts(w)
	await talk.report(me, { target, reason: "spoiler" })
	const reportId = onlyReport(w).id
	await talk.decide(reportId, "cover", staffer)
	assert.equal(w.posts.get(id)!.spoiler, "staff")
	await assert.rejects(talk.setSpoiler(ana, target, false), status(403))
	await talk.setSpoiler(ana, target, true)
	assert.equal(w.posts.get(id)!.spoiler, "staff", "can't swap it for the author's own cover")
	w.clock += 1000
	await talk.edit(ana, id, words + " and the score too", false)
	assert.equal(w.posts.get(id)!.spoiler, "staff", "an edit keeps the staff cover")
	await talk.undo(reportId, 1, staffer)
	assert.equal(w.posts.get(id)!.spoiler, "none")
	const decisions = (w.reports.get(reportId)!.metadata as { decisions: { undone_by?: string }[] })
		.decisions
	assert.equal(decisions[0].undone_by, staffer)
})

test("Hide takes the post down for everyone but its author, who sees why; Undo brings it back", async () => {
	const w = world()
	const { talk, target, id } = await anaPosts(w)
	await talk.report(me, { target, reason: "mean" })
	const reportId = onlyReport(w).id
	await talk.decide(reportId, "hide", staffer)
	const hidden = w.posts.get(id)!
	assert.equal(hidden.state, "hidden")
	assert.equal(hidden.hidden_by, "staff")
	assert.equal(hidden.hidden_at, w.clock)
	await assert.rejects(talk.edit(ana, id, words + " edited"), status(403))
	await assert.rejects(talk.react(bob, target, "👍"), status(404))
	await talk.undo(reportId, 1, staffer)
	const back = w.posts.get(id)!
	assert.equal(back.state, "live")
	assert.equal(back.hidden_by, null)
	assert.equal(back.hidden_at, null)
})

test("decisions undo latest first, each from its own line", async () => {
	const w = world()
	const { talk, target, id } = await anaPosts(w)
	await talk.report(me, { target, reason: "spoiler" })
	const reportId = onlyReport(w).id
	await talk.decide(reportId, "cover", staffer)
	const hide = await talk.decide(reportId, "hide", staffer)
	assert.equal(hide.seq, 2)
	await assert.rejects(talk.undo(reportId, 1, staffer), status(409))
	await assert.rejects(talk.undo(reportId, 7, staffer), status(404))
	await talk.undo(reportId, 2, staffer)
	assert.equal(w.posts.get(id)!.state, "live")
	assert.equal(w.posts.get(id)!.spoiler, "staff")
	assert.equal(w.reports.get(reportId)!.status, "done", "the cover still stands")
	await talk.undo(reportId, 1, staffer)
	assert.equal(w.posts.get(id)!.spoiler, "none")
	assert.equal(w.reports.get(reportId)!.status, "new")
	await assert.rejects(talk.decide("f".repeat(64), "keep", staffer), status(404))
})

test("Hide and block: the author can't post for 7 days, and Undo lifts both", async () => {
	const w = world()
	const { talk, target, id } = await anaPosts(w)
	await talk.report(me, { target, reason: "mean" })
	const reportId = onlyReport(w).id
	const decided = await talk.decide(reportId, "block", staffer)
	assert.equal(decided.until, w.clock + 7 * 86_400_000)
	assert.equal(w.posts.get(id)!.state, "hidden")
	assert.equal(w.settings.get("ana|talk_blocked_until"), String(w.clock + 7 * 86_400_000))
	const refused = await talk
		.post(ana, { place: discussion, text: "Another thought about the ending here" })
		.catch((e: Response) => e)
	assert.ok(refused instanceof Response && refused.status === 403)
	assert.equal(
		((await refused.json()) as { error: string }).error,
		"You can post again on December 21.",
	)
	await talk.undo(reportId, 1, staffer)
	assert.equal(w.settings.has("ana|talk_blocked_until"), false)
	assert.equal(w.posts.get(id)!.state, "live")
	assert.ok(
		(await talk.post(ana, { place: discussion, text: "Another thought about the ending here" })).ok,
	)
})

test("a review can be reported and hidden by staff too", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("ana|movie|438631", { score: 8, review: null })
	const saved = await talk.saveReview(ana, { ...dune, text: words })
	assert.ok(saved.ok && "target" in saved)
	await talk.report(me, { target: saved.target, reason: "spoiler" })
	const row = onlyReport(w)
	assert.equal(row.message, words)
	assert.equal((row.metadata as { post: string }).post, "review")
	assert.match((row.metadata as { url: string }).url, /#review-ana-movie-438631$/)
	await talk.decide(row.id, "hide", staffer)
	assert.equal(w.reviews.get("ana|movie|438631")!.state, "hidden")
	await talk.undo(row.id, 1, staffer)
	assert.equal(w.reviews.get("ana|movie|438631")!.state, "live")
})

test("a post held as spam opens a staff thread with Release and Hide; Release takes it live", async () => {
	const w = world({ answers: { dig: 0, spoiler: 0, spam: 0.95 } })
	const talk = await store(w)
	const parent = await talk.post(bob, { place: discussion, text: words })
	assert.equal(parent.ok && parent.state, "held")
	w.staff.length = 0
	w.reports.clear()
	w.answers = { dig: 0, spoiler: 0, spam: 0.02 }
	const c = await talk.post(bob, {
		place: discussion,
		text: "A fair comment about the second half",
	})
	assert.ok(c.ok)
	w.answers = { dig: 0, spoiler: 0, spam: 0.95 }
	const r = await talk.post(ana, { parent: c.target, text: "Free giveaway on my channel" })
	assert.ok(r.ok && r.state === "held" && r.held === "spam")
	const id = r.target.slice(5)
	const row = onlyReport(w)
	assert.equal(row.kind, "talk")
	assert.equal(row.member_id, null)
	assert.equal(row.dedupe_key, `talk:${r.target}`)
	assert.equal((row.metadata as { held: boolean }).held, true)
	assert.equal(w.staff.length, 1)
	assert.equal(w.events.length, 0, "a held reply tells nobody yet")
	await talk.decide(row.id, "release", staffer)
	assert.equal(w.posts.get(id)!.state, "live")
	assert.equal(w.posts.get(id)!.hidden_by, null)
	assert.deepEqual(
		w.events.map((e) => (e as { kind: string }).kind),
		["reply"],
		"released, the comment's author hears about the reply",
	)
	await assert.rejects(talk.decide(row.id, "release", staffer), status(409))
	await talk.undo(row.id, 1, staffer)
	assert.equal(w.posts.get(id)!.state, "held")
	assert.equal(w.posts.get(id)!.hidden_by, "spam")
	await talk.decide(row.id, "hide", staffer)
	assert.equal(w.posts.get(id)!.state, "hidden")
})

test("a held post edited and held again adds to its thread; a clean post opens none", async () => {
	const w = world({ answers: { dig: 0, spoiler: 0, spam: 0.95 } })
	const talk = await store(w)
	const r = await talk.post(ana, {
		place: discussion,
		text: "Join my channel for daily movie giveaways",
	})
	assert.ok(r.ok)
	w.clock += 60_000
	await talk.edit(ana, r.target.slice(5), "Join my channel for weekly movie giveaways")
	assert.equal(onlyReport(w).duplicate_count, 2)
	assert.deepEqual(w.staff[1].duplicate, { count: 2, threadId: "800000000000000001" })
	w.answers = { dig: 0, spoiler: 0.9, spam: 0 }
	await talk.post(ana, { place: discussion, text: "Paul drinks the water of life at the end" })
	assert.equal(w.reports.size, 1)
})

test("a held check retried into spam opens the thread then", async () => {
	const w = world({ answers: "down" })
	const talk = await store(w)
	const r = await talk.post(ana, { place: discussion, text: words })
	assert.ok(r.ok && r.held === "check")
	assert.equal(w.reports.size, 0)
	w.answers = { dig: 0, spoiler: 0, spam: 0.95 }
	await talk.retryHeld()
	assert.equal((onlyReport(w).metadata as { held: boolean }).held, true)
})

test("a staff Hide or Cover, and their Undo, clear the title's cached guest copy", async () => {
	const w = world()
	const talk = await store(w)
	const saved = await talk.saveReview(ana, { ...dune, text: words })
	assert.ok(saved.ok && "target" in saved)
	const target = saved.target
	await talk.report(me, { target, reason: "mean" })
	const reportId = onlyReport(w).id
	w.invalidated.length = 0
	const hide = await talk.decide(reportId, "hide", staffer)
	assert.deepEqual(w.invalidated, [dune])
	await talk.undo(reportId, hide.seq, staffer)
	await talk.decide(reportId, "cover", staffer)
	assert.deepEqual(w.invalidated, [dune, dune, dune])
})
