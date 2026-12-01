import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { HUB_GROUPS, countWords, distinctFeels, letterOf, sortName } = await import("./hub.ts")
const { coversTitles, isCovered, mayOpenTitle } = await import("./covered.ts")
const { hubListIndexable, hubListPath, parseHubList, parseListAt } =
	await import("./hub-address.ts")
const { tellingScore } = await import("./telling.ts")
const { explainedOpening } = await import("./explains.ts")

test("twelve groups, how it ends last", () => {
	assert.equal(HUB_GROUPS.length, 12)
	assert.equal(HUB_GROUPS.at(-1)?.id, "endings")
	assert.equal(new Set(HUB_GROUPS.map((g) => g.id)).size, 12)
})

test("names file without article, quotes and accents", () => {
	assert.equal(sortName("The Reveal"), "reveal")
	assert.equal(letterOf("The Reveal"), "R")
	assert.equal(letterOf('"The Reason You Suck" Speech'), "R")
	assert.equal(letterOf("Élan Vital"), "E")
	assert.equal(letterOf("2 + Torture = 5"), "#")
	assert.equal(letterOf("Anyone Can Die"), "A")
})

test("small counts are words", () => {
	const many = (n: number) => `${n}+`
	assert.deepEqual(
		[0, 1, 9, 10].map((n) => countWords(n, many)),
		["no", "one", "nine", "10+"],
	)
})

test("of two feel words with the same adjective the first stays", () => {
	const words = (...list: string[]) =>
		distinctFeels(list.map((word) => ({ word }))).map((w) => w.word)
	assert.deepEqual(words("situationally funny", "hopeful", "physically funny"), [
		"situationally funny",
		"hopeful",
	])
	assert.deepEqual(words("war-focused", "crime-focused"), ["war-focused", "crime-focused"])
})

test("endings are covered while browsing, what tells the plot beside a title's name", () => {
	const t = (group: string | null, ends?: true) => ({ group, ends }) as never
	assert.equal(isCovered(t("endings"), "browse"), true)
	assert.equal(isCovered(t("machinery"), "browse"), false)
	assert.equal(isCovered(t("fright", true), "browse"), false)
	for (const group of ["machinery", "karma", "endings"])
		assert.equal(isCovered(t(group), "title"), true, group)
	assert.equal(isCovered(t("fright", true), "title"), true)
	assert.equal(isCovered(t(null, true), "title"), true)
	assert.equal(isCovered(t("comedy"), "title"), false)
	assert.equal(isCovered(t(null), "title"), false)
	// What was searched for is what the person typed; its titles are the spoiler.
	assert.equal(isCovered(t("endings", true), "search"), false)
	assert.equal(coversTitles(t("endings", true)), true)
	assert.equal(coversTitles(t("comedy")), false)
})

test("a title opens on its people, jokes, action and style, never on an ending", () => {
	const t = (group: string | null, ends?: true) => ({ group, ends }) as never
	for (const group of [
		"heroes",
		"villains",
		"comedy",
		"action",
		"winks",
		"family",
		"romance",
		"fright",
	])
		assert.equal(mayOpenTitle(t(group)), true, group)
	for (const group of ["machinery", "karma", "endings", null])
		assert.equal(mayOpenTitle(t(group)), false, String(group))
	assert.equal(mayOpenTitle(t("fright", true)), false)
	// Nothing a title opens on is covered beside its name.
	for (const g of HUB_GROUPS)
		if (mayOpenTitle(t(g.id))) assert.equal(isCovered(t(g.id), "title"), false, g.id)
})

test("a rare trope with much written about it tells more than a common one", () => {
	const score = (length: number, titles: number | null) => tellingScore({ length, titles })
	assert.ok(score(900, 40) > score(900, 4000))
	assert.ok(score(900, 40) > score(200, 40))
	assert.equal(score(300, 1), score(300, 3))
	assert.equal(score(900, 30_000), 0)
	// A sprawling list of examples isn't more telling than a long write-up.
	assert.equal(score(1600, 40), score(9000, 40))
	assert.ok(score(500, null) > 0)
})

test("list addresses", () => {
	assert.equal(hubListPath("movie", { group: "villains" }), "/movies/tropes/groups/villains")
	assert.equal(hubListPath("all", { group: "none" }), "/all/tropes/groups/odds-and-ends")
	assert.equal(hubListPath("show", { letter: "B" }), "/shows/tropes/letters/b")
	assert.equal(hubListPath("show", { letter: "#" }, 48), "/shows/tropes/letters/0-9?at=48")
	assert.equal(hubListPath("show", { letter: "A" }, 16), "/shows/tropes/letters/a")
	assert.deepEqual(parseHubList(["groups", "odds-and-ends"]), { group: "none" })
	assert.deepEqual(parseHubList(["letters", "0-9"]), { letter: "#" })
	assert.deepEqual(parseHubList(["letters", "q"]), { letter: "Q" })
	for (const segs of [
		["groups"],
		["groups", "none"],
		["groups", "constructor"],
		["letters", "Q"],
		["letters", "aa"],
		["letters", "#"],
		["letters", ""],
		["chekhovs-gun", "1990s"],
		["groups", "villains", "x"],
	])
		assert.equal(parseHubList(segs), null, segs.join("/"))
	assert.deepEqual(["48", "50", "-1", "x", null].map(parseListAt), [48, 48, 0, 0, 0])
})

test("every list address parses back", () => {
	for (const g of HUB_GROUPS) {
		const segs = hubListPath("movie", { group: g.id }).split("/").slice(3)
		assert.deepEqual(parseHubList(segs), { group: g.id })
	}
})

test("named groups with enough tropes are indexed, for movies and shows only", () => {
	assert.equal(hubListIndexable("movie", { group: "villains" }, 24), true)
	assert.equal(hubListIndexable("show", { group: "villains" }, 23), false)
	assert.equal(hubListIndexable("all", { group: "villains" }, 999), false)
	assert.equal(hubListIndexable("movie", { group: "none" }, 999), false)
	assert.equal(hubListIndexable("movie", { letter: "A" }, 999), false)
})

test("an opening explains when it defines", () => {
	const definition = "A character who seems unimportant and turns out to matter a great deal."
	assert.equal(explainedOpening("Chekhov's Gunman", definition), definition)
	const named = "Foreshadowing is a hint at what the story has in store for its people."
	assert.equal(explainedOpening("Foreshadowing", named), named)
	for (const head of [
		null,
		"So Alice and Bob walk into a bar and find that nobody there remembers them.",
		'"Follow that car!" is what somebody shouts at a taxi driver in every second thriller.',
		"You know how it goes when the lights go out and the music stops.",
		"A trope whose three defining criteria are:",
		"Building up suspense without boring the audience is not easy.",
		// Cut off before its first sentence ends.
		"A very long first sentence that goes on and on about what the character does without ever coming to",
	])
		assert.equal(explainedOpening("Some Trope", head), null, String(head))
	// The sentence that was cut off goes, and so does one that starts to tell a story.
	assert.equal(explainedOpening("Some Trope", `${definition} And then it goes on to`), definition)
	assert.equal(explainedOpening("Some Trope", `${definition} Imagine a gun.`), definition)
})
