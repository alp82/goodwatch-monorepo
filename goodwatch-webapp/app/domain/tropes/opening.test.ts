import assert from "node:assert/strict"
import { test } from "node:test"
import { openingOf, sentencesOf } from "./opening.ts"

test("a sentence that ends in a quote keeps its start", () => {
	const p =
		'They hail a taxi and say "Follow that car!". The driver obeys without question. This is an alternative.'
	assert.deepEqual(sentencesOf(p), [
		'They hail a taxi and say "Follow that car!".',
		"The driver obeys without question.",
		"This is an alternative.",
	])
	assert.equal(openingOf(p), p)
})

test("abbreviations and marks inside a sentence end nothing", () => {
	for (const p of [
		"Someone loses their gun, sword, club, etc., by accident. Then they run.",
		"It is The Western IN CANADA!, with a few differences. It snows.",
		"Many characters of a genre (e.g. The Avengers) meet. They fight.",
	])
		assert.equal(sentencesOf(p).length, 2, p)
})

test("stays short, drops a cut-off sentence and a leading ellipsis", () => {
	const long = `First sentence here. ${"Second one goes on ".repeat(20)}. Third.`
	assert.equal(openingOf(long), "First sentence here.")
	assert.equal(openingOf("Whole. Cut off mid", true), "Whole.")
	assert.equal(openingOf("...although you may age."), "Although you may age.")
})
