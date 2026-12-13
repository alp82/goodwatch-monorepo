import test from "node:test"
import assert from "node:assert/strict"
import { calendarFor, preferencesAt, featureCounts } from "./features.ts"
import type { Change } from "./activity.ts"
import { evaluate } from "./rules.ts"
const at = Date.parse("2026-03-30T00:15Z")
const action: Change = {
	at,
	kind: "feature",
	type: "member",
	id: 0,
	source: "zone",
	zone: "America/New_York",
}
test("use UTC until known, retain local days after a zone change", () => {
	const day = calendarFor([action, { ...action, at: at + 10, zone: "Europe/Berlin" }])
	assert.equal(day(at - 1), day(at + 10))
	assert.equal(day(at) + 1, day(at + 10))
	const titles = [
		{ key: "movie:1", at, score: 7 },
		{ key: "movie:2", at: at + 10, score: 6 },
	]
	assert.equal(evaluate(titles, 0, at + 10, day)["time-week-by-week"].have, 2)
	assert.equal(evaluate(titles, 0)["time-week-by-week"].have, 1)
})
test("service history doesn't apply a later subscription to an earlier watch", () => {
	const rows = [{ ...action, source: "services", services: [2], priorServices: [1] }]
	assert.deepEqual(preferencesAt(rows, at - 1, { country: "DE", services: [2] }).services, [1])
	assert.deepEqual(preferencesAt(rows, at, { country: "DE", services: [2] }).services, [2])
})
test("card variations need separate lists and the episode grid needs the next episode", () => {
	const a = { ...action, source: "card", list: "a", design: "poster", theme: "ice" }
	const grid = { ...action, id: 1, type: "show", source: "grid", season: 2, episode: 3 }
	const counts = featureCounts(
		[a, { ...a, theme: "rose" }, { ...a, list: "b" }, grid],
		[
			{
				key: "show:1",
				at: 0,
				watches: [{ at: at + 1, source: "single", day: 1, pass: 1, s: 2, e: 4 }],
			},
		],
	)
	assert.equal(counts["lists-in-color"].have, 2)
	assert.equal(counts["lists-card-designer"].have, 1)
	assert.equal(counts["feature-see-the-pattern"].have, 0)
})
test("a taste discovery needs both explorations before the pick; a later subscription does not count", async () => {
	const { discoveryCounts } = await import("./opens.ts")
	const pick = {
		type: "movie",
		id: 2,
		at: 5,
		source: "web",
		score: 7,
		selection: { source: "taste", entity: "side-1", filters: [], at: 3 },
	}
	const portrait = { ...action, at: 1, source: "portrait" }
	const fingerprint = { ...action, at: 2, source: "taste-print" }
	assert.ok(!discoveryCounts([pick], [portrait])["taste-know-your-taste"])
	assert.equal(discoveryCounts([pick], [portrait, fingerprint])["taste-know-your-taste"].have, 1)
	const arrival = { ...pick, selection: { ...pick.selection, source: "landed", entity: "3" } }
	assert.ok(!discoveryCounts([arrival], [], () => [1])["feature-new-arrivals"])
	assert.equal(discoveryCounts([arrival], [], () => [3])["feature-new-arrivals"].have, 1)
})
test("an earlier week can use its second choice if only one title returns", () => {
	const watch = (day: number) => ({ s: 0, e: 0, day, pass: 1, source: "single" })
	const rows = [
		{ key: "movie:1", at: 0, watches: [watch(4), watch(11)] },
		{ key: "movie:2", at: 0, watches: [watch(5)] },
	]
	assert.equal(evaluate(rows, 0)["time-week-by-week"].have, 2)
})
test("an imported watch after a stream click is not a feature use", () => {
	const stream = { ...action, id: 1, type: "movie", source: "stream" }
	const watch = { at: at + 1, source: "single", day: 1, pass: 1, s: 0, e: 0 }
	const count = (quiet: boolean) =>
		featureCounts([stream], [{ key: "movie:1", at: 0, watches: [{ ...watch, quiet }] }])[
			"feature-straight-to-watching"
		].have
	assert.equal(count(false), 1)
	assert.equal(count(true), 0)
})
