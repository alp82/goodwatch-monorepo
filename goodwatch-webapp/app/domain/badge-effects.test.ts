import test from "node:test"
import assert from "node:assert/strict"
import {
	EFFECTS,
	SHEETS,
	effectLayers,
	effectMode,
	effectRarity,
	ramp,
	recolour,
	sourceRamp,
} from "./badge-effects.ts"
import { badges, ladder } from "./badges.ts"

test("every rarity has the owner's picked effect (Q61-Q66)", () => {
	const sheets = (rarity: string) => EFFECTS[rarity].map((l) => l.sheet)
	assert.deepEqual(sheets("Common"), ["common-collect-burst"])
	assert.deepEqual(sheets("Uncommon"), ["uncommon-mana-burst"])
	assert.deepEqual(sheets("Rare"), ["rare-sunburst"])
	assert.deepEqual(sheets("Epic"), [
		"epic-holy-pillar",
		"epic-magic-circle-cast",
		"epic-rarity-beam",
	])
	assert.deepEqual(sheets("Legendary"), [
		"legendary-sunburst",
		"legendary-collect-burst",
		"legendary-confetti",
	])
	for (const layers of Object.values(EFFECTS))
		for (const layer of layers) assert.ok(SHEETS[layer.sheet], layer.sheet)
})

test("the mana burst is centred on its flash point, not the frame's middle", () => {
	const [mana] = EFFECTS.Uncommon
	assert.deepEqual(mana.point, [104, 94])
})

test("Epic hits harder than Rare, and Legendary has confetti on top", () => {
	assert.ok(EFFECTS.Epic.length > EFFECTS.Rare.length)
	const confetti = EFFECTS.Legendary.find((l) => l.sheet === "legendary-confetti")
	assert.equal(confetti?.front, true)
})

test("the Badges page plays the spec's pixel sizes; the banner plays every layer at 1x", () => {
	const page = (rarity: string) => effectLayers(rarity, "page").map((l) => l.scale)
	assert.deepEqual(page("Common"), [1])
	assert.deepEqual(page("Rare"), [2])
	assert.deepEqual(page("Epic"), [1, 1, 2])
	assert.deepEqual(page("Legendary"), [3, 2, 2])
	for (const rarity of Object.keys(EFFECTS))
		assert.ok(effectLayers(rarity, "banner").every((l) => l.scale === 1))
	assert.deepEqual(effectLayers("Mythic", "page"), [])
	assert.deepEqual(effectLayers(undefined, "page"), [])
})

test("an effect loops only while a New step is open or its banner shows, and stands still under reduced motion", () => {
	assert.equal(effectMode({ fresh: true, shown: true, reducedMotion: false }), "loop")
	assert.equal(effectMode({ fresh: true, shown: true, reducedMotion: true }), "still")
	assert.equal(effectMode({ fresh: false, shown: true, reducedMotion: false }), "none")
	assert.equal(effectMode({ fresh: true, shown: false, reducedMotion: false }), "none")
	// Reduced motion isn't known until the page runs: nothing plays before then.
	assert.equal(effectMode({ fresh: true, shown: true, reducedMotion: undefined }), "none")
})

test("the effect follows the rarity of the latest step reached", () => {
	const card = {
		step: 2,
		steps: [
			{ goal: 10, rarity: "Common" },
			{ goal: 50, rarity: "Uncommon" },
			{ goal: 100, rarity: "Rare" },
		],
	}
	assert.equal(effectRarity(card), "Uncommon")
	assert.equal(effectRarity({ ...card, step: 0 }), undefined)
})

test("Thanks for being here climbs a tier every two years, so its effect changes with the year", () => {
	const still = badges.find((b) => b.id === "time-still-here")
	assert.ok(still)
	const year = (n: number) => effectRarity({ step: n, steps: ladder(still, n) })
	assert.equal(year(1), "Common")
	assert.equal(year(2), "Uncommon")
	assert.equal(year(4), "Rare")
	assert.equal(year(6), "Epic")
	assert.equal(year(8), "Legendary")
	assert.equal(year(12), "Legendary")
})

test("a badge's ramp runs from ink-shaded deep to white, like the bake's palette", () => {
	const [shade, deep, between, light, white] = ramp("#ffffff", "#000000")
	assert.deepEqual(deep, [0, 0, 0])
	assert.deepEqual(between, [128, 128, 128])
	assert.deepEqual(light, [255, 255, 255])
	assert.deepEqual(white, [255, 255, 255])
	// Deep shaded towards the site's ink (#0b0f19).
	assert.deepEqual(shade, [6, 8, 14])
})

test("recolouring maps the baked ramp onto the badge's ramp and keeps alpha", () => {
	const from = sourceRamp("rare-sunburst")
	const to = ramp("#68efd5", "#0e9282")
	// Pixels stored as the bake wrote them: colour scaled by alpha.
	const px = (rgb: number[], a: number) => [...rgb.map((c) => Math.round((c * a) / 255)), a]
	const data = new Uint8ClampedArray([
		...px(from[1], 255),
		...px(from[3], 255),
		...px(from[3], 128),
		...px([255, 255, 255], 255),
		0,
		0,
		0,
		0,
	])
	recolour(data, from, to)
	const at = (i: number) => [...data.slice(i * 4, i * 4 + 4)]
	assert.deepEqual(at(0), [...to[1], 255])
	assert.deepEqual(at(1), [...to[3], 255])
	const half = at(2)
	assert.equal(half[3], 128)
	for (const [i, c] of to[3].entries()) assert.ok(Math.abs(half[i] - (c * 128) / 255) <= 2)
	assert.deepEqual(at(3), [255, 255, 255, 255])
	assert.deepEqual(at(4), [0, 0, 0, 0])
})
