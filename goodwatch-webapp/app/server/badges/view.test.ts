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
