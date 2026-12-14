import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import { gunzipSync } from "node:zlib"
import "../../server/title-filter/test-alias.ts"

const { emPieces, markupProblems, parseMarkup } = await import("./markup.ts")
const { tropeIntro } = await import("./intro.ts")
const { tiersOf } = await import("./prose.ts")

test("links, italics, bold and spoilers become ranges of the plain text", () => {
	const m = parseMarkup(
		"A *promise* kept by [the gun](Main/ChekhovsGun), **always**. ||It fires in *act three*.||",
	)
	assert.equal(m.text, "A promise kept by the gun, always. It fires in act three.")
	assert.deepEqual(m.links, [[18, 25, "ChekhovsGun"]])
	assert.deepEqual(m.em, [
		[2, 9, "i"],
		[27, 33, "b"],
		[47, 56, "i"],
	])
	assert.deepEqual(m.spoilers, [[35, 57]])
	assert.equal(m.text.slice(35, 57), "It fires in act three.")
})

test("a spoiler may hold a whole link; a link's anchor holds no marks", () => {
	const m = parseMarkup("Mercy: ||[spare him the agony](Main/MercyKill)||.")
	assert.equal(m.text, "Mercy: spare him the agony.")
	assert.deepEqual(m.links, [[7, 26, "MercyKill"]])
	assert.deepEqual(m.spoilers, [[7, 26]])
})

test("emphasis inside a link's anchor sets the words, never shows its stars", () => {
	const m = parseMarkup(
		"Then: [Who the hell is *this* guy?](Main/SpannerInTheWorks) and [**THE END**](Main/TheEnd).",
	)
	assert.equal(m.text, "Then: Who the hell is this guy? and THE END.")
	assert.deepEqual(m.links, [
		[6, 31, "SpannerInTheWorks"],
		[36, 43, "TheEnd"],
	])
	assert.deepEqual(m.em, [
		[22, 26, "i"],
		[36, 43, "b"],
	])
	assert.deepEqual(markupProblems("A [half *mark](Main/Foo)."), [
		'paragraph 1: a stray mark in the link text "half *mark"',
	])
})

test("a mark left open stays as its characters, and the rest still reads", () => {
	const m = parseMarkup("An *open mark and a **bold** word.")
	assert.equal(m.text, "An *open mark and a bold word.")
	assert.deepEqual(m.em, [[20, 24, "b"]])
	assert.deepEqual(parseMarkup("Half ||a spoiler.").spoilers, [])
	assert.equal(parseMarkup("Half ||a spoiler.").text, "Half ||a spoiler.")
})

test("links to anything but a Main page, and other Markdown, are problems", () => {
	assert.deepEqual(markupProblems("Fine *text* with [a link](Main/Foo).\n\n||Fine too.||"), [])
	assert.deepEqual(markupProblems("An *open one."), ["paragraph 1: a mark left open"])
	assert.deepEqual(markupProblems("Ok.\n\n[a work](Film/Jaws)"), [
		"paragraph 2: markup outside the four marks",
	])
	assert.deepEqual(markupProblems("# Heading"), ["paragraph 1: markup outside the four marks"])
})

test("emphasis pieces cut a run where italics or bold start or end", () => {
	const pieces = emPieces(
		"cdefgh",
		[
			[0, 4, "i"],
			[3, 8, "b"],
		],
		2,
	)
	assert.deepEqual(
		pieces.map((p) => [p.text, p.i, p.b]),
		[
			["c", true, false],
			["d", true, true],
			["efgh", false, true],
		],
	)
})

test("our intro's opening never reaches a spoiler, so the meta description can't give one away", () => {
	const own = (text: string) => tropeIntro("", text)
	const plain = own("The first sentence says what it is. The second one adds more.\n\nMore.")
	assert.equal(plain.opening, "The first sentence says what it is. The second one adds more.")
	assert.equal(own("It starts here. ||Then it ends badly.|| After.").opening, "It starts here.")
	assert.equal(own("It starts here. Then ||it ends badly||.").opening, "It starts here.")
	assert.equal(own("It ||ends|| badly.").opening, null)
	const linked = own("A [gun](Main/ChekhovsGun) on the wall. It *fires*.")
	assert.deepEqual(linked.marks?.openingLinks, [[2, 5, "ChekhovsGun"]])
	assert.equal(linked.source, "goodwatch")
	assert.deepEqual(linked.marks?.prose[0].em, [[22, 27, "i"]])
})

test("our intro's quotes curl and its ellipses keep the marks in place", () => {
	const intro = tropeIntro("", `He said "wait"... and *then* she [left](Main/Exit).`)
	assert.equal(intro.prose[0], "He said “wait”… and then she left.")
	assert.deepEqual(intro.marks?.prose[0].em, [[20, 24, "i"]])
	assert.deepEqual(intro.marks?.prose[0].links, [[29, 33, "Exit"]])
})

test("a sentence never ends inside a spoiler, and each sentence carries its own marks", () => {
	const m = parseMarkup("One sentence here. ||Two. Three.|| Four *is* last.")
	const [p] = tiersOf(
		[m.text],
		[m.links],
		{ phone: 1000, wide: 1000 },
		{
			em: [m.em],
			spoilers: [m.spoilers],
		},
	)
	assert.deepEqual(
		p.map((s) => s.text),
		["One sentence here.", "Two. Three.", "Four is last."],
	)
	assert.deepEqual(p[1].spoilers, [[0, 11]])
	assert.deepEqual(p[2].em, [[5, 7, "i"]])
})

test("every stored intro parses cleanly", () => {
	const file = new URL("../../../server-data/trope-descriptions.json.gz", import.meta.url)
	const store = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8")) as Record<
		string,
		string
	>
	const ids = Object.keys(store)
	assert.ok(ids.length > 2000, `${ids.length} intros`)
	const bad = ids.flatMap((id) => markupProblems(store[id]).map((p) => `${id}: ${p}`))
	assert.deepEqual(bad, [])
	for (const id of ids) {
		const intro = tropeIntro("", store[id])
		assert.ok(intro.prose.length > 0, id)
		// No paragraph keeps a raw mark once parsed.
		for (const p of intro.prose)
			assert.ok(!/\|\||\*|\]\(Main\//.test(p), `${id}: ${p.slice(0, 80)}`)
		assert.ok(!intro.opening?.includes("*"), `${id}: ${intro.opening}`)
	}
})
