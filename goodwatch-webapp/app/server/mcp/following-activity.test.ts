import assert from "node:assert/strict"
import { test } from "node:test"
import { fixture } from "../community/fixture.ts"
import { titleKey } from "../../utils/title-key.ts"

const origin = "https://goodwatch.app"
const actor = { user_id: "person", handle: "ana", created_at: Date.parse("2026-11-01") }
const movie = { user_id: "person", media_type: "movie", tmdb_id: 603 }
const show = { ...movie, media_type: "show" }
const now = Date.parse("2026-12-14T01:00Z")
const rated = { ...movie, kind: "rated", occurred_at: new Date(now) }
const finished = { ...show, kind: "finished", occurred_at: new Date(now - 1000) }
async function setup() {
	const { db, readFollowingActivity } = await fixture("../mcp/following-activity")
	db.titles = new Map([
		[titleKey("movie", 603), { ...movie, title: "The Matrix", release_year: 1999 }],
		[titleKey("show", 603), { ...show, title: "Example", release_year: 2020 }],
	])
	return { db, read: (id?: string) => readFollowingActivity("viewer", origin, id, now) }
}

test("Rated needs a current score, Finished can be unscored. Only public fields leave the reader", async () => {
	const { db, read } = await setup()
	db.rows.push([{ id: "person" }], [], [actor], [], [rated, finished], [{ ...movie, score: 9 }])
	const result = await read()
	assert.equal(result.returned, 2)
	assert.deepEqual(result.items[0], {
		kind: "rated",
		handle: "ana",
		score: 9,
		date: "2026-12-14T01:00:00.000Z",
		profile_url: origin + "/u/ana",
		profile_link: "[@ana](https://goodwatch.app/u/ana)",
		id: "movie:603",
		name: "The Matrix",
		year: 1999,
		url: origin + "/movie/603-the-matrix",
		link: "[The Matrix (1999)](https://goodwatch.app/movie/603-the-matrix)",
	})
	assert.equal(result.items[1].kind, "finished")
	assert.equal(result.items[1].score, null)
	assert.equal(result.items[1].id, "show:603")
	db.rows.push([{ id: "person" }], [], [actor], [], [rated, finished], [{ ...show, score: 8 }])
	assert.deepEqual(
		(await read()).items.map((i: { score: number }) => i.score),
		[8],
	)
	assert.deepEqual(db.writes, [])
})

test("Only current follows with live handles and acknowledged profiles qualify, excluding self and both block directions", async () => {
	const { db, read } = await setup()
	db.rows.push([])
	assert.equal((await read()).returned, 0)
	assert.equal(db.reads.length, 1)
	db.rows.push(
		["viewer", "a", "b", "person", "old", "missing", "invalid"].map((id) => ({ id })),
		[
			{ blocker_id: "viewer", blocked_id: "a" },
			{ blocker_id: "b", blocked_id: "viewer" },
		],
		[
			actor,
			{ ...actor, user_id: "old", created_at: 1 },
			{ ...actor, user_id: "invalid", handle: null },
		],
		[],
		[],
	)
	assert.equal((await read()).returned, 0)
	assert.deepEqual(db.reads[3][1][0], ["person", "old", "missing", "invalid"])
	assert.match(db.reads[3][0], /deleted_at IS NULL/)
	assert.deepEqual(db.reads[5][1][0], ["person"])
	assert.deepEqual(db.writes, [])
})

test("Visibility is fresh. Activity governs ratings, finishes also need Seen and Shows, legacy Scores is ignored", async () => {
	const { db, read } = await setup()
	for (const [value, kinds] of [
		['{"scores":"me","activity":"members"}', ["rated", "finished"]],
		['{"shows":"me"}', ["rated"]],
		['{"seen":"me"}', ["rated"]],
		['{"wishlist":"me","seen":"me","shows":"me"}', ["rated"]],
		['{"activity":"me"}', []],
		["broken", []],
	] as const) {
		db.rows.push(
			[{ id: "person" }],
			[],
			[{ ...actor, created_at: 1 }],
			[
				{ user_id: "person", key: "profile_visibility", value },
				{ user_id: "person", key: "profile_public_notice_seen", value: "yes" },
			],
		)
		if (kinds.length) db.rows.push([rated, finished], [{ ...movie, score: 7 }])
		assert.deepEqual(
			(await read()).items.map((i: { kind: string }) => i.kind),
			kinds,
		)
	}
})

test("The optional title filter and 30-day window apply before the limit, and scores are keyed separately", async () => {
	const { db, read } = await setup()
	db.rows.push([{ id: "person" }], [], [actor], [], [finished], [{ ...show, score: 8 }])
	assert.equal((await read("show:603")).returned, 1)
	const [sql, args] = db.reads[4]
	assert.match(sql, /user_id = ANY\(\?\)/)
	assert.match(sql, /kind IN \('rated', 'finished'\)/)
	assert.match(sql, /occurred_at >= \? AND occurred_at <= \?/)
	assert.match(sql, /media_type = \? AND tmdb_id = \?/)
	assert.match(sql, /ORDER BY occurred_at DESC, user_id, id LIMIT \? OFFSET \?/)
	assert.deepEqual(args, [
		["person"],
		new Date("2026-11-14T01:00Z"),
		new Date(now),
		"show",
		603,
		60,
		0,
	])
	assert.match(
		db.reads[5][0],
		/FROM doc.user_score.*user_id = \? AND tmdb_id = \? AND media_type = \?/s,
	)
	assert.deepEqual(db.reads[5][1], ["person", 603, "show", 1])
	for (const [query] of db.reads) assert.doesNotMatch(query, /JOIN|doc\.auth_/i)
})

test("Fill the newest 30 visible items even after a batch of deleted ratings", async () => {
	const { db, read } = await setup()
	const page = (start: number, length: number) =>
		Array.from({ length }, (_, i) => ({
			...rated,
			tmdb_id: start + i,
			occurred_at: new Date(now - (start + i) * 1000),
		}))
	const next = page(61, 32)
	for (const row of next)
		db.titles.set(titleKey("movie", row.tmdb_id), { ...row, title: "Example", release_year: 2020 })
	db.rows.push(
		[{ id: "person" }],
		[],
		[actor],
		[],
		page(1, 60),
		[],
		next,
		next.map((row) => ({ ...row, score: 9 })),
	)
	const result = await read()
	assert.equal(db.reads[6][1].at(-1), 60)
	assert.equal(result.returned, 30)
	assert.equal(result.items.length, 30)
	assert.equal(result.items[0].id, "movie:61")
	assert.equal(result.items[29].id, "movie:90")
})

test("Paging stops after five event pages even when every event stays hidden", async () => {
	const { db, read } = await setup()
	db.rows.push([{ id: "person" }], [], [actor], [])
	for (let p = 0; p < 10; p++)
		db.rows.push(
			Array.from({ length: 60 }, (_, i) => ({
				...rated,
				tmdb_id: p * 60 + i + 1,
				occurred_at: new Date(now - (p * 60 + i) * 1000),
			})),
			[],
		)
	assert.equal((await read()).returned, 0)
	const pages = db.reads.filter(([sql]: [string]) => /FROM doc\.member_event/.test(sql))
	assert.equal(pages.length, 5)
	assert.deepEqual(
		pages.map(([, args]: [string, unknown[]]) => args.at(-1)),
		[0, 60, 120, 180, 240],
	)
})
