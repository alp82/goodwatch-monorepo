import test from "node:test"
import assert from "node:assert/strict"
import { bulkMinutes, receipt, votes } from "./activity.ts"
test("60 successful writes in a UTC minute silence the whole minute, retries count once", () => {
	const rows = Array.from({ length: 60 }, (_, i) => ({ id: String(i), at: 59999, score: 7 }))
	assert.deepEqual([...bulkMinutes([...rows.slice(1), rows[1], { ...rows[0], at: 60000 }])], [])
	assert.deepEqual([...bulkMinutes(rows)], [0])
})
test("source votes use the largest source, ignoring missing data", () => {
	assert.deepEqual(votes([null, 35, 0, 20]), { maxVotes: 35, sources: 2 })
	assert.equal(votes([]).maxVotes, null)
})
test("write receipt distinguishes restoration from import and keeps retries stable", () => {
	const row = { type: "movie", id: 12, at: 1, source: "import", score: 7 }
	assert.equal(receipt({ ...row }), receipt(row))
	assert.notEqual(receipt(row), receipt({ ...row, source: "undo" }))
})
import { classify } from "./activity.ts"
test("bulk and imports are private credit only, including the first score of a batch", () => {
	const rows = Array.from({ length: 60 }, (_, id) => ({
		id,
		type: "show",
		source: "web",
		score: 7,
		at: 1,
	}))
	assert.ok(classify([...rows, { ...rows[0], at: 90000, imported: true }]).every((r) => r.quiet))
	assert.equal(classify(rows.slice(1))[0].quiet, false)
})
import { minuteStillOpen, untilMinuteCloses } from "./activity.ts"
test("an evaluation waits while the member's pending writes sit in the open minute", () => {
	const now = 10 * 60000 + 30000
	assert.equal(minuteStillOpen([9 * 60000 + 59000], now), false)
	assert.equal(minuteStillOpen([9 * 60000, 10 * 60000 + 1000], now), true)
	assert.equal(minuteStillOpen([], now), false)
})
test("a scheduled count runs after the write's minute has closed", () => {
	const at = 10 * 60000 + 59000
	assert.ok(Math.floor((at + untilMinuteCloses(at)) / 60000) > Math.floor(at / 60000))
	assert.ok(untilMinuteCloses(10 * 60000) > 60000)
})
import { cohortCutoff, inCohort } from "./activity.ts"
test("the first-accounts cohort is a creation cutoff frozen at launch, small enough to store", () => {
	const launch = Date.parse("2026-12-13")
	const day = 86400000
	const few = [1, 2, 3].map((d) => ({ createdAt: new Date(launch - d * day) }))
	assert.equal(cohortCutoff(few, launch), launch)
	const many = Array.from({ length: 1200 }, (_, i) => ({ createdAt: new Date(i * day) }))
	assert.equal(cohortCutoff(many, launch), 999 * day)
	assert.equal(inCohort(999 * day, 999 * day), true)
	assert.equal(inCohort(1000 * day, 999 * day), false)
	assert.ok(JSON.stringify({ through: new Date(launch).toISOString() }).length < 100)
})
test("the auth adapter refuses listing every account, so the recount must never ask for it", async () => {
	const { assertAuthShape } = await import("../auth/call-shapes.server.ts")
	assert.throws(
		() => assertAuthShape("user", "findMany", [], {} as never),
		/Unsupported auth shape: user.findMany/,
	)
})
test("a short batch from My library or an AI app is a live action, not an import (README: 60 a minute)", () => {
	for (const source of ["library_batch", "mcp_batch"]) {
		const rows = Array.from({ length: 5 }, (_, id) => ({
			id,
			type: "movie",
			source,
			score: 7,
			at: 1,
		}))
		assert.ok(classify(rows).every((r) => !r.quiet && !r.imported))
	}
})
