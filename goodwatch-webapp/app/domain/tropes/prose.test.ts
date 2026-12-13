import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { curly, proseOf, tiersOf } = await import("./prose.ts")

test("quotes curl and three dots become an ellipsis", () => {
	assert.equal(curly(`He said "don't" ... 'fine'.`), "He said “don’t” … ‘fine’.")
})

test("the prose starts after boilerplate and stops at housekeeping", () => {
	const description = [
		"This page is about something.",
		`A hero gives up, and the villain doesn't keep the deal. ${"It goes badly for everyone. ".repeat(3)}`,
		"The second paragraph says why villains do this, at some length, with an example or two.",
		"Compare Stupid Surrender, Gave Up Too Soon.",
		"Never reached.",
	].join("\n\n")
	const prose = proseOf(description)
	assert.equal(prose.length, 2)
	assert.ok(prose[0].startsWith("A hero gives up, and the villain doesn’t keep the deal."))
	assert.ok(!prose.join(" ").includes("Compare"))
})

test("a long first paragraph is cut at a sentence end", () => {
	const prose = proseOf(`${"A sentence of some length that keeps going on. ".repeat(60)}`)
	assert.equal(prose.length, 1)
	assert.ok(prose[0].length <= 1500)
	assert.ok(prose[0].endsWith("."))
})

test("tiers: the first sentences show, the rest waits behind Read more", () => {
	const p =
		`${"Short first sentence here. ".repeat(4)}${"A later sentence that needs room to say what it says. ".repeat(12)}`.trim()
	const tiers = tiersOf([p], [[]], { phone: 100, wide: 300 }).flat()
	assert.equal(tiers[0].tier, 0)
	assert.ok(tiers.some((s) => s.tier === 1))
	assert.equal(tiers.at(-1)?.tier, 2)
	// Tiers only rise along the text.
	for (let i = 1; i < tiers.length; i++) assert.ok(tiers[i].tier >= tiers[i - 1].tier)
})

test("tiers never cut inside a link and carry each sentence's links in its offsets", () => {
	const p = "First one. Second one has a link. Third one."
	const link: [number, number, string, string] = [6, 17, "x", "#fff"]
	const tiers = tiersOf([p], [[link]], { phone: 10, wide: 10 }).flat()
	assert.equal(tiers[0].text, "First one. Second one has a link.")
	assert.deepEqual(tiers[0].links, [link])
})

const { tropeIntro, showsTvTropesProse } = await import("./intro.ts")
const copied = "An opening long enough to show on both the full trope page and the short page."

test("both the full prose and the short opening exclude copied intros", () => {
	const intro = tropeIntro(copied)
	assert.deepEqual(intro.prose, [copied])
	assert.equal(intro.opening, copied)
	for (const layout of ["full", "short"] as const) {
		assert.equal(showsTvTropesProse(intro, layout), true)
		assert.equal(showsTvTropesProse(tropeIntro(copied, "  "), layout), true)
		assert.equal(showsTvTropesProse(tropeIntro("Too short."), layout), false)
	}
})

test("only text actually shown on this layout counts", () => {
	const intro = tropeIntro("This page " + "x".repeat(950) + "\n\n" + copied)
	assert.equal(showsTvTropesProse(intro, "short"), false)
	assert.equal(showsTvTropesProse(intro, "full"), true)
})

test("an original description replaces both copied versions and restores eligibility", () => {
	const intro = tropeIntro(copied, "Our first line.\n\nAnother paragraph.")
	assert.equal(intro.opening, "Our first line.")
	assert.deepEqual(intro.prose, ["Our first line.", "Another paragraph."])
	assert.equal(showsTvTropesProse(intro, "short"), false)
	assert.equal(showsTvTropesProse(intro, "full"), false)
})
