import test from "node:test"
import assert from "node:assert/strict"
import { badges, ladder } from "../../domain/badges.ts"
import { evaluate, distinct, friendships, type Title } from "./rules.ts"
test("fixed catalogue, annual tier and backfill contract", () => {
	assert.equal(badges.length, 188)
	assert.equal(
		badges.reduce((n, b) => n + b.steps.length, 0),
		686,
	)
	assert.deepEqual(
		["full", "partial", "none"].map((x) => badges.filter((b) => b.backfill === x).length),
		[51, 30, 107],
	)
	assert.equal(
		ladder(
			badges.find((b) => b.id === "time-still-here")!,
			8,
		)[7].rarity,
		"Legendary",
	)
})
const title: Title = { key: "movie:1", score: 8, at: 0, match: 59, gw: 49, maxVotes: 9999 }
test("a title earns once, edits do not replace the first match, vote limits are exclusive", () => {
	const counts = evaluate(
		[title, { ...title, match: 90 }, { ...title, key: "movie:2", match: 60, maxVotes: 10000 }],
		0,
	)
	assert.equal(counts["scoring-scores"].have, 2)
	assert.equal(counts["taste-took-a-chance"].have, 1)
	assert.equal(counts["taste-happy-surprise"].have, 1)
	assert.equal(counts["taste-hidden-gems"].have, 1)
	assert.equal(counts["taste-just-my-thing"].have, 0)
})
test("distinct evidence uses each title once and can reassign earlier choices", () => {
	assert.equal(distinct([["a", "b"], ["a"], ["a"]]), 2)
})
test("only watching the last aired episode qualifies, never pressing Seen", () => {
	const show = {
		...title,
		key: "show:2",
		episodes: [
			{ s: 1, e: 1, day: 1 },
			{ s: 1, e: 2, day: 2 },
		],
	}
	const finish = (source: string) =>
		evaluate([{ ...show, watches: [{ s: 1, e: 2, day: 3, pass: 1, source }] }], 0)[
			"shows-saw-it-through"
		]?.have ?? 0
	assert.equal(finish("seen"), 0)
	assert.equal(finish("single"), 1)
})
test("friendship age starts with the later edge", () => {
	const day = 86400000
	assert.equal(
		friendships([{ since: day, mutual: 2 * day }], 31 * day)["community-good-company"],
		0,
	)
	assert.equal(
		friendships([{ since: day, mutual: 2 * day }], 32 * day)["community-good-company"],
		1,
	)
})
test("server journal forwards distinct watched and logged timestamps", async () => {
	const { installBadges, record } = await import("./record.server.ts")
	const rows = [{ type: "movie", id: 2, watch: "a", source: "single", watchedAt: 0, at: 7777 }]
	let saved = false
	installBadges({
		write: async (user, data) => {
			assert.equal(user, "member")
			assert.deepEqual(data, rows)
			saved = true
		},
		evaluate: async () => [],
	})
	await record("member", rows)
	assert.ok(saved)
})
test("unverified followers and short friendships never qualify", () => {
	const now = 400 * 86400000
	const c = friendships(
		[
			{ since: 1, eligible: false },
			{ since: 1, mutual: now - 1, eligible: true, percent: 90, shared: 50, similar: true },
		],
		now,
	)
	assert.equal(c["community-worth-following"], 1)
	assert.equal(c["community-good-company"], 0)
	assert.equal(c["community-taste-twins"], 1)
	assert.equal(c["community-meet-the-neighbors"], 1)
})
test("a leap-day watch does not earn an anniversary on March 1", () => {
	const watches = ["2024-02-29", "2025-03-01"].map((d) => ({
		s: 0,
		e: 0,
		day: Date.parse(d) / 86400000,
		pass: 1,
		source: "single",
	}))
	const result = evaluate([{ ...title, watches }], 0)
	assert.equal(result["milestone-leap-day"].have, 1)
	assert.equal(result["milestone-exactly-a-year"]?.have ?? 0, 0)
})
test("the catalogue says similar taste, never the retired Closest members or taste neighbors", () => {
	for (const b of badges)
		assert.doesNotMatch(b.condition + " " + b.unit, /closest members?|neighbou?r/i, b.id)
	assert.equal(badges.find((b) => b.id === "taste-took-a-chance")!.name, "Risky click")
})
test("families avoid rarity words: the long-haul family is Milestones", async () => {
	const { families } = await import("../../domain/badge-families.ts")
	assert.deepEqual(new Set(badges.map((b) => b.family)), new Set(Object.keys(families)))
	for (const name of Object.values(families))
		assert.doesNotMatch(name, /^(common|uncommon|rare|epic|legendary)$/i)
	assert.ok(badges.every((b) => !b.id.startsWith("rare-")))
})
test("distinct-fact badges show one title per fact, not the latest titles", () => {
	const t = (key: string, year: number, at: number): Title => ({
		key,
		score: 7,
		at,
		year,
		countries: ["US"],
		language: "en",
	})
	const counts = evaluate(
		[t("movie:1", 1955, 1), t("movie:2", 2021, 2), t("movie:3", 2022, 3), t("movie:4", 2023, 4)],
		0,
	)
	assert.equal(counts["taste-time-traveler"].have, 2)
	assert.deepEqual(counts["taste-time-traveler"].titles, ["movie:4", "movie:1"])
	assert.deepEqual(counts["taste-many-voices"].titles, ["movie:4"])
})
test("hidden gems use peak votes, require a reporting source, count imports and separate old credit", async () => {
	const { votes } = await import("./activity.ts")
	const list = [[7000, 8000], [9999], [10000], [null], [9999], [100]].map((values, i) => ({
		...title,
		...votes(values),
		key: "movie:" + i,
		source: i === 1 ? "web" : undefined,
		score: i === 4 ? 7 : 8,
		// An imported score counts toward steps; only its moment is withheld (README, imports).
		watches: i === 5 ? [{ s: 0, e: 0, day: 1, pass: 1, source: "import", quiet: true }] : [],
	}))
	const count = evaluate(list, 0)["taste-hidden-gems"]
	assert.equal(count.have, 3)
	assert.equal(count.historicalHave, 2)
	assert.equal(evaluate([{ ...title, sources: 0 }], 0)["taste-hidden-gems"].have, 0)
})
