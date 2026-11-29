import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { CRUDE_TROPES, crudeRanges, isCrudeTrope, withoutCrudeNames } = await import("./crude.ts")
const { TROPES } = await import("./catalog.ts")

const covered = (text: string) => crudeRanges(text).map(([a, b]) => text.slice(a, b))

test("a trope is crude by its page, whatever names the page", () => {
	for (const of of [
		"RichBitch",
		"richbitch",
		"rich-bitch",
		"Rich Bitch",
		"Rich Bitches",
		"label:Rich Bitch",
		"https://tvtropes.org/pmwiki/pmwiki.php/Main/RichBitch",
		"http://www.tvtropes.org/pmwiki/pmwiki.php/Main/Richbitch?from=x#y",
		"https://tvtropes.org/pmwiki/pmwiki.php/RichBitch/Film",
		"Asshole Victims",
		"Immodest Orgasm",
		"lol69",
		"Daughter of a Whore",
	])
		assert.equal(isCrudeTrope(of), true, of)
})

test("other tropes, other pages and bastards aren't covered", () => {
	for (const of of [
		"ChekhovsGun",
		"Alpha",
		"BoobyTrap",
		"OpportunisticBastard",
		"BalkanBastard",
		"HeroicBastard",
		"https://tvtropes.org/pmwiki/pmwiki.php/VideoGame/BallsOfSteel",
		"https://tvtropes.org/pmwiki/pmwiki.php/Main/BigBad",
		"",
	])
		assert.equal(isCrudeTrope(of), false, of)
	assert.equal(
		CRUDE_TROPES.some((id) => /bastard/i.test(id)),
		false,
	)
	assert.deepEqual(
		TROPES.filter((t) => isCrudeTrope(t.id)).map((t) => t.id),
		["AssholeVictim"],
	)
	assert.deepEqual(
		TROPES.filter((t) => isCrudeTrope(t.slug) || isCrudeTrope(t.label)).map((t) => t.id),
		["AssholeVictim"],
	)
})

test("every crude trope is found under its address segment and its name", async () => {
	const { tropeSlugOf } = await import("./catalog.ts")
	const { tropeLabel } = await import("../trope-filter.ts")
	assert.equal(new Set(CRUDE_TROPES).size, 133)
	for (const id of CRUDE_TROPES) {
		assert.equal(isCrudeTrope(tropeSlugOf(id)), true, id)
		const name = tropeLabel(id)
		assert.equal(isCrudeTrope(name), true, name)
		assert.equal(covered(name).length, 1, name)
	}
})

test("every crude trope is found in a text by the name its page shows", async () => {
	const { readFileSync } = await import("node:fs")
	const { gunzipSync } = await import("node:zlib")
	const file = new URL("../../../server-data/trope-profiles.json.gz", import.meta.url)
	const profiles = JSON.parse(gunzipSync(readFileSync(file)).toString()) as Record<string, string[]>
	for (const id of CRUDE_TROPES) {
		const label = id === "AssholeVictim" ? "Asshole Victim" : profiles[id][0]
		assert.equal(covered(`Often the ${label}, again`).length, 1, label)
		assert.equal(isCrudeTrope(label), true, label)
	}
})

test("a text's crude names are found whatever their case, plural, apostrophe or punctuation", () => {
	assert.deepEqual(covered("The Rich Bitch meets two rich bitches."), [
		"Rich Bitch",
		"rich bitches",
	])
	assert.deepEqual(covered("A Bitch in Sheep's Clothing, or Bitch in Sheep’s Clothing"), [
		"Bitch in Sheep's Clothing",
		"Bitch in Sheep’s Clothing",
	])
	assert.deepEqual(covered("I Have Boobs, You Must Obey!"), ["I Have Boobs, You Must Obey"])
	assert.deepEqual(covered("LOL, 69"), ["LOL, 69"])
	assert.deepEqual(covered("The Son of a Whore"), ["Son of a Whore"])
	assert.deepEqual(covered("Lovable Alpha Bitch, Big Bad, Beta Bitch"), [
		"Lovable Alpha Bitch",
		"Beta Bitch",
	])
	assert.deepEqual(covered("Booby Trap, Mammyish, Opportunistic Bastard"), [])
})

test("a label leaves the name out", () => {
	assert.equal(withoutCrudeNames("Remove Rich Bitch"), "Remove a covered name")
	assert.equal(withoutCrudeNames("Remove Big Bad"), "Remove Big Bad")
})

test("ranges merge in order without overlaps", async () => {
	const { mergeRanges } = await import("./ranges.ts")
	assert.deepEqual(
		mergeRanges(
			[[5, 9]],
			[
				[0, 2],
				[8, 12],
			],
		),
		[
			[0, 2],
			[5, 12],
		],
	)
})
