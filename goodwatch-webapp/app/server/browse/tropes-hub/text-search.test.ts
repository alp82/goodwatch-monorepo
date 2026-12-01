import assert from "node:assert/strict"
import { test } from "node:test"
import "../../title-filter/test-alias.ts"

const { TextSearch, edits } = await import("./text-search.ts")

const DOCS = [
	["Chekhov's Gun", "Shown early, fired late."],
	["Chekhov's Gunman", "The face in the background turns out to matter."],
	["MacGuffin", "Everyone wants it. What it is hardly matters."],
	["Red Herring", "The clue that points the wrong way."],
	["Evil Twin", "Same face. A much meaner person behind it."],
	["Nemesis Weapon", "The hero's signature weapon has an evil twin."],
	["The Wall of Sound", "One wall, a gun, and nothing else."],
].map(([label, line]) => ({ label, line, say: "" }))
const search = await TextSearch.of(DOCS)
const even = new Float32Array(DOCS.length)
const find = (q: string, prior: ArrayLike<number> = even) => {
	const answer = search.search(q, { prior })
	return { ...answer, names: answer.hits.map((h) => DOCS[h.i].label) }
}

test("finds names as typed, joined, misspelled and started", () => {
	for (const [q, name] of [
		["evil twin", "Evil Twin"],
		["chekovs gun", "Chekhov's Gun"],
		["mcguffin", "MacGuffin"],
		["mac guffin", "MacGuffin"],
		["redherring", "Red Herring"],
		["chekovsgun", "Chekhov's Gun"],
		["nemes", "Nemesis Weapon"],
		["gun on the wall", "The Wall of Sound"],
		["évil TWIN!", "Evil Twin"],
	])
		assert.equal(find(q).names[0], name, q)
})

test("a name counts more than a one-liner", () => {
	assert.deepEqual(find("evil twin").names, ["Evil Twin", "Nemesis Weapon"])
})

test("says what a typo was read as", () => {
	assert.equal(find("chekovs gun ").meant, "chekhovs gun")
	assert.equal(find("evil twin").meant, null)
})

test("with no entry that has every word, the closest come, and it says so", () => {
	const answer = find("evil herring")
	assert.equal(answer.loose, true)
	assert.ok(answer.names.includes("Red Herring"))
	assert.deepEqual(find("qqqzzz xxyy").names, [])
	assert.deepEqual(find("  ").names, [])
})

test("a better-known entry wins a tie, and only allowed ones are found", () => {
	const prior = new Float32Array(DOCS.length)
	prior[1] = 8
	assert.equal(find("chekhovs", prior).names[0], "Chekhov's Gunman")
	assert.deepEqual(
		search.search("chekhovs", { prior: even, allow: (i) => i !== 0 }).hits.map((h) => h.i),
		[1],
	)
})

test("edits counts inserts, deletes, replacements and swaps", () => {
	assert.equal(edits("chekov", "chekhov", 2), 1)
	assert.equal(edits("teh", "the", 2), 1)
	assert.equal(edits("cat", "dog", 2), 3)
	assert.equal(edits("cheko", "chekhovs", 1, true), 1)
})
