import assert from "node:assert/strict"
import { test } from "node:test"
import { nextSendWeek } from "../../domain/weekly-email.ts"
import "../title-filter/test-alias.ts"
const { pickHistory, selectWeekly, weeklyExclusions } = await import("./weekly-picks.ts")

test("preview switches at 14 Berlin even across DST", () => {
	assert.equal(nextSendWeek(Date.parse("2026-03-22T22:30Z")), "2026-W13")
	assert.equal(nextSendWeek(Date.parse("2026-03-25T12:59Z")), "2026-W13")
	assert.equal(nextSendWeek(Date.parse("2026-03-25T13:00Z")), "2026-W14")
	assert.equal(nextSendWeek(Date.parse("2026-04-01T12:00Z")), "2026-W15")
})

test("only the previous eight calendar weeks, including week 53, are read for this member", async () => {
	const calls: [string, unknown[]][] = []
	const history = pickHistory(
		async (sql, args) => {
			calls.push([sql, args])
			return sql.includes("user_weekly_email") ? [] : [{ title_key: 2e12 + 4 }]
		},
		async (sql, args) => {
			calls.push([sql, args])
		},
	)
	assert.deepEqual(await history.recent("m", "2027-W02"), new Set([2e12 + 4]))
	assert.match(calls[0][0], /user_id = \? AND week IN .*LIMIT 32/)
	assert.deepEqual(calls[0][1], [
		"m",
		"2027-W01",
		"2026-W53",
		"2026-W52",
		"2026-W51",
		"2026-W50",
		"2026-W49",
		"2026-W48",
		"2026-W47",
	])
	await history.record("m", "2027-W02", [1e12 + 4, 2e12 + 4])
	assert.match(calls[2][0], /ON CONFLICT \(user_id, week, slot\) DO NOTHING/)
	assert.deepEqual(calls[2][1], ["m", "2027-W02", 0, 1e12 + 4, "m", "2027-W02", 1, 2e12 + 4])
	assert.equal(calls[3][0], "REFRESH TABLE doc.user_weekly_pick")
})

test("rank eligible For you titles on saved services, skip recent and marked titles and keep stable ties", () => {
	const keys = Float64Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
	const display = Array.from(keys, (key) => ({ poster: "/p", backdrop: key === 7 ? null : "/b" }))
	const input = {
		pool: {
			keys,
			display,
			n: keys.length,
			rows: Int32Array.from(keys, (k) => k - 1),
			snapshot: { columns: { scores: new Uint8Array(12).fill(85) } },
		},
		excluded: new Set([1, 2, 3, 4]),
		taste: {
			vector: new Float32Array([1]),
			percentile: (ids: number[]) => ids.map((id) => (id === 12 ? 99 : 90)),
		},
		recent: new Set([5]),
		service: (key: number) => (key === 6 ? null : 8),
	} as unknown as Parameters<typeof selectWeekly>[0]
	assert.deepEqual(
		selectWeekly(input).map((i) => keys[i]),
		[12, 7, 8, 9],
	)
	input.recent = new Set([5, 8, 9, 10, 11, 12])
	assert.deepEqual(selectWeekly(input), [])
	input.taste = { ...input.taste, vector: null }
	assert.deepEqual(selectWeekly({ ...input, recent: new Set() }), [])
})

test("an interrupted send or incomplete pick record makes the previous eight weeks unsafe", async () => {
	const history = pickHistory(
		async (sql, args) => {
			if (!sql.includes("user_weekly_email")) return []
			assert.match(
				sql,
				/user_id = \? AND week IN .*state IN \('claimed', 'sent-untracked'\).*LIMIT 1/,
			)
			assert.equal(args.length, 9)
			assert.equal(args[0], "m")
			assert.equal(args[8], "2026-W47")
			return [{ week: "2026-W53" }]
		},
		async () => {},
	)
	assert.equal(await history.recent("m", "2027-W02"), null)
})

test("weekly exclusions read only this member's marked keys and reject incomplete libraries", async () => {
	const excluded = await weeklyExclusions("me", async (sql, args) => {
		assert.doesNotMatch(sql, /join|review|watch_log/i)
		for (const table of [
			"score",
			"watch_state",
			"wishlist",
			"favorite",
			"skipped",
			"not_interested",
		])
			assert.ok(sql.includes(`FROM user_${table} WHERE user_id = ?`))
		assert.match(sql, /state <> 'not_started'/)
		assert.match(sql, /score IS NOT NULL/)
		assert.match(sql, /LIMIT 20001/)
		assert.deepEqual(args, Array(6).fill("me"))
		return [
			{ media_type: "movie", tmdb_id: 8 },
			{ media_type: "show", tmdb_id: 8 },
		]
	})
	assert.deepEqual(excluded, new Set([1e12 + 8, 2e12 + 8]))
	assert.equal(
		await weeklyExclusions("me", async () =>
			Array(20001).fill({ media_type: "movie", tmdb_id: 1 }),
		),
		null,
	)
})
