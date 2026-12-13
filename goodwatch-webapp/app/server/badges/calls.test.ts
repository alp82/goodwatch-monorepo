import test from "node:test"
import assert from "node:assert/strict"
import { calls, callCounts } from "./calls.ts"
const pick = { type: "movie", id: 2, source: "web", at: 10, score: 8, maxVotes: 9999, sources: 1 }
const answer = { ...pick, score: 6, at: 20, maxVotes: 20000 }
test("a first live pick, then a follower's first live score, uses only the original vote snapshot", () => {
	const qualify = (p = {}, a = {}, since = 15) =>
		calls("fan", since, [{ ...pick, ...p }], [{ ...answer, ...a }])
	assert.equal(qualify()[0].gem, true)
	assert.equal(qualify({ maxVotes: 10000 })[0].gem, false)
	assert.equal(qualify({ sources: 0 })[0].gem, false)
	for (const change of [
		{ previous: 5 },
		{ imported: true },
		{ part: "episode" },
		{ at: 20 },
		{ score: 7 },
		{ type: "show" },
	])
		assert.equal(qualify(change).length, 0)
	for (const change of [
		{ previous: 4 },
		{ imported: true },
		{ score: 5 },
		{ at: 10 },
		{ source: "undo" },
	])
		assert.equal(qualify({}, change).length, 0)
	assert.equal(qualify({}, {}, 21).length, 0)
	assert.equal(calls("fan", 1, [pick], [answer, answer]).length, 1)
	const bulk = Array.from({ length: 60 }, (_, id) => ({ ...pick, id }))
	assert.equal(calls("fan", 1, bulk, [answer]).length, 0)
	assert.equal(
		calls(
			"fan",
			1,
			[pick],
			bulk.map((x) => ({ ...x, at: 20 })),
		).length,
		0,
	)
})
test("one ledger counts distinct titles, followers and exchanges on different titles", () => {
	const [one] = calls("fan", 1, [pick], [answer])
	const result = callCounts(
		[one, one, { ...one, token: "other" }],
		[
			{ ...one, token: "fan" },
			{ ...one, id: 3, token: "other" },
		],
	)
	assert.equal(result["community-good-call"].have, 1)
	assert.equal(result["community-gem-finder"].have, 1)
	assert.equal(result["community-trusted-taste"].have, 2)
	assert.equal(result["community-trading-picks"].have, 1)
	assert.equal(result["milestone-community-favorite"].have, 2)
})
test("short explicit batches do not qualify on either side", () => {
	for (const source of ["library_batch", "mcp_batch", "import"]) {
		assert.deepEqual(calls("fan", 1, [{ ...pick, source }], [answer]), [])
		assert.deepEqual(calls("fan", 1, [pick], [{ ...answer, source }]), [])
	}
})
test("a follower whose scores members can't see, or who opted out, gives no one a good call", async () => {
	const { callAnswers } = await import("./calls.ts")
	const { DEFAULT_VISIBILITY, setOptOut } = await import("../../domain/profile.ts")
	const pending = [answer, { ...answer, id: 3, score: 5 }, { ...answer, id: 4, previous: 7 }]
	assert.equal(callAnswers(pending, DEFAULT_VISIBILITY).size, 1)
	assert.equal(callAnswers(pending, { ...DEFAULT_VISIBILITY, scores: "me" }).size, 0)
	assert.equal(callAnswers(pending, setOptOut(DEFAULT_VISIBILITY, true)).size, 0)
	assert.equal(callAnswers(pending, { ...DEFAULT_VISIBILITY, scores: "members" }).size, 1)
})
test("one activity read for every followed member: rows are split by member, follow time kept per member", async () => {
	const { peerCalls } = await import("./calls.ts")
	const { receipt } = await import("./activity.ts")
	const fan = { ...answer, at: 50 }
	const result = peerCalls(
		"fan",
		[
			{ id: "early", since: 5 },
			{ id: "late", since: 60 },
		],
		[
			{ user: "early", row: pick },
			{ user: "late", row: pick },
			{
				user: "early",
				row: { kind: "call" as const, source: "follow", token: "fan", type: "show", id: 9, at: 3 },
			},
		],
		[fan],
		new Set([receipt(fan)]),
	)
	assert.deepEqual([...result.earned.keys()], ["early"])
	assert.deepEqual(
		result.reverse.map((r) => [r.token, r.type]),
		[
			["early", "show"],
			["early", "movie"],
		],
	)
})
