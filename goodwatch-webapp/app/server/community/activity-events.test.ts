import assert from "node:assert/strict"
import { test } from "node:test"
import { classify, type Change } from "../badges/activity.ts"
import { listBecamePublic } from "../../domain/activity.ts"
import {
	backfillBadges,
	backfillFinished,
	backfillLists,
	backfillRated,
	bulkOutcome,
	drainEvents,
} from "./activity-events.ts"

const T = Date.UTC(2026, 11, 10, 12, 0, 0)
const score = (id: number, extra: Partial<Change> = {}): Change => ({
	type: "movie",
	id,
	at: T,
	source: "web",
	score: 8,
	previous: null,
	...extra,
})
const finish = (extra: Partial<Change> = {}, rule = "2"): Change => ({
	kind: "transition",
	type: "show",
	id: 95396,
	at: T,
	source: "watch",
	pass: 1,
	transition: {
		from: "watching",
		to: "seen",
		rule,
		aired: 19,
		lastSeason: 2,
		waiting: false,
		started: true,
	},
	...extra,
})
const ids = (rows: Change[]) => drainEvents(classify(rows)).map((e) => e.id)

test("a first whole-title score is Rated once per member and title", () => {
	const events = drainEvents(classify([score(603), score(95396, { type: "show" })]))
	assert.deepEqual(
		events.map((e) => [e.id, e.kind, e.mediaType, e.tmdbId, e.occurredAt]),
		[
			["rated:movie:603", "rated", "movie", 603, T],
			["rated:show:95396", "rated", "show", 95396, T],
		],
	)
	// The id is the primary key, so a second write of the same title is a no-op in the table.
	assert.deepEqual(ids([score(603), score(603, { at: T + 1000, score: 9 })]), [
		"rated:movie:603",
		"rated:movie:603",
	])
})

test("re-scores, cleared scores, episode and season scores are not Rated", () => {
	assert.deepEqual(ids([score(603, { previous: 7 })]), [])
	assert.deepEqual(ids([score(603, { score: null, previous: 8 })]), [])
	assert.deepEqual(ids([score(95396, { type: "show", part: "1:3" })]), [])
	assert.deepEqual(ids([score(95396, { type: "show", part: "1:0" })]), [])
})

test("imports, undo and bulk minutes never become activity", () => {
	assert.deepEqual(ids([score(603, { imported: true })]), [])
	assert.deepEqual(ids([score(603, { source: "undo" })]), [])
	assert.deepEqual(ids([finish({ imported: true })]), [])
	const bulk = Array.from({ length: 60 }, (_, i) => score(1000 + i, { at: T + i * 100 }))
	assert.deepEqual(ids(bulk), [])
	// 59 in a minute is a person rating fast, not a bulk write.
	assert.equal(ids(bulk.slice(1)).length, 59)
	// A bulk minute silences a finish in the same minute too.
	assert.deepEqual(ids([...bulk, finish({ at: T + 30_000 })]), [])
})

test("only a rule-2 transition to Seen is a finish, once per show and pass", () => {
	assert.deepEqual(
		drainEvents(classify([finish()])).map((e) => [e.id, e.kind, e.mediaType, e.tmdbId]),
		[["finished:show:95396:1", "finished", "show", 95396]],
	)
	assert.deepEqual(ids([finish({ pass: 2 })]), ["finished:show:95396:2"])
	assert.deepEqual(ids([finish({ pass: undefined })]), ["finished:show:95396:1"])
	// A Seen press (whole-show completion) and other rules aren't finishes.
	assert.deepEqual(ids([finish({}, "8")]), [])
	assert.deepEqual(ids([finish({}, "3")]), [])
	assert.deepEqual(
		ids([
			finish({
				transition: { ...finish().transition!, to: "watching" },
			}),
		]),
		[],
	)
	// Watches and marks alone aren't activity.
	assert.deepEqual(ids([{ type: "show", id: 1, at: T, source: "single", watch: "w1" }]), [])
	assert.deepEqual(
		ids([{ kind: "mark", type: "movie", id: 1, at: T, source: "wishlist", added: true }]),
		[],
	)
})

test("a share list counts when created public or made public, never collections or edits", () => {
	assert.equal(listBecamePublic(null, { visibility: "public" }), true)
	assert.equal(listBecamePublic(null, { visibility: "unlisted" }), false)
	assert.equal(listBecamePublic({ visibility: "private" }, { visibility: "public" }), true)
	assert.equal(listBecamePublic({ visibility: "unlisted" }, { visibility: "public" }), true)
	assert.equal(listBecamePublic({ visibility: "public" }, { visibility: "public" }), false)
	assert.equal(
		listBecamePublic(null, { visibility: "public", collection: { description: "x" } }),
		false,
	)
})

const DAY = 86_400_000
const since = T - 30 * DAY

test("backfill Rated skips imported titles and bulk minutes", () => {
	const scores = [
		{ user_id: "a", media_type: "movie", tmdb_id: 603, created_at: T },
		{ user_id: "a", media_type: "movie", tmdb_id: 604, created_at: T },
		{ user_id: "b", media_type: "show", tmdb_id: 1, created_at: new Date(T).toISOString() },
		...Array.from({ length: 60 }, (_, i) => ({
			user_id: "c",
			media_type: "movie",
			tmdb_id: 2000 + i,
			created_at: T + i,
		})),
	]
	const imported = new Set(["a:movie:604"])
	assert.deepEqual(
		backfillRated(scores, imported).map((r) => [r.userId, r.event.id, r.event.occurredAt]),
		[
			["a", "rated:movie:603", T],
			["b", "rated:show:1", T],
		],
	)
})

test("backfill Finished is the last aired episode watched through a finishing origin", () => {
	const episodes = new Map([
		[
			7,
			[
				{ season_number: 1, episode_number: 1, air_date: since - 10 * DAY },
				{ season_number: 1, episode_number: 2, air_date: since - 3 * DAY },
				{ season_number: 1, episode_number: 3, air_date: T + DAY },
			],
		],
	])
	const watch = (extra: Record<string, unknown>) => ({
		user_id: "a",
		tmdb_id: 7,
		season_number: 1,
		episode_number: 2,
		origin: "single",
		pass: 1,
		import_id: null,
		created_at: T,
		...extra,
	})
	const run = (rows: ReturnType<typeof watch>[]) =>
		backfillFinished(rows, episodes).map((r) => [r.userId, r.event.id, r.event.occurredAt])
	// Episode 3 hadn't aired yet when episode 2 was watched: that was the last aired one.
	assert.deepEqual(run([watch({})]), [["a", "finished:show:7:1", T]])
	for (const origin of ["upto", "season", "score"])
		assert.equal(run([watch({ origin })]).length, 1, origin)
	// A Seen press, an import, or an earlier episode isn't a finish.
	assert.deepEqual(run([watch({ origin: "seen" })]), [])
	assert.deepEqual(run([watch({ origin: "import" })]), [])
	assert.deepEqual(run([watch({ import_id: "imp" })]), [])
	assert.deepEqual(run([watch({ episode_number: 1 })]), [])
	// Once per show and pass, at the earliest finishing watch.
	assert.deepEqual(run([watch({ created_at: T + 5 }), watch({}), watch({ pass: 2 })]), [
		["a", "finished:show:7:1", T],
		["a", "finished:show:7:2", T],
	])
	// Unknown show: nothing.
	assert.deepEqual(run([watch({ tmdb_id: 8 })]), [])
})

test("backfill lists are public share cards; badge steps are live ones only", () => {
	assert.deepEqual(
		backfillLists([
			{ id: "L1", user_id: "a", created_at: T, visibility: "public", collection_metadata: null },
			{ id: "L2", user_id: "a", created_at: T, visibility: "unlisted", collection_metadata: null },
			{ id: "L3", user_id: "a", created_at: T, visibility: "public", collection_metadata: "{}" },
		]).map((r) => r.event.id),
		["list:L1"],
	)
	assert.deepEqual(
		backfillBadges([
			{ user_id: "a", badge: "x", step: 1, reached_at: T, seen_at: null, by_import: false },
			{ user_id: "a", badge: "x", step: 2, reached_at: T, seen_at: T + DAY, by_import: false },
			// A historical backfilled step arrives already seen at its reach time.
			{ user_id: "a", badge: "y", step: 1, reached_at: T, seen_at: T, by_import: false },
			{ user_id: "a", badge: "z", step: 1, reached_at: T, seen_at: T, by_import: true },
		]).map((r) => [r.event.id, r.event.subject]),
		[
			["badge:x:1", "badge:x:1"],
			["badge:x:2", "badge:x:2"],
		],
	)
})

test("the backfill counts a failed bulk row as failed, not as already stored", () => {
	// Crate answers bulk_args with one rowcount per row: 1 inserted, 0 kept by ON CONFLICT DO NOTHING, -2 failed.
	assert.deepEqual(
		bulkOutcome([{ rowcount: 1 }, { rowcount: 0 }, { rowcount: -2 }, { rowcount: 1 }]),
		{
			inserted: 2,
			stored: 1,
			failed: 1,
		},
	)
	assert.deepEqual(bulkOutcome(undefined), { inserted: 0, stored: 0, failed: 0 })
})
