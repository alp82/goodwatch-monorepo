import assert from "node:assert/strict"
import test from "node:test"
import { phonePosterSizes } from "./poster-thumbnail.ts"
import { type SizeRule, tmdbSizes } from "./tmdb-image.ts"

test("phone source keeps overlapping, compound and density rules in order", () => {
	const phone: SizeRule[] = [
		["(min-width: 800px), (orientation: portrait)", "20vw"],
		["(min-width: 479px)", "100px"],
		["(min-width: 475px)", "90px"],
		[null, "30vw"],
	]
	assert.equal(phonePosterSizes([["(min-width: 479.5px)", "150px"], ...phone]), tmdbSizes(phone))
})
