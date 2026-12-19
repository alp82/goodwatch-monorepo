import assert from "node:assert/strict"
import { test } from "node:test"
import { jobList } from "./jobs.ts"

test("failing jobs come first with their failures in a row", () => {
	const jobs = jobList([
		{ path: "b", status: "healthy" },
		{ path: "a", status: "unknown", root_count: 4 },
		{ path: "c", status: "unknown", root_count: 0 },
		{ path: "d", status: "unhealthy", consecutive_failures: 16 },
	])
	assert.deepEqual(
		jobs.map((j) => [j.path, j.state, j.failures]),
		[
			["d", "failing", 16],
			["c", "unknown", 0],
			["a", "ok", 0],
			["b", "ok", 0],
		],
	)
})

test("a streak whose latest run didn't fail is an earlier failure", () => {
	const streak = { status: "unhealthy", consecutive_failures: 64, attention_job_id: "old" }
	const jobs = jobList([
		{ path: "back", ...streak, latest_job_id: "new" },
		{ path: "down", ...streak, latest_job_id: "old" },
	])
	assert.deepEqual(
		jobs.map((j) => [j.path, j.state, j.failures, j.run]),
		[
			["down", "failing", 64, "old"],
			["back", "earlier", 0, "new"],
		],
	)
})

test("the last run is the last due time that has a run", () => {
	const [job] = jobList([
		{
			path: "a",
			status: "healthy",
			next_due: "2026-12-19T12:00:00+00:00",
			coverage: [
				{ due_at: "2026-12-19T10:00:00+00:00", root_ids: ["x"] },
				{ due_at: "2026-12-19T11:00:00+00:00", root_ids: [] },
			],
		},
	])
	assert.equal(job.ran, Date.parse("2026-12-19T10:00:00Z"))
	assert.equal(job.next, Date.parse("2026-12-19T12:00:00Z"))
})
