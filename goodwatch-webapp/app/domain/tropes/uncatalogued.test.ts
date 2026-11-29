import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const {
	tropeDirectory,
	uncataloguedIndexable,
	entryCount,
	isTropeSlug,
	tropeProfile,
	writtenTropes,
	TV_TROPES_MAIN,
} = await import("./uncatalogued.ts")
const { tropePath } = await import("./destination.ts")

const M = TV_TROPES_MAIN

test("the directory maps each uncatalogued Main trope's slug to its counts per kind", () => {
	const dir = tropeDirectory([
		{ url: `${M}SchmuckBait`, media_type: "movie", n: 600 },
		{ url: `${M}SchmuckBait`, media_type: "show", n: 97 },
		{ url: `${M}SurvivorshipBias`, media_type: "movie", n: 3 },
		{ url: `${M}SchmuckBait`, media_type: "episode", n: 50 },
	])
	assert.deepEqual(dir.get("schmuck-bait"), {
		id: "SchmuckBait",
		url: `${M}SchmuckBait`,
		movie: 600,
		show: 97,
	})
	assert.equal(dir.get("survivorship-bias")?.movie, 3)
	assert.equal(entryCount(dir.get("schmuck-bait")!, "all"), 697)
})

test("catalogued tropes, other namespaces and odd ids stay out", () => {
	const dir = tropeDirectory([
		{ url: `${M}ChekhovsGun`, media_type: "movie", n: 900 },
		{ url: "https://tvtropes.org/pmwiki/pmwiki.php/Film/FightClub", media_type: "movie", n: 1 },
		{ url: `${M}Odd_Id`, media_type: "movie", n: 5 },
	])
	assert.equal(dir.size, 0)
})

test("ids that differ only in case share a slug; the one more titles carry wins", () => {
	const dir = tropeDirectory([
		{ url: `${M}SchmuckBait`, media_type: "movie", n: 400 },
		{ url: `${M}SCHMUCKBait`, media_type: "movie", n: 2 },
	])
	assert.equal(dir.get("schmuck-bait")?.id, "SchmuckBait")
})

test("uncatalogued pages are indexed from 250 titles of the kind, never under /all", () => {
	assert.equal(uncataloguedIndexable("movie", 250), true)
	assert.equal(uncataloguedIndexable("movie", 249), false)
	assert.equal(uncataloguedIndexable("show", 5000), true)
	assert.equal(uncataloguedIndexable("all", 5000), false)
})

test("slugs and the default profile", () => {
	assert.equal(isTropeSlug("schmuck-bait"), true)
	assert.equal(isTropeSlug("Schmuck-Bait"), false)
	assert.equal(isTropeSlug("../x"), false)
	assert.deepEqual(tropeProfile({ url: `${M}SchmuckBait` }), {
		label: "Schmuck Bait",
		line: null,
		say: "with Schmuck Bait",
		group: null,
		spoilersOff: true,
	})
})

test("written tropes get a slug, a known group and the spoiler rule; catalogued ones stay out", () => {
	const all = writtenTropes({
		BerserkButton: [
			"Berserk Button",
			"Say it and they snap.",
			"with a berserk button",
			"heroes",
			false,
		],
		TheMole: ["The Mole", "One of them reports back.", "with a mole", "nope", true],
		Cliffhanger: ["Cliffhanger", "You'll have to wait.", "with cliffhangers", "endings", false],
		ChekhovsGun: ["x", "y", "with z", null, false],
	})
	assert.deepEqual(
		all.map((t) => [t.slug, t.group, t.spoilersOff]),
		[
			["berserk-button", "heroes", false],
			["the-mole", null, true],
			["cliffhanger", "endings", true],
		],
	)
	assert.deepEqual(tropeProfile({ url: `${M}BerserkButton` }, all[0]), {
		label: "Berserk Button",
		line: "Say it and they snap.",
		say: "with a berserk button",
		group: "heroes",
		spoilersOff: true,
		crude: undefined,
	})
	const [rude] = writtenTropes({ RichBitch: ["Rich Bitch", "L.", "with x", null, false, true] })
	assert.equal(rude.crude, true)
})

test("tropePath sends every Main trope to its Browse page", () => {
	assert.equal(tropePath(`${M}ChekhovsGun`, "movie"), "/movies/tropes/chekhovs-gun")
	assert.equal(tropePath(`${M}SchmuckBait`, "movie"), "/movies/tropes/schmuck-bait")
	assert.equal(tropePath(`${M}SchmuckBait`, "show"), "/shows/tropes/schmuck-bait")
	assert.match(tropePath(`${M}Odd_Id`, "movie"), /^\/discover\?/)
	assert.equal(tropePath("https://example.com/x"), "/discover")
})
