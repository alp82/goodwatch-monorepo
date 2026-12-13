import assert from "node:assert/strict"
import { test } from "node:test"
import { basisStep } from "./profile-taste.ts"

test("the shared title thresholds have inclusive lower bounds", () => {
	for (const [shared, step] of [
		[0, 0],
		[4, 0],
		[5, 1],
		[14, 1],
		[15, 2],
		[29, 2],
		[30, 3],
		[49, 3],
		[50, 4],
		[100, 4],
	]) {
		assert.equal(basisStep(shared), step)
	}
})
