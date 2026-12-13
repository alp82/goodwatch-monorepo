import test from "node:test"
import assert from "node:assert/strict"
import { fixCounts, shipFix } from "./fixes.ts"
import type { Change } from "./activity.ts"
const report = "a".repeat(64)
test("staff receipt looks up the reporter, re-delivery and duplicate tickets count once", async () => {
	const rows: Change[] = []
	const deps = {
		staff: false,
		reporter: async () => "member",
		write: async (user: string, row: Change) => {
			assert.equal(user, "member")
			rows.push(row)
		},
	}
	assert.equal(await shipFix(report, "release-1", deps), 403)
	deps.staff = true
	assert.equal(await shipFix(report, "release-1", { ...deps, reporter: async () => null }), 404)
	assert.equal(fixCounts([], rows)["community-fixed-it-together"].have, 0)
	for (const id of [report, report, "b".repeat(64)])
		assert.equal(await shipFix(id, "release-1", deps), 204)
	assert.equal(fixCounts([], rows)["community-fixed-it-together"].have, 1)
})
test("live episode and offer corrections use the title id, omit pending and reversed reports", () => {
	const correction = {
		entity_kind: "show",
		tmdb_id: 11,
		status: "live",
		field: "name",
		report_id: report,
		updated_at: 100,
	}
	const result = fixCounts(
		[
			correction,
			{ ...correction, field: "air_date" },
			{ ...correction, field: "offer", tmdb_id: 12 },
			{ ...correction, status: "reverted", tmdb_id: 13 },
			{ ...correction, status: "pending", tmdb_id: 14 },
		],
		[],
	)
	assert.equal(result["community-episode-expert"].have, 1)
	assert.equal(result["community-streaming-scout"].have, 1)
	assert.equal(result["community-good-catch"].historicalHave, 2)
})
