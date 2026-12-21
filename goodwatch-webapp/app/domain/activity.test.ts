import assert from "node:assert/strict"
import { test } from "node:test"
import {
	activityFilter,
	combineBursts,
	lastSevenDays,
	activityDay,
	activityScope,
	activitySessions,
	newestBadgeSteps,
	type ActivityRow,
} from "./activity.ts"

const hour = 3600000
function row(
	id: number,
	hours: number,
	handle = "alice",
	kind: ActivityRow["kind"] = "rated",
): ActivityRow {
	return {
		handle,
		kind,
		at: hours * hour,
		id: String(id),
		items: [{ title: String(id), href: "/" + id, poster: null, score: 8 }],
	}
}
test("combine across intervening actors within six hours, newest first, leaving reviews alone", () => {
	const rows = combineBursts([
		row(1, 9),
		row(2, 8, "bob"),
		{ ...row(3, 6), hasReview: true },
		row(4, 3),
		row(5, 2),
	])
	assert.deepEqual(
		rows.map((r) => r.items.map((t) => t.title)),
		[["1", "4"], ["2"], ["3"], ["5"]],
	)
})
test("a rating merges into a nearby finish for that member and title only", () => {
	assert.deepEqual(
		combineBursts([row(1, 12), row(1, 11, "alice", "finished"), row(1, 10, "bob"), row(2, 9)]).map(
			(r) => r.kind,
		),
		["finished", "rated", "rated"],
	)
})
test("filters and default scope respect current follows and guest access", () => {
	assert.equal(activityFilter("reviews"), "review")
	assert.equal(activityFilter("bogus"), undefined)
	assert.equal(activityScope(null, 0, true), "everyone")
	assert.equal(activityScope(null, 1, true), "following")
	assert.equal(activityScope("everyone", 2, true), "everyone")
	assert.equal(activityScope("following", 0, true), "following")
	assert.equal(activityScope("following", 0, false), "everyone")
})
test("the last seven days are today and the six before, also on a Monday", () => {
	const start = Date.UTC(2026, 11, 15)
	assert.equal(lastSevenDays(Date.UTC(2026, 11, 21)), start)
	assert.equal(lastSevenDays(Date.UTC(2026, 11, 21, 23, 59)), start)
})
test("day headings use UTC calendar days and start a week on Monday", () => {
	const now = Date.UTC(2026, 11, 16, 1)
	assert.equal(activityDay(now - hour, now), "Today")
	assert.equal(activityDay(now - 2 * hour, now), "Yesterday")
	assert.equal(activityDay(now - 48 * hour, now), "Earlier this week")
	assert.match(activityDay(now - 72 * hour, now), /Dec/)
})

test("a member's ratings, finishes and badges within three hours become one session across other members", () => {
	const now = 24 * hour - 1
	const sessions = activitySessions(
		[
			row(1, 20),
			row(2, 19.5, "bob"),
			row(3, 19, "alice", "badge"),
			row(4, 18, "alice", "review"),
			row(5, 17, "alice", "finished"),
			row(6, 13, "alice", "finished"),
		],
		now,
	)
	assert.deepEqual(
		sessions.map((s) => s.map((r) => r.id)),
		[["1", "3", "5"], ["2"], ["4"], ["6"]],
	)
})
test("a session never spans two feed days", () => {
	const now = 30 * hour
	const sessions = activitySessions([row(1, 25), row(2, 23, "alice", "badge")], now)
	assert.equal(sessions.length, 2)
})
test("badge steps keep the newest step of each badge", () => {
	const badge = (id: string, hours: number) => ({
		...row(0, hours, "alice", "badge"),
		id,
	})
	const kept = newestBadgeSteps([
		badge("badge:happy-surprise:10", 3),
		badge("badge:story:100", 2),
		badge("badge:happy-surprise:5", 1),
		row(9, 1),
	])
	assert.deepEqual(
		kept.map((r) => r.id),
		["badge:happy-surprise:10", "badge:story:100"],
	)
})
