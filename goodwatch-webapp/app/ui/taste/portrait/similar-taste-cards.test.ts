import assert from "node:assert/strict"
import { test } from "node:test"
import { similarTasteCards } from "./similar-taste-cards.ts"

test("Find members keeps the live order, shows only card tiers and stops at six", () => {
	const ranked = Array.from({ length: 7 }, (_, i) => ({
		handle: "person" + i,
		tier: "Like-minded" as const,
	}))
	assert.deepEqual(similarTasteCards(ranked), ranked.slice(0, 6))
	const first = { handle: "first", tier: "Taste twins" as const }
	const last = { handle: "last", tier: "Common ground" as const }
	assert.deepEqual(
		similarTasteCards([
			first,
			last,
			{ handle: "low", tier: "Some overlap" },
			{ handle: "other", tier: "Different worlds" },
		]),
		[first, last],
	)
})
