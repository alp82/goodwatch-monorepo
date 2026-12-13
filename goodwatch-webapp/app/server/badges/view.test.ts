import test from "node:test"
import assert from "node:assert/strict"
import { badges } from "../../domain/badges.ts"
import { present, people, rarityText } from "./view.ts"
import { DEFAULT_VISIBILITY } from "../../domain/profile.ts"
test("never serialize secret names or private progress to visitors", () => {
	const b = badges.find((b) => b.secret)!
	const item = present(b, 0, 123, 1, false)
	assert.ok(!JSON.stringify(item).includes(b.name))
	assert.equal(item.have, undefined)
	assert.equal(item.fresh, 0)
	assert.equal(present(b, 1, 123, 1, true).name, b.name)
})
test("followed earners must permit access and meet the displayed step", () => {
	const base = { handle: "ok", blocked: false, visibility: DEFAULT_VISIBILITY, seen: true, step: 2 }
	assert.deepEqual(
		people(
			[
				base,
				{ ...base, blocked: true },
				{ ...base, step: 1 },
				{ ...base, seen: false },
				{ ...base, visibility: { ...DEFAULT_VISIBILITY, badges: "me" } },
			],
			2,
		),
		["ok"],
	)
})
test("suppress both count and measured percentage below ten", () => {
	assert.equal(rarityText(9, 12), "Fewer than 10 members")
	assert.match(rarityText(10, 12), /10 members/)
})
import { onTab, progress, segments } from "../../domain/badge-progress.ts"
const ladderBadge = badges.find((b) => b.steps.length >= 3 && !b.secret)!
const card = (id: string, step: number, have: number, owner = true) => ({
	...present({ ...ladderBadge, id, index: 0 }, step, have, 0, owner),
	family: "scoring",
})
test("the tab shows earned badges first, then started ones, never untouched ones", () => {
	const cards = [card("none", 0, 0), card("started", 0, 1), card("earned", 1, 1)]
	assert.deepEqual(
		onTab(cards).map((c) => c.id),
		["earned", "started"],
	)
	assert.deepEqual(
		onTab(cards.map((c) => ({ ...c, have: undefined }))).map((c) => c.id),
		["earned"],
	)
})
test("progress shows the current count toward the next step, not the last step reached", () => {
	const [, second, third] = ladderBadge.steps.map((s) => s.goal)
	const between = Math.floor((second + third) / 2)
	const p = progress(present(ladderBadge, 2, between, 0, true))
	assert.equal(p.current, between)
	assert.equal(p.next, third)
	assert.equal(progress(present(ladderBadge, 2, between, 0, false)).current, second)
	assert.equal(
		progress(present(ladderBadge, ladderBadge.steps.length, 10 ** 9, 0, true)).next,
		undefined,
	)
})
test("the ring has one arc per step: reached arcs full, the next one filling, private to the owner", () => {
	const [, second, third] = ladderBadge.steps.map((s) => s.goal)
	const between = second + (third - second) / 2
	const n = ladderBadge.steps.length
	const owner = segments(present(ladderBadge, 2, between, 0, true))
	assert.equal(owner.length, n)
	assert.deepEqual(owner.slice(0, 3), [1, 1, 0.5])
	assert.ok(owner.slice(3).every((x) => x === 0))
	assert.deepEqual(segments(present(ladderBadge, 2, between, 0, false)).slice(0, 3), [1, 1, 0])
	assert.ok(segments(present(ladderBadge, n, 10 ** 9, 0, true)).every((x) => x === 1))
})
import { UNIT_ONE, amountWords } from "../../domain/badge-progress.ts"
test("every catalogue unit has its singular, so no badge reads '1 movy' or '1 fixe'", () => {
	for (const b of badges) if (b.unit) assert.ok(UNIT_ONE[b.unit], b.id + ": " + b.unit)
	assert.equal(amountWords("movies", 1), "1 movie")
	assert.equal(amountWords("fixes", 1), "1 fix")
	assert.equal(amountWords("people", 1), "1 person")
	assert.equal(amountWords("movies", 1200), "1,200 movies")
})
import { ringTone } from "../../domain/badge-progress.ts"
test("a badge before its first step has a grey ring; its colours start at step 1", () => {
	const hue: [string, string] = ["#68efd5", "#0e9282"]
	const before = ringTone(0, hue)
	assert.ok(
		![before.track, before.fill].some((c) => c.startsWith("#68efd5") || c.startsWith("#0e9282")),
	)
	assert.deepEqual(ringTone(1, hue), { track: "#0e928266", fill: "#68efd5" })
})
