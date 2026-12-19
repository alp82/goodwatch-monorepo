import assert from "node:assert/strict"
import { test } from "node:test"
import { visitSeries } from "./visits.ts"

const TODAY = 20806 // December 19, 2026
const row = (date: string, users: number) => ({
	time: `${date} 00:00:00`,
	users,
	sessions: users + 1,
	pageviews: users * 2,
})

test("the series starts on the first day with visitors and ends today", () => {
	const series = visitSeries(
		[row("2026-12-15", 0), row("2026-12-16", 5), row("2026-12-18", 7)],
		TODAY,
	)
	assert.deepEqual(series.visitors, [5, 0, 7, 0])
	assert.deepEqual(series.views, [10, 0, 14, 0])
	assert.equal(series.visits[0], 6)
})

test("no visitors at all is an empty series", () => {
	assert.deepEqual(visitSeries([row("2026-12-18", 0)], TODAY).visitors, [])
})
