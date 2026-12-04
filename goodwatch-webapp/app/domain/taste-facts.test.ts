// The taste facts' pure parts (taste-facts.ts): one title's facts from its scores and what it belongs to, and
// which refs a request names.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../server/title-filter/test-alias.ts"

const { MAX_TASTE_FACTS, tasteFactOf, tasteFactRefs } = await import("./taste-facts.ts")

test("scores stay as they are; each stands from the average in standard deviations; a missing score says nothing", () => {
	const fact = tasteFactOf({
		scores: [9, 5, 255, 2],
		missing: 255,
		mean: [5, 5, 5, 4],
		sd: [2, 2, 2, 1.5],
		moods: [],
		themes: [],
		styles: [],
		genres: [],
		origin: null,
	})
	assert.deepEqual(fact.raw, [9, 5, -1, 2])
	assert.deepEqual(fact.z, [2, 0, 0, -1.33])
	assert.deepEqual(fact.tags, [])
})

test("a spread of zero never divides", () => {
	const fact = tasteFactOf({
		scores: [7],
		missing: 255,
		mean: [5],
		sd: [0],
		moods: [],
		themes: [],
		styles: [],
		genres: [],
		origin: "",
	})
	assert.deepEqual(fact.z, [2])
})

test("tags are spelled as a roll's id spells them, the country as its code", () => {
	const fact = tasteFactOf({
		scores: [],
		missing: 255,
		mean: [],
		sd: [],
		moods: ["feelgood", "funny", "not-a-mood"],
		themes: ["Growing up", "The mind"],
		styles: ["Slow-burn", "Animated"],
		genres: ["Science Fiction", "Sci-Fi & Fantasy", "Comedy"],
		origin: "JP",
	})
	assert.deepEqual(fact.tags, [
		"mood-cozy",
		"mood-funny",
		"theme-growing-up",
		"theme-the-mind",
		"style-slow-burn",
		"style-animated",
		"genre-science-fiction",
		"genre-sci-fi-fantasy",
		"genre-comedy",
		"country-jp",
	])
})

test("a request names title refs, each once, bounded; anything else is left out", () => {
	assert.deepEqual(tasteFactRefs("movie:603, show:1396,movie:603,film:1,movie:0,,movie:abc"), [
		"movie:603",
		"show:1396",
	])
	assert.deepEqual(tasteFactRefs(null), [])
	assert.deepEqual(tasteFactRefs(""), [])
	const many = Array.from({ length: 1000 }, (_, i) => `movie:${i + 1}`).join(",")
	assert.equal(tasteFactRefs(many).length, MAX_TASTE_FACTS)
})
