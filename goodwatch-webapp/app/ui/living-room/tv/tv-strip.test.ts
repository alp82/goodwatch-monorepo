import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { scoreLabels } from "../../../utils/ratings.ts"
import { EMPTY_CONTEXT, STRIP_SCORES, tvItems } from "./tv-machine.ts"
import { scoreWords, stripFocus, stripSays } from "./tv-strip.ts"

describe("the rating strip's focus", () => {
	it("is the exact score the focus is on", () => {
		assert.deepEqual(
			STRIP_SCORES.map((score) => stripFocus(`score:${score}`)),
			[1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
		)
	})

	it("is nowhere on the strip for any other key, a level of the old strip included", () => {
		for (const item of [
			"skip",
			"bar:back",
			"bar:menu",
			"watch",
			"level:7",
			"score:0",
			"score:11",
			"score:7.5",
			"score:x",
			"",
		])
			assert.equal(stripFocus(item), null, item)
	})

	it("knows every key the machine lists for the strip, and the strip is the ten scores alone", () => {
		const desktop = { ...EMPTY_CONTEXT, titles: ["movie-1"] }
		const items = tvItems({ name: "quiz" }, desktop)
		assert.ok(!items.some((item) => item.startsWith("level:")))
		const strip = items.filter((item) => item.startsWith("score:"))
		assert.deepEqual(
			strip,
			STRIP_SCORES.map((score) => `score:${score}`),
		)
		for (const item of strip) assert.ok(stripFocus(item), item)
	})
})

describe("what the strip says", () => {
	it("on a score: the score and its name", () => {
		assert.equal(stripSays("score:8"), "8 · Great")
		for (const score of STRIP_SCORES)
			assert.equal(stripSays(`score:${score}`), `${score} · ${scoreLabels[score]}`)
		assert.equal(scoreWords(10), "10 · Masterpiece")
	})

	it("nothing while the focus is elsewhere", () => {
		assert.equal(stripSays("skip"), null)
		assert.equal(stripSays("bar:back"), null)
		assert.equal(stripSays("level:7"), null)
	})
})
