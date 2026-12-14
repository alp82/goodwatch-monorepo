import test from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_VISIBILITY, setOptOut } from "./profile.ts"
import {
	type BoardMember,
	type BoardRow,
	chase,
	everyoneBoard,
	everyoneRanking,
	shownHandles,
} from "./leaderboards.ts"
import {
	historyMarks,
	moveOf,
	replayOffsets,
	pastMarks,
	previousStarts,
	viewerBoards,
} from "./leaderboard-history.ts"

const at = (iso: string) => Date.parse(iso)
const iso = (n: number) => new Date(n).toISOString().slice(0, 10)
const row = (handle: string | null, rank: number, value = 10 - rank): BoardRow => ({
	handle,
	you: handle === null,
	value,
	rank,
})
const member = (id: string, visibility = DEFAULT_VISIBILITY): BoardMember => ({
	id,
	handle: id,
	visibility,
})

test("the periods before a period, newest first, in UTC", () => {
	assert.deepEqual(previousStarts("month", at("2026-12-01T00:00:00Z"), 2).map(iso), [
		"2026-11-01",
		"2026-10-01",
	])
	assert.deepEqual(previousStarts("week", at("2026-12-07T00:00:00Z"), 2).map(iso), [
		"2026-11-30",
		"2026-11-23",
	])
	assert.deepEqual(previousStarts("season", at("2026-12-01T00:00:00Z"), 2).map(iso), [
		"2026-09-01",
		"2026-06-01",
	])
	assert.deepEqual(previousStarts("month", at("2026-01-01T00:00:00Z"), 1).map(iso), ["2025-12-01"])
})

test("each shown row's place last period, or none when it wasn't ranked", () => {
	const now = [row("a", 1), row("b", 2), row(null, 3), row("c", 4)]
	const last = [row("b", 1), row("a", 2), row("d", 3), row(null, 7)]
	const marks = pastMarks(now, [last])
	assert.deepEqual(marks.a, { was: 2, streak: 2 })
	assert.deepEqual(marks.b, { was: 1, streak: 2 })
	// Your own row is keyed "" (it has no handle on your board).
	assert.equal(marks[""].was, 7)
	assert.equal(marks[""].streak, 1)
	assert.deepEqual(marks.c, { was: null, streak: 0 })
	assert.ok(!("d" in marks))
})

test("a streak counts periods in a row in the top three, this one included", () => {
	const now = [row("a", 1), row("b", 3)]
	const past = [
		[row("a", 2), row("b", 3)],
		[row("a", 3), row("b", 5)],
		[row("a", 1), row("b", 1)],
		[row("x", 1)],
	]
	const marks = pastMarks(now, past)
	assert.equal(marks.a.streak, 4)
	assert.equal(marks.b.streak, 2)
	// Out of the top three now: no streak, whatever came before.
	assert.equal(pastMarks([row("z", 4)], [[row("z", 1)]]).z.streak, 0)
})

test("no history yet: no marks at all", () => {
	assert.deepEqual(pastMarks([row("a", 1), row(null, 2)], []), {})
})

test("the full Everyone ranking leaves out blocks, hidden parts and opt-outs, and keeps you", () => {
	const members = new Map([
		["a", member("a")],
		["b", member("b", setOptOut(DEFAULT_VISIBILITY, true))],
		["c", member("c", { ...DEFAULT_VISIBILITY, lists: "me" })],
		["d", member("d")],
		["e", member("e")],
	])
	const ranking = everyoneRanking({
		values: { a: 9, b: 8, c: 7, d: 6, e: 5, v: 4 },
		part: "lists",
		viewer: { id: "v", kind: "member" },
		hidden: new Set(["e"]),
		members,
	})
	assert.deepEqual(
		ranking.map((r) => [r.handle, r.rank]),
		[
			["a", 1],
			["d", 2],
			[null, 3],
		],
	)
})

test("the Everyone board names the member just above you, even outside the top ten", () => {
	const values: Record<string, number> = {}
	const members = new Map<string, BoardMember>()
	for (let i = 0; i < 14; i++) {
		values["m" + i] = 30 - i
		members.set("m" + i, member("m" + i))
	}
	values.v = 16
	values.m13 = 16
	const board = everyoneBoard({
		values,
		part: null,
		viewer: { id: "v", kind: "member" },
		hidden: new Set(["m12"]),
		members,
	})
	assert.equal(board.state, "ok")
	if (board.state !== "ok") return
	assert.ok(!board.rows.some((r) => r.you))
	// m11 has 19, m12 (18) is blocked, m13 ties you at 16: the one to pass is m11.
	assert.equal(board.above?.handle, "m11")
	assert.equal(board.below?.handle, "m13")
	// Their faces load with the page.
	const handles = shownHandles([{ everyone: { reviews: board }, following: null }], [])
	assert.ok(handles.includes("m11") && handles.includes("m13"))
})

test("how far to the next place: the gap to the one above, or your lead", () => {
	const chasing = chase([row("a", 1, 9), row(null, 2, 6), row("b", 3, 2)])
	assert.equal(chasing.above?.handle, "a")
	assert.equal(chasing.gap, 3)
	const leading = chase([row(null, 1, 9), row("b", 2, 6)])
	assert.equal(leading.above, null)
	assert.equal(leading.below?.handle, "b")
	assert.equal(leading.gap, 3)
	const level = chase([row(null, 1, 6), row("b", 1, 6)])
	assert.equal(level.above, null)
	assert.equal(level.gap, 0)
	assert.equal(chase([row("a", 1)]).you, null)
})

const blank = () => ({
	reviews: {},
	helpful: {},
	calls: {},
	lists: {},
	finished: {},
	seasons: {},
	gems: {},
})

test("history marks rank past periods by today's rules: a blocked or opted-out member never counts", () => {
	const members = new Map<string, BoardMember>([
		["v", member("v")],
		["a", member("a")],
		["x", member("x")],
		["o", member("o", setOptOut(DEFAULT_VISIBILITY, true))],
	])
	for (let i = 0; i < 10; i++) members.set("f" + i, member("f" + i))
	const viewer = { id: "v", kind: "member" as const }
	const hidden = new Set(["x"])
	const values = {
		v: 50,
		a: 40,
		x: 60,
		o: 70,
		...Object.fromEntries([...Array(10)].map((_, i) => ["f" + i, 20 - i])),
	}
	const fillers = Object.fromEntries([...Array(10)].map((_, i) => ["f" + i, 10 - i]))
	const last = { ...blank(), reviews: { x: 99, o: 98, a: 30, v: 20, ...fillers } }
	const boards = viewerBoards({
		tally: { ...blank(), reviews: values },
		viewer,
		hidden,
		members,
		following: new Set(["a", "x"]),
	})
	const marks = historyMarks({
		past: [{ start: 0, tally: last }],
		boards,
		viewer,
		hidden,
		members,
		following: new Set(["a", "x"]),
	})
	assert.ok(marks)
	const everyone = marks.everyone.reviews
	assert.ok(everyone)
	// Last period, by today's rules: a 1st, you 2nd (x is blocked, o opted out).
	assert.equal(everyone.a.was, 1)
	assert.equal(everyone[""].was, 2)
	assert.ok(!("x" in everyone) && !("o" in everyone))
	assert.equal(marks.following?.reviews[""].was, 2)
	assert.ok(!("x" in (marks.following?.reviews ?? {})))
	// Today you lead a: you moved up one, a down one.
	assert.equal(everyone[""].streak, 2)
})

test("a past Everyone period with fewer than ten nameable members is no history: no movement, and it ends a streak", () => {
	const members = new Map<string, BoardMember>([["v", member("v")]])
	for (let i = 0; i < 12; i++) members.set("f" + i, member("f" + i))
	const viewer = { id: "v", kind: "member" as const }
	const hidden = new Set<string>()
	const ten = (lead: string) => ({
		...blank(),
		reviews: {
			[lead]: 50,
			...Object.fromEntries([...Array(10)].map((_, i) => ["f" + (i + 2), 10 - i])),
		},
	})
	// Last period only f0 and f1 had a value: that board was never shown.
	const small = { ...blank(), reviews: { f0: 9, f1: 8 } }
	const boards = viewerBoards({ tally: ten("f0"), viewer, hidden, members, following: null })
	const rules = { boards, viewer, hidden, members, following: null }
	const justBefore = historyMarks({
		past: [
			{ start: 0, tally: small },
			{ start: 0, tally: ten("f0") },
		],
		...rules,
	})
	assert.ok(justBefore)
	assert.equal(justBefore.everyone.reviews, undefined)
	// Two periods back was small: f0's run in the top three is this period and the one before, not three.
	const twoBack = historyMarks({
		past: [
			{ start: 0, tally: ten("f0") },
			{ start: 0, tally: small },
			{ start: 0, tally: ten("f0") },
		],
		...rules,
	})
	assert.equal(twoBack?.everyone.reviews?.f0.was, 1)
	assert.equal(twoBack?.everyone.reviews?.f0.streak, 2)
})

test("no past periods: no history marks", () => {
	const members = new Map([["v", member("v")]])
	const viewer = { id: "v", kind: "member" as const }
	const boards = viewerBoards({
		tally: blank(),
		viewer,
		hidden: new Set(),
		members,
		following: null,
	})
	assert.equal(
		historyMarks({ past: null, boards, viewer, hidden: new Set(), members, following: null }),
		null,
	)
})

test("movement since the period before: up, down, same, New, or nothing without history", () => {
	assert.deepEqual(moveOf(2, { was: 5, streak: 0 }), { kind: "up", by: 3 })
	assert.deepEqual(moveOf(4, { was: 1, streak: 0 }), { kind: "down", by: 3 })
	assert.deepEqual(moveOf(3, { was: 3, streak: 1 }), { kind: "same", by: 0 })
	assert.deepEqual(moveOf(6, { was: null, streak: 0 }), { kind: "new", by: 0 })
	assert.equal(moveOf(1, undefined), null)
})

test("the Replay starts each row at last period's place among the shown rows, newcomers at the bottom", () => {
	const rows = [row("a", 1), row("b", 2), row(null, 3), row("c", 4)]
	const offsets = replayOffsets(rows, {
		a: { was: 3, streak: 1 },
		b: { was: 1, streak: 2 },
		"": { was: 2, streak: 1 },
		c: { was: null, streak: 0 },
	})
	assert.deepEqual(offsets, [2, -1, -1, 0])
})
