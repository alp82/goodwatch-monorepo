import assert from "node:assert/strict"
import { test } from "node:test"
import { SERIES_DAYS, type SaveRow, memberDays, mondayOf, ratingSteps } from "./member-days.ts"

const TODAY = 20806 // Saturday, December 19, 2026
const row = (user: string, ago: number, n = 1, kind: SaveRow["kind"] = "ratings"): SaveRow => ({
	user,
	day: TODAY - ago,
	kind,
	n,
})
const at = (series: number[], ago: number) => series[SERIES_DAYS - 1 - ago]

test("a member is active once a day, whatever they saved", () => {
	const { series } = memberDays(
		[row("a", 0, 3), row("a", 0, 2, "watches"), row("b", 0)],
		null,
		TODAY,
	)
	assert.equal(at(series.active, 0), 2)
	assert.equal(at(series.ratings, 0), 4)
	assert.equal(at(series.watches, 0), 2)
})

test("imported rows are counted apart and make nobody active", () => {
	const { series, saves } = memberDays([row("a", 1, 900, "ratings_import")], null, TODAY)
	assert.equal(at(series.ratings_import, 1), 900)
	assert.equal(at(series.ratings, 1), 0)
	assert.equal(at(series.active, 1), 0)
	assert.equal(saves.size, 0)
})

test("every active member is first, returning or back, and the three add up", () => {
	const { series } = memberDays(
		[row("a", 60), row("a", 29), row("a", 5), row("a", 4), row("b", 4)],
		null,
		TODAY,
	)
	assert.equal(at(series.first, 60), 1)
	assert.equal(at(series.back, 29), 1, "31 days away")
	assert.equal(at(series.returning, 5), 1)
	assert.equal(at(series.first, 4), 1)
	for (let ago = 0; ago < SERIES_DAYS; ago++)
		assert.equal(
			at(series.active, ago),
			at(series.first, ago) + at(series.returning, ago) + at(series.back, ago),
		)
})

test("the 7 and 30 day counts hold a member once, for exactly that many days", () => {
	const { series } = memberDays([row("a", 40), row("a", 38)], null, TODAY)
	assert.deepEqual(
		[41, 40, 38, 32, 31].map((ago) => at(series.wau, ago)),
		[0, 1, 1, 1, 0],
	)
	assert.deepEqual(
		[40, 38, 9, 8].map((ago) => at(series.mau, ago)),
		[1, 1, 1, 0],
	)
})

test("a save before the first day still counts towards returning and ever active", () => {
	const { series } = memberDays([row("a", SERIES_DAYS + 5), row("a", SERIES_DAYS - 1)], null, TODAY)
	assert.equal(series.returning[0], 1)
	assert.equal(series.first[0], 0)
	assert.equal(series.ever[0], 1)
})

test("sign-ups add up to the members", () => {
	const { series } = memberDays([], [TODAY - 900, TODAY - 2, TODAY - 2, TODAY], TODAY)
	assert.equal(at(series.signups, 2), 2)
	assert.deepEqual(
		[3, 2, 0].map((ago) => at(series.members, ago)),
		[1, 3, 4],
	)
})

test("cohorts start on Mondays and leave the weeks to come empty", () => {
	assert.equal(mondayOf(TODAY), TODAY - 5)
	const { cohorts } = memberDays([row("a", 12), row("a", 5), row("b", 11)], null, TODAY)
	const week = cohorts[cohorts.length - 2]
	assert.equal(week.start, TODAY - 12)
	assert.equal(week.size, 2)
	assert.deepEqual(week.back.slice(0, 2), [1, null])
})

test("rating steps count members at or above each step", () => {
	const { saves } = memberDays(
		[row("a", 1, 4), row("a", 0, 1), row("b", 0, 120), row("c", 0, 1, "skips")],
		null,
		TODAY,
	)
	assert.deepEqual(ratingSteps(saves), [
		[1, 2],
		[5, 2],
		[20, 1],
		[100, 1],
	])
})
