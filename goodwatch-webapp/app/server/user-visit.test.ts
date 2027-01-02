import assert from "node:assert/strict"
import { afterEach, test } from "node:test"
import {
	recordMemberVisit,
	resetMemberVisitsForTest,
	setVisitWriterForTest,
} from "./user-visit.server.ts"

const USER_A = "11111111-1111-4111-8111-111111111111"
const USER_B = "22222222-2222-4222-8222-222222222222"

afterEach(() => {
	resetMemberVisitsForTest()
})

test("records at most one visit per member per Berlin calendar day", async () => {
	const writes: { userId: string; visitedAt: Date }[] = []
	setVisitWriterForTest(async (userId, visitedAt) => {
		writes.push({ userId, visitedAt })
	})

	// 2027-01-02 22:30Z is 23:30 in Europe/Berlin (Jan 2);
	// 2027-01-02 23:30Z is 00:30 in Europe/Berlin (Jan 3) — same UTC day, different Berlin day.
	const morning = Date.parse("2027-01-02T09:00:00Z")
	const lateBerlinSameDay = Date.parse("2027-01-02T22:30:00Z")
	const afterBerlinMidnight = Date.parse("2027-01-02T23:30:00Z")

	recordMemberVisit(USER_A, morning)
	recordMemberVisit(USER_A, lateBerlinSameDay)
	recordMemberVisit(USER_B, lateBerlinSameDay)
	recordMemberVisit(USER_A, afterBerlinMidnight)

	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal(writes.length, 3)
	assert.deepEqual(
		writes.map((w) => [w.userId, w.visitedAt.toISOString()]),
		[
			[USER_A, "2027-01-02T09:00:00.000Z"],
			[USER_B, "2027-01-02T22:30:00.000Z"],
			[USER_A, "2027-01-02T23:30:00.000Z"],
		],
	)
})

test("concurrent calls while a write is in flight trigger only one write", async () => {
	let calls = 0
	let release!: () => void
	const gate = new Promise<void>((resolve) => {
		release = resolve
	})
	setVisitWriterForTest(async () => {
		calls++
		await gate
	})

	const t = Date.parse("2027-01-02T10:00:00Z")
	recordMemberVisit(USER_A, t)
	recordMemberVisit(USER_A, t + 100)
	recordMemberVisit(USER_A, t + 200)
	release()
	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal(calls, 1)
})

test("ignores non-UUID user ids", async () => {
	let calls = 0
	setVisitWriterForTest(async () => {
		calls++
	})
	recordMemberVisit("not-a-uuid", Date.parse("2027-01-02T10:00:00Z"))
	recordMemberVisit("", Date.parse("2027-01-02T10:00:00Z"))
	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal(calls, 0)
})

test("a failed write does not throw, backs off briefly, and retries later the same day", async () => {
	let attempts = 0
	setVisitWriterForTest(async () => {
		attempts++
		if (attempts === 1) throw new Error("transient CrateDB error")
	})

	const t1 = Date.parse("2027-01-02T10:00:00Z")
	recordMemberVisit(USER_A, t1)
	await new Promise((resolve) => setTimeout(resolve, 10))
	// Within the 5-minute cooldown: skipped to avoid hammering CrateDB during an outage.
	recordMemberVisit(USER_A, t1 + 60_000)
	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal(attempts, 1)
	// After the 5-minute cooldown: retried and succeeds.
	recordMemberVisit(USER_A, t1 + 6 * 60_000)
	await new Promise((resolve) => setTimeout(resolve, 10))
	assert.equal(attempts, 2)
})
