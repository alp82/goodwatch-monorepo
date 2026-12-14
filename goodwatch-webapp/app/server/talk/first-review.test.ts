// The first review chips (badges spec, First review chip; #826): claimed once when a review first goes live, never
// guessed for reviews published before this tracking, never moved on deletion.
import assert from "node:assert/strict"
import { test } from "node:test"
import { firstReviewChips } from "../../domain/talk.ts"
import { store, world } from "./talk.fixture.ts"

const me = { id: "me", email_confirmed_at: "2026-01-01" }
const ana = { id: "ana", email_confirmed_at: "2026-01-01" }
const dune = { mediaType: "movie" as const, tmdbId: 438631 }
const words = "The sandworm ride is huge on a big screen"
const firsts = (w: ReturnType<typeof world>) =>
	Object.fromEntries([...w.firsts].map(([k, r]) => [k, r.user_id + (r.ended_at ? " ended" : "")]))

test("the first review on a title gets First review, each member's first gets New here", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	w.scores.set("ana|movie|438631", { score: 4, review: null })
	await talk.saveReview(me, { ...dune, text: words })
	w.clock += 60_000
	await talk.saveReview(ana, { ...dune, text: "Too long and far too loud for me" })
	assert.deepEqual(firsts(w), {
		"title|movie:438631": "me",
		"member|me": "me",
		"member|ana": "ana",
	})
	// A review can carry both; Ana's is her first but not the title's.
	assert.equal(w.firsts.get("title|movie:438631")!.scored, true)
	assert.deepEqual(w.credited, ["me"])
	const saved = w.captured.filter(([, e]) => e === "review saved").map(([, , p]) => p)
	assert.deepEqual(
		saved.map((p) => [
			(p as Record<string, unknown>).first_on_title,
			(p as Record<string, unknown>).new_here,
		]),
		[
			[true, true],
			[false, true],
		],
	)
	// No text and no score go with it.
	assert.ok(!JSON.stringify(saved).includes("sandworm"))
	assert.ok(saved.every((p) => !("score" in (p as object))))
	// Editing never claims again or moves anything.
	w.clock += 60_000
	await talk.saveReview(ana, { ...dune, text: "Too long and far too loud for me, honestly" })
	assert.equal(w.firsts.get("title|movie:438631")!.user_id, "me")
})

test("two first reviews in the same instant: one claim wins", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	w.scores.set("ana|movie|438631", { score: 8, review: null })
	await Promise.all([
		talk.saveReview(me, { ...dune, text: words }),
		talk.saveReview(ana, { ...dune, text: "A desert epic that earns every minute" }),
	])
	assert.equal([...w.firsts.keys()].filter((k) => k.startsWith("title|")).length, 1)
	assert.equal(w.credited.length, 1)
})

test("reviews published before this tracking are never ranked: no chip is guessed after them", async () => {
	const w = world()
	const talk = await store(w)
	// A web review from before Talk goes live at the launch time, which says nothing about order.
	const launch = w.clock - 86_400_000
	w.scores.set("ana|movie|438631", { score: 9, review: words, updated_at: launch - 1 })
	await talk.adoptReviews(launch)
	assert.equal(w.firsts.size, 0)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	w.scores.set("ana|movie|1", { score: 7, review: null })
	await talk.saveReview(me, { ...dune, text: "A desert epic that earns every minute" })
	await talk.saveReview(ana, {
		mediaType: "movie",
		tmdbId: 1,
		text: "Quiet, patient and worth the time",
	})
	// Not the title's first (Ana's came before), and Ana already had a review: no New here for her.
	assert.deepEqual(firsts(w), { "member|me": "me", "title|movie:1": "ana" })
})

test("a deleted first review keeps its chip to itself: nobody inherits it, rewriting doesn't bring it back", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	w.scores.set("ana|movie|438631", { score: 8, review: null })
	await talk.saveReview(me, { ...dune, text: words })
	w.clock += 60_000
	await talk.remove(me, "review:me:movie:438631")
	assert.deepEqual(firsts(w), { "title|movie:438631": "me ended", "member|me": "me ended" })
	w.clock += 60_000
	await talk.saveReview(ana, { ...dune, text: "A desert epic that earns every minute" })
	await talk.saveReview(me, { ...dune, text: words + " again" })
	assert.deepEqual(firsts(w), {
		"title|movie:438631": "me ended",
		"member|me": "me ended",
		"member|ana": "ana",
	})
	// Taking it down through the review box ends it the same way.
	w.scores.set("ana|movie|1", { score: 8, review: null })
	await talk.saveReview(ana, { mediaType: "movie", tmdbId: 1, text: words })
	await talk.saveReview(ana, { mediaType: "movie", tmdbId: 1, text: "" })
	assert.equal(firsts(w)["title|movie:1"], "ana ended")
})

test("imported and held reviews claim when they first go live; Coming for you needs a score", async () => {
	const w = world()
	const talk = await store(w)
	// An import brought words without a score.
	w.scores.set("me|movie|1", { score: null, review: words, updated_at: w.clock })
	await talk.importReview("me", {
		mediaType: "movie",
		tmdbId: 1,
		source: "letterboxd",
		writtenAt: null,
	})
	assert.equal(w.firsts.size, 0)
	await talk.answerImported(me, [{ mediaType: "movie", tmdbId: 1 }], "publish", "talk")
	assert.equal(w.firsts.get("title|movie:1")!.scored, false)
	assert.deepEqual(w.credited, [])
	// A review the check couldn't answer goes live later, from the minute job.
	w.answers = "down"
	w.scores.set("ana|movie|2", { score: 8, review: null })
	await talk.saveReview(ana, { mediaType: "movie", tmdbId: 2, text: words })
	assert.equal(w.firsts.has("title|movie:2"), false)
	w.answers = { dig: 0, spoiler: 0, spam: 0 }
	w.clock += 60_000
	await talk.retryHeld()
	assert.equal(w.firsts.get("title|movie:2")!.published_at, w.clock)
	assert.deepEqual(w.credited, ["ana"])
})

test("chips show on the review that holds the claim, for that publication only", () => {
	const review = { userId: "me", mediaType: "movie" as const, tmdbId: 1, publishedAt: 100 }
	const title = {
		scope: "title" as const,
		subject: "movie:1",
		user_id: "me",
		media_type: "movie" as const,
		tmdb_id: 1,
		published_at: 100,
		ended_at: null,
	}
	const member = { ...title, scope: "member" as const, subject: "me" }
	assert.deepEqual(firstReviewChips(review, [title, member]), ["first", "new"])
	assert.deepEqual(firstReviewChips({ ...review, userId: "ana" }, [title]), [])
	assert.deepEqual(firstReviewChips(review, [{ ...title, ended_at: 200 }, member]), ["new"])
	assert.deepEqual(firstReviewChips({ ...review, publishedAt: 300 }, [title]), [])
	assert.deepEqual(firstReviewChips({ ...review, tmdbId: 2 }, [member]), [])
})

test("a missing chip table or a Crate hiccup never breaks Talk: the review goes live without chips", async () => {
	const w = world({ firstsDown: true })
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	const warn = console.warn
	console.warn = () => {}
	try {
		const saved = await talk.saveReview(me, { ...dune, text: words })
		assert.equal((saved as { state?: string }).state, "live")
		assert.equal(w.reviews.get("me|movie|438631")!.state, "live")
		assert.deepEqual(w.credited, [])
		const props = w.captured.find(([, e]) => e === "review saved")![2] as Record<string, unknown>
		assert.equal(props.first_on_title, false)
		assert.equal(props.new_here, false)
		// Deleting it still works, through the review box and through Delete.
		await talk.saveReview(me, { ...dune, text: "" })
		await talk.saveReview(me, { ...dune, text: words })
		await talk.remove(me, "review:me:movie:438631")
		assert.ok(w.reviews.get("me|movie|438631")!.deleted_at)
	} finally {
		console.warn = warn
	}
})

/** The real repo over a scripted Crate: `crate` is the module's source. */
async function repoOver(crate: string) {
	const { build } = await import("esbuild")
	const result = await build({
		stdin: {
			contents: `export { repo } from "./app/server/talk/repo.server"; export * as crate from "~/utils/crate"`,
			resolveDir: process.cwd(),
		},
		bundle: true,
		platform: "node",
		format: "esm",
		write: false,
		plugins: [
			{
				name: "crate-stub",
				setup(builder) {
					builder.onResolve(
						{ filter: /^~\/(utils\/crate|server\/userData\.server)$/ },
						({ path }) => ({
							path,
							namespace: "stub",
						}),
					)
					builder.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({
						contents: path.endsWith("crate") ? crate : "export const resetUserDataCache = () => {}",
					}))
				},
			},
		],
	})
	return (await import(
		`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
	)) as { repo: typeof import("./repo.server.ts").repo; crate: { sql: string[] } }
}

test("a title's stream reads no chips, rather than failing, when the chip table can't be read", async () => {
	const { repo } =
		await repoOver(`const down = async () => { throw new Error("TableUnknownException: doc.talk_first_review") }
export const query = down
export const execute = down`)
	const warn = console.warn
	console.warn = () => {}
	try {
		assert.deepEqual(await repo.firstsFor("movie", 438631, ["me"]), [])
	} finally {
		console.warn = warn
	}
})

test("ending a review's chips sees a claim made a moment ago (Crate updates by query see refreshed rows only)", async () => {
	const { repo, crate } = await repoOver(`export const sql = []
export const query = async (s) => { sql.push(s); return [] }
export const execute = async (s) => { sql.push(s); return { rowcount: 1 } }`)
	await repo.endFirsts("me", "movie", 438631, Date.now())
	const refresh = crate.sql.findIndex((s) => /REFRESH TABLE doc\.talk_first_review/.test(s))
	const update = crate.sql.findIndex((s) => /UPDATE doc\.talk_first_review/.test(s))
	assert.ok(update >= 0)
	assert.ok(refresh >= 0 && refresh < update, "REFRESH before the UPDATE")
})

test("Activity gets the first live publication only", async () => {
	const w = world()
	const talk = await store(w)
	w.scores.set("me|movie|438631", { score: 9, review: null })
	await talk.saveReview(me, { ...dune, text: words })
	w.clock += 60000
	await talk.saveReview(me, { ...dune, text: words + " again" })
	assert.deepEqual(w.publications, ["me:movie:438631"])
})
