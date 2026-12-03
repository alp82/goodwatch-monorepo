import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const {
	linkRuns,
	linksWithin,
	locate,
	mainPageOf,
	overlay,
	resolveLinks,
	sentenceRanges,
	sourceOfBlock,
	sourceOfHtml,
	sourcesOfDoc,
} = await import("./text-links.ts")

const MAIN = "https://tvtropes.org/pmwiki/pmwiki.php/Main/"
const block = {
	text: 'So, The Hero and his team are cornered. Do they make a Last Stand? No. Somebody suggests they surrender to the Big Bad... and then it goes wrong, as "Film/Inception" shows.',
	links: [
		[4, 12, `${MAIN}TheHero`],
		[55, 66, `${MAIN}LastStand`],
		[111, 118, `${MAIN}BigBad`],
		[147, 162, "https://tvtropes.org/pmwiki/pmwiki.php/Film/Inception"],
	] as [number, number, string][],
}
const words = (text: string, links: readonly (readonly [number, number, ...unknown[]])[]) =>
	links.map(([a, b]) => text.slice(a, b))

test("only Main pages count as trope links, trimmed to their words", () => {
	assert.equal(mainPageOf(`${MAIN}BigBad`), "BigBad")
	assert.equal(mainPageOf("/pmwiki/pmwiki.php/Main/BigBad#x"), "BigBad")
	assert.equal(mainPageOf("/pmwiki/pmwiki.php/Film/Inception"), null)
	const source = sourceOfBlock(block)
	assert.deepEqual(
		source.links.map((l) => l[2]),
		["TheHero", "LastStand", "BigBad"],
	)
	assert.deepEqual(words(source.text, source.links), ["The Hero", "Last Stand?", "Big Bad"])
})

test("a document's paragraphs and list items are sources, headings aren't", () => {
	const sources = sourcesOfDoc([
		{ kind: "heading", text: "Examples" },
		{ kind: "p", ...block },
		{ kind: "list", items: [{ text: "One", links: [] }, { text: "Two" }] },
	])
	assert.deepEqual(
		sources.map((s) => s.text),
		[block.text, "One", "Two"],
	)
})

test("the links land in the shown text's offsets, however it was cut, tidied and curled", () => {
	const source = sourceOfBlock(block)
	const shown = "Somebody suggests they surrender to the Big Bad… and then it goes wrong, as “Film"
	const links = overlay(shown, [source])
	assert.deepEqual(words(shown, links), ["Big Bad"])
	assert.equal(links[0][2], "BigBad")
	const opening = "So, The Hero and his team   are cornered. Do they make a Last Stand?"
	assert.deepEqual(words(opening, overlay(opening, [source])), ["The Hero", "Last Stand?"])
})

test("a link the cut went through is left out, never split", () => {
	const source = sourceOfBlock(block)
	const shown = "So, The Hero and his team are cornered. Do they make a Last…"
	assert.deepEqual(words(shown, overlay(shown, [source])), ["The Hero"])
})

test("a text that doesn't read like any source gets no links", () => {
	assert.deepEqual(overlay("Something else entirely.", [sourceOfBlock(block)]), [])
})

test("locate starts at a word and goes on from where the last paragraph ended", () => {
	const source = sourceOfBlock(block)
	const first = locate("So, The Hero and his team are cornered.", source)
	assert.ok(first)
	const next = locate("Do they make a Last Stand?", source, first.end)
	assert.deepEqual(
		next?.links.map((l) => l[2]),
		["LastStand"],
	)
	assert.equal(locate("he Hero", source), null)
})

test("a write-up's anchors survive its HTML", () => {
	const html =
		'<li>Played straight: <a href="/pmwiki/pmwiki.php/Main/TheHero" class="twikilink">the hero</a> gives up &amp; <a href="/pmwiki/pmwiki.php/Film/Alien">Alien</a> shows it.</li>'
	const toText = (h: string) =>
		h
			.replace(/<[^>]*>/g, "")
			.replace(/&amp;/g, "&")
			.replace(/\s+/g, " ")
			.trim()
	const source = sourceOfHtml(html, toText)
	assert.equal(source.text, "Played straight: the hero gives up & Alien shows it.")
	assert.deepEqual(words(source.text, source.links), ["the hero"])
	assert.equal(source.links[0][2], "TheHero")
})

test("a part keeps only the links wholly inside it, in its own offsets", () => {
	const links: [number, number, string][] = [
		[0, 4, "A"],
		[6, 10, "B"],
		[12, 20, "C"],
	]
	assert.deepEqual(linksWithin(links, 5, 12), [[1, 5, "B"]])
	assert.deepEqual(linksWithin(links, 2, 30), [
		[4, 8, "B"],
		[10, 18, "C"],
	])
})

test("only links with a page of ours resolve, with that trope's color", () => {
	const pages: Record<string, { slug: string; color: string }> = {
		BigBad: { slug: "big-bad", color: "#f00" },
	}
	assert.deepEqual(
		resolveLinks(
			[
				[0, 3, "BigBad"],
				[5, 9, "Nope"],
			],
			(p) => pages[p] ?? null,
		),
		[[0, 3, "big-bad", "#f00"]],
	)
})

test("runs split a text into plain and linked parts, dropping broken links", () => {
	const runs = linkRuns("ab cd ef", [
		[3, 5, "x"],
		[4, 7, "overlaps"],
		[9, 12, "past the end"],
	])
	assert.deepEqual(
		runs.map((r) => [r.text, r.link?.[2] ?? null]),
		[
			["ab ", null],
			["cd", "x"],
			[" ef", null],
		],
	)
})

test("a sentence that would end inside a link runs on to the next", () => {
	const text = "One ends here. Two starts. Three."
	assert.deepEqual(sentenceRanges(text, ["One ends here.", "Two starts.", "Three."], []), [
		[0, 14],
		[15, 26],
		[27, 33],
	])
	assert.deepEqual(
		sentenceRanges(text, ["One ends here.", "Two starts.", "Three."], [[9, 18, "x"]]),
		[
			[0, 26],
			[27, 33],
		],
	)
})
