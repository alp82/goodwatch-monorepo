import { test } from "node:test"
import assert from "node:assert/strict"
import { badges } from "../../domain/badges.ts"
import { RECAP_VERSION } from "../recap/model.ts"
import { readAchievements } from "./achievements.ts"

test("owner progress includes exact New steps without acknowledging them or revealing locked secrets", async () => {
	const b = badges.find((b) => !b.secret && b.steps.length > 1)!
	const read = async (sql: string, args: string[]) => {
		assert.match(sql, /^SELECT .* WHERE user_id=\?/)
		assert.deepEqual(args, ["owner"])
		return sql.includes("user_badge_step")
			? [{ badge: b.id, step: 2 }]
			: [{ badge: b.id, have: 12, step: 2 }]
	}
	const result = await readAchievements(read, "owner", "get_badges", {})
	assert.ok(result.items)
	assert.deepEqual(result.new_steps, [{ badge: b.id, name: b.name, step: 2 }])
	assert.equal(result.items[0].have, 12)
	assert.equal(result.items[0].steps[1].goal, b.steps[1].goal)
	assert.ok(!JSON.stringify(result).includes(badges.find((b) => b.secret)!.id))
})
test("closed years never hit storage; missing, wrong year or version never rebuild, saved data stays private", async () => {
	let calls = 0
	const recap = {
		v: RECAP_VERSION,
		year: 2026,
		short: true,
		scored: 4,
		top5: [],
		people: { kind: "twin", userId: "private" },
	}
	const read = async (sql: string, args: string[]) => {
		calls++
		assert.match(sql, /^SELECT value FROM doc.user_setting WHERE user_id=\? AND key=\?/)
		assert.deepEqual(args, ["owner", "recap:2026"])
		return [{ value: JSON.stringify(recap) }]
	}
	const open = Date.UTC(2027, 0, 1)
	const run = (now: number) => readAchievements(read, "owner", "get_recap", { year: 2026 }, now)
	assert.equal((await run(open - 1)).status, "closed")
	assert.equal(calls, 0)
	const result = await run(open)
	assert.ok(result.cards)
	assert.ok(result.cards[0].kind === "titles")
	assert.equal(result.cards[0].scored, 4)
	assert.ok(!JSON.stringify(result).includes("private"))
	recap.year = 2025
	assert.equal((await run(open)).status, "not_saved")
	assert.equal(
		(await readAchievements(async () => [], "owner", "get_recap", { year: 2026 }, open)).status,
		"not_saved",
	)
})
