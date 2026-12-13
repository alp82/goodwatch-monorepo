import test from "node:test"
import assert from "node:assert/strict"
import { decisionRows, roomCounts, historyOpen } from "./rooms.ts"
import { linkSelections } from "./opens.ts"
const people = ["a", "b", "c"].map((id) => ({
	id,
	memberUserId: id,
	votes: { x: { value: "watch" as const, revision: 1 } },
}))
const decision = {
	id: "round",
	at: 10,
	host: "a",
	candidate: "x",
	dice: true,
	type: "movie",
	tmdbId: 3635601,
}
test("a committed dice decision preserves explicit, implied and missing answers separately", () => {
	const [host] = decisionRows(decision, people)
	assert.equal(host.row.id, 872517)
	const watch = { type: "movie", id: 872517, watch: "w", source: "single", at: 15 }
	const counts = roomCounts([host.row, host.row, watch], [])
	for (const name of ["room-host", "count-me-in", "roll-with-it"])
		assert.equal(counts["apps-" + name].have, 1)
	assert.equal(counts["apps-all-in"].have, 3)
	const mixed = decisionRows(decision, [
		people[0],
		{ ...people[1], votes: {} },
		{ ...people[2], votes: { x: { ...people[2].votes.x, timingSource: "implied" } } },
	])
	assert.deepEqual(
		mixed[0].row.room?.seats.map((s) => s.vote),
		["yep", null, "implied"],
	)
	assert.equal(roomCounts([mixed[2].row], [])["apps-count-me-in"].have, 0)
	assert.equal(roomCounts([mixed[0].row], [])["apps-all-in"].have, 0)
	assert.equal(counts["apps-we-chose-it"].have, 0)
	const open = historyOpen([host.row], "round", 12)!
	assert.equal(historyOpen([host.row], "other", 12), undefined)
	assert.equal(roomCounts([], linkSelections([open, watch]))["apps-we-chose-it"].have, 1)
})
test("a host counts when two other people vote on the decision, whatever they vote", () => {
	const voted = (
		votes: Record<
			string,
			{ value: "watch" | "pass"; revision: number; timingSource?: "implied" }
		>[],
	) =>
		roomCounts(
			[
				decisionRows(
					decision,
					people.map((p, i) => ({ ...p, votes: votes[i] })),
				)[0].row,
			],
			[],
		)["apps-room-host"].have
	const yep = { x: { value: "watch" as const, revision: 1 } }
	assert.equal(
		voted([
			yep,
			{ x: { value: "pass", revision: 1 } },
			{ x: { ...yep.x, timingSource: "implied" } },
		]),
		1,
	)
	assert.equal(voted([yep, {}, yep]), 0)
})
test("credit from activity counted before this run arrives already seen", async () => {
	const { creditSince } = await import("./rules.ts")
	const [host] = decisionRows(decision, people)
	const later = { ...host.row, token: "round-2", at: 20 }
	const counts = creditSince(roomCounts, [host.row, later], [], (r) => r === host.row)
	assert.equal(counts["apps-room-host"].have, 2)
	assert.equal(counts["apps-room-host"].historicalHave, 1)
	assert.equal(
		creditSince(roomCounts, [later], [], () => false)["apps-room-host"].historicalHave,
		0,
	)
})
