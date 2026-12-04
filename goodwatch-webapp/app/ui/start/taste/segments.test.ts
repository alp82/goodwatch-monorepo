// The taste read shaped for the page (segments.ts).
import assert from "node:assert/strict"
import { test } from "node:test"
import type { TasteRead } from "../../../domain/taste-read.ts"
import { bandWordSize, segmentsOf, trayWordSize, wordsOf } from "./segments.ts"

type Part = string | [text: string, trait: string]
type Read = Pick<TasteRead, "traits" | "sentence">

/** A read from its sentence's parts; every trait gets a color of its own. */
const read = (...parts: Part[]): Read => {
	const said = parts.map((part) =>
		typeof part === "string" ? { text: part } : { text: part[0], trait: part[1] },
	)
	const keys = [...new Set(said.flatMap((part) => part.trait ?? []))]
	return {
		traits: keys.map((key, i) => ({
			key,
			word: key,
			label: key[0].toUpperCase() + key.slice(1),
			hue: `hsl(${i * 90} 90% 66%)`,
			family: key,
			reach: 1,
			of: 1,
			titles: [],
			said: "all",
		})),
		sentence: { text: said.map((part) => part.text).join(""), parts: said },
	}
}

const columns = (r: Read) => segmentsOf(r).map((s) => [s.pre, s.word, s.post])

test("the sentence is cut at its traits, and the noun stays with the trait before it", () => {
	const r = read(
		"You go for ",
		["dark", "dark"],
		", ",
		["funny", "funny"],
		" stories about ",
		["money and class", "money"],
		".",
	)
	assert.deepEqual(columns(r), [
		["You go for", "dark", ""],
		["", "funny", "stories"],
		["about", "money and class", ""],
	])
})

test("the small words between two traits lead the next one", () => {
	const r = read(
		"You mostly go for ",
		["macabre", "macabre"],
		", ",
		["steamy", "steamy"],
		" stories, often ",
		["fantastical", "fantastical"],
		".",
	)
	assert.deepEqual(columns(r), [
		["You mostly go for", "macabre", ""],
		["", "steamy", "stories"],
		["often", "fantastical", ""],
	])
})

test("what follows the last trait is its own", () => {
	const r = read("So far: a ", ["steamy", "steamy"], ", ", ["tongue-in-cheek", "camp"], " story.")
	assert.deepEqual(columns(r), [
		["So far: a", "steamy", ""],
		["", "tongue-in-cheek", "story"],
	])
})

test("a trait said twice has one column", () => {
	const r = read(
		"Two ",
		["dark", "dark"],
		", and again ",
		["dark", "dark"],
		" ones, one ",
		["funny", "funny"],
		".",
	)
	const segments = segmentsOf(r)
	assert.deepEqual(
		segments.map((s) => s.key),
		["dark", "funny"],
	)
	assert.equal(segments[1].pre, "and again dark ones, one")
})

test("each column carries its trait's color; a read without traits has no columns", () => {
	const r = read("You go for ", ["dark", "dark"], " stories.")
	assert.equal(segmentsOf(r)[0].ink, "hsl(0 90% 66%)")
	assert.deepEqual(segmentsOf({ traits: [], sentence: { text: "", parts: [] } }), [])
})

test("the dock's words are the sentence's own, with the short name beside them", () => {
	const r = read(
		"You go for stories about ",
		["politics", "political"],
		", ",
		["witty", "wit"],
		".",
	)
	assert.deepEqual(
		wordsOf(r).map((w) => [w.key, w.words, w.label]),
		[
			["political", "politics", "Political"],
			["wit", "witty", "Wit"],
		],
	)
	// A trait the sentence doesn't spell out is said by its name.
	const unsaid: Read = { traits: r.traits, sentence: { text: "", parts: [] } }
	assert.deepEqual(
		wordsOf(unsaid).map((w) => w.words),
		["political", "wit"],
	)
})

test("long trait words stand smaller, sooner in the narrow tray than in the band", () => {
	const of = (word: string) => segmentsOf(read("You go for ", [word, "k"], "."))
	assert.equal(bandWordSize(of("darkly funny")), "full")
	assert.equal(trayWordSize(of("darkly funny")), "mid")
	assert.equal(bandWordSize(of("people versus technology")), "small")
	assert.equal(trayWordSize(of("people versus technology")), "small")
	assert.equal(bandWordSize(of("with something to say about society")), "tiny")
	assert.equal(trayWordSize(of("witty")), "full")
})
