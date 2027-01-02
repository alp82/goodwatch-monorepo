import assert from "node:assert/strict"
import { test } from "node:test"
import { memberDays } from "./member-days.ts"
import { type AdminData, memberIds, memberRow, memberVisited } from "./read.server.ts"

const TODAY = 20820

function makeData(overrides: Partial<AdminData> = {}): AdminData {
	return {
		...memberDays([], null, TODAY),
		accounts: new Map(),
		profiles: new Map(),
		visits: new Map(),
		...overrides,
	}
}

test("memberVisited and memberRow pick the latest of recorded visit, active session, and last save", () => {
	const base = memberDays(
		[
			{ user: "u-save", day: TODAY - 2, kind: "ratings", n: 1 },
			{ user: "u-visit", day: TODAY - 20, kind: "ratings", n: 1 },
			{ user: "u-session", day: TODAY - 15, kind: "ratings", n: 1 },
		],
		null,
		TODAY,
	)
	const data = makeData({
		...base,
		accounts: new Map([
			["u-save", { joined: TODAY - 100, visited: TODAY - 10 }],
			["u-visit", { joined: TODAY - 100, visited: TODAY - 5 }],
			["u-session", { joined: TODAY - 100, visited: TODAY - 1 }],
			["u-backup-only", { joined: TODAY - 300, visited: null }],
			["u-never", { joined: TODAY - 200, visited: null }],
		]),
		visits: new Map([
			["u-save", TODAY - 8],
			["u-visit", TODAY - 3],
			["u-session", TODAY - 4],
			["u-backup-only", TODAY - 120],
		]),
	})

	assert.equal(memberVisited(data, "u-save"), TODAY - 8)
	assert.equal(memberVisited(data, "u-visit"), TODAY - 3)
	assert.equal(memberVisited(data, "u-session"), TODAY - 1)
	assert.equal(memberVisited(data, "u-backup-only"), TODAY - 120)
	assert.equal(memberVisited(data, "u-never"), null)

	assert.equal(memberRow(data, "u-save").seen, TODAY - 2)
	assert.equal(memberRow(data, "u-visit").seen, TODAY - 3)
	assert.equal(memberRow(data, "u-session").seen, TODAY - 1)
	assert.equal(memberRow(data, "u-backup-only").seen, TODAY - 120)
	assert.equal(memberRow(data, "u-never").seen, null)
})

test("memberIds falls back to profiles, visits, and saves when accounts are unavailable", () => {
	const base = memberDays([{ user: "u-save", day: TODAY - 1, kind: "ratings", n: 1 }], null, TODAY)
	const data = makeData({
		...base,
		accounts: null,
		profiles: new Map([["u-profile", { handle: "ana", country: "DE" }]]),
		visits: new Map([["u-visit", TODAY - 5]]),
	})

	assert.deepEqual(memberIds(data).sort(), ["u-profile", "u-save", "u-visit"])
})
