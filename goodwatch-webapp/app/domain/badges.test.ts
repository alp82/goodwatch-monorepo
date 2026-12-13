// The badge catalogue as the app reads it (badge spec, catalogue.json).
import test from "node:test"
import assert from "node:assert/strict"
import catalogue from "./badge-catalogue.json" with { type: "json" }
import { RARITIES, badges, ladder } from "./badges.ts"

test("the catalogue's tiers are the five rarities, rarest last", () => {
	assert.deepEqual(catalogue.tiers, [...RARITIES])
})

test("every step of every badge has one of the five rarities", () => {
	for (const badge of badges)
		for (const step of ladder(badge, 12)) assert.ok(RARITIES.includes(step.rarity), badge.id)
	const numbered = catalogue.badges.flatMap((b) =>
		b.steps.filter((s) => typeof s.step === "number"),
	)
	assert.equal(
		badges.reduce((n, b) => n + b.steps.length, 0),
		numbered.length,
	)
})
