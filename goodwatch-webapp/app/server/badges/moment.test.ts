// The earned moment (badge spec, The earned moment): which steps get a banner on the web or a mention in MCP
// rate_title, once each, and when the badge's public page and link preview may show it.
import test from "node:test"
import assert from "node:assert/strict"
import { DEFAULT_VISIBILITY, type ProfileVisibility } from "../../domain/profile.ts"
import {
	badgeCardPath,
	badgePath,
	previewShows,
	stepLabel,
	stepNote,
	stepWords,
} from "../../domain/badge-moment.ts"
import { momentCheckIn } from "./activity.ts"
import { type MomentDeps, deliver } from "./moment.ts"

const NOW = Date.UTC(2026, 11, 13, 12, 0, 30)
type Row = Awaited<ReturnType<MomentDeps["reached"]>>[number]
const step = (badge: string, n: number, extra: Partial<Row> = {}): Row => ({
	badge,
	step: n,
	reached_at: new Date(NOW + 61_000),
	seen_at: null,
	by_import: false,
	...extra,
})
function deps(rows: Row[], over: Partial<MomentDeps> = {}) {
	const claimed = new Set<string>()
	const calls: string[] = []
	const d: MomentDeps & { claimed: Set<string>; calls: string[] } = {
		claimed,
		calls,
		reached: async () => rows,
		pending: async () => false,
		claim: async (key) => {
			if (claimed.has(key)) return false
			claimed.add(key)
			return true
		},
		profile: async () => ({ handle: "ana", visibility: DEFAULT_VISIBILITY }),
		...over,
	}
	return d
}

test("a banner shows each step the member's own write reached, once", async () => {
	const d = deps([step("scoring-scores", 1), step("taste-time-traveler", 2)])
	const first = await deliver(d, "u1", { channel: "web", since: NOW })
	assert.deepEqual(
		first.steps.map((s) => [s.card.id, s.card.step]),
		[
			["scoring-scores", 1],
			["taste-time-traveler", 2],
		],
	)
	assert.equal(first.steps[0].words, "10 titles")
	assert.equal(first.steps[0].rarity, "Common")
	const again = await deliver(d, "u1", { channel: "web", since: NOW })
	assert.deepEqual(again.steps, [])
})

test("imports, bulk writes, steps already opened and steps from before the write never celebrate", async () => {
	const d = deps([
		step("scoring-scores", 1, { by_import: true }),
		step("scoring-scores", 2, { seen_at: new Date(NOW + 70_000) }),
		step("taste-time-traveler", 1, { reached_at: new Date(NOW - 5_000) }),
	])
	const { steps } = await deliver(d, "u1", { channel: "web", since: NOW })
	assert.deepEqual(steps, [])
})

test("the web and MCP each tell a step once, independently", async () => {
	const d = deps([step("scoring-scores", 1)])
	assert.equal((await deliver(d, "u1", { channel: "web", since: NOW })).steps.length, 1)
	assert.equal((await deliver(d, "u1", { channel: "mcp", since: NOW })).steps.length, 1)
	assert.equal((await deliver(d, "u1", { channel: "mcp", since: NOW })).steps.length, 0)
})

test("writes still waiting for their minute are counted first, and a check still waiting says so", async () => {
	let waiting = true
	const d = deps([step("scoring-scores", 1)], {
		pending: async () => waiting,
		evaluate: async (user) => {
			d.calls.push("evaluate:" + user)
			waiting = false
		},
	})
	const done = await deliver(d, "u1", { channel: "web", since: NOW })
	assert.deepEqual(d.calls, ["evaluate:u1"])
	assert.equal(done.pending, false)
	// Another counter holds the member's lock: nothing is counted yet, so the page asks again.
	const busy = deps([], { pending: async () => true, evaluate: async () => {} })
	assert.equal((await deliver(busy, "u1", { channel: "web", since: NOW })).pending, true)
})

test("MCP never counts: the search roles only journal writes", async () => {
	const d = deps([step("scoring-scores", 1)], {
		pending: async () => true,
		evaluate: async () => {
			throw new Error("must not count")
		},
	})
	const told = await deliver(d, "u1", { channel: "mcp", since: NOW })
	assert.equal(told.steps.length, 1)
})

test("Share needs a handle and a Badges part everyone can see; See badge opens the badge", async () => {
	const open = await deliver(deps([step("scoring-scores", 1)]), "u1", {
		channel: "web",
		since: NOW,
	})
	assert.equal(open.steps[0].sharePath, "/u/ana/badges/scoring-scores")
	assert.equal(open.steps[0].seePath, "/u/ana/badges/scoring-scores")
	const members: ProfileVisibility = { ...DEFAULT_VISIBILITY, badges: "members" }
	const shut = await deliver(
		deps([step("scoring-scores", 1)], {
			profile: async () => ({ handle: "ana", visibility: members }),
		}),
		"u1",
		{ channel: "web", since: NOW },
	)
	assert.equal(shut.steps[0].sharePath, null)
	assert.equal(shut.steps[0].seePath, "/u/ana/badges/scoring-scores")
	const noHandle = await deliver(
		deps([step("scoring-scores", 1)], {
			profile: async () => ({ handle: null, visibility: DEFAULT_VISIBILITY }),
		}),
		"u1",
		{ channel: "web", since: NOW },
	)
	assert.equal(noHandle.steps[0].sharePath, null)
	// See badge takes them to pick a handle: the Badges tab lives at /u/:handle/badges.
	assert.equal(noHandle.steps[0].seePath, "/settings/profile")
})

test("a step of a badge no longer in the catalogue is skipped", async () => {
	const { steps } = await deliver(deps([step("retired-badge", 1)]), "u1", {
		channel: "web",
		since: NOW,
	})
	assert.deepEqual(steps, [])
})

test("the page checks just after the write's minute closes, when bulk runs are known", () => {
	const wait = momentCheckIn(NOW)
	assert.ok(NOW + wait >= Date.UTC(2026, 11, 13, 12, 1, 0) + 1500)
	assert.ok(wait < 65_000)
})

test("the step in the member's words", () => {
	assert.equal(stepWords({ id: "scoring-scores", unit: "titles" }, 25), "25 titles")
	assert.equal(stepWords({ id: "x", unit: "countries" }, 1), "1 country")
	assert.equal(stepWords({ id: "time-still-here", unit: "years" }, 3), "Year 3")
	assert.equal(stepWords({ id: "x", unit: "" }, 1), null)
})

test("a step reads as a heading or inside a sentence", () => {
	assert.equal(stepLabel("Took a chance", "25 titles"), "Took a chance: 25 titles")
	assert.equal(stepLabel("Took a chance", "25 titles", ", "), "Took a chance, 25 titles")
	assert.equal(stepLabel("Saw it through", null), "Saw it through")
})

test("a badge's page and preview show only while everyone may see the Badges part and the step exists", () => {
	assert.equal(previewShows(DEFAULT_VISIBILITY, 1), true)
	assert.equal(previewShows(DEFAULT_VISIBILITY, 0), false)
	assert.equal(previewShows({ ...DEFAULT_VISIBILITY, badges: "members" }, 2), false)
	assert.equal(previewShows({ ...DEFAULT_VISIBILITY, badges: "me" }, 2), false)
	assert.equal(badgePath("ana", "scoring-scores"), "/u/ana/badges/scoring-scores")
	assert.equal(badgeCardPath("ana", "scoring-scores"), "/og/badges/ana/scoring-scores.jpg")
})

test("rate_title names each new step so an assistant can tell the member", () => {
	assert.equal(stepNote([]), undefined)
	assert.equal(
		stepNote([
			{ name: "Scores", words: "10 titles", rarity: "Common" },
			{ name: "Saw it through", words: null, rarity: "Rare" },
		]),
		"New badge steps: Scores, 10 titles (Common); Saw it through (Rare). They're on the member's Badges tab.",
	)
})
