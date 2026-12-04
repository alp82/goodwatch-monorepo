// A roll's id and the blend it spells (roll-id.ts), and the contract's small helpers (roll.ts).
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { isRollSize, parseRollId, rollId } = await import("./roll-id.ts")
const { parseTitleRef, rollOfChoice, tagTokensOf, titleRef } = await import("./roll.ts")

test("an id is the kind's segment and one token per tag, in Browse's order", () => {
	assert.equal(
		rollId("movie", [
			{ family: "genre", slug: "comedy" },
			{ family: "mood", slug: "cozy" },
		]),
		"movies.mood-cozy.genre-comedy",
	)
	assert.equal(
		rollId("show", [
			{ family: "trope", slug: "anti-hero" },
			{ family: "country", slug: "united-kingdom" },
			{ family: "decade", slug: "1990s" },
		]),
		"shows.decade-1990s.country-united-kingdom.trope-anti-hero",
	)
	assert.equal(rollId("all", [{ family: "trope", slug: "chekhovs-gun" }]), "all.trope-chekhovs-gun")
})

test("parsing gives the blend back, sorted; an id round-trips", () => {
	assert.deepEqual(parseRollId("movies.genre-comedy.mood-cozy"), {
		media: "movie",
		parts: [
			{ family: "mood", slug: "cozy" },
			{ family: "genre", slug: "comedy" },
		],
	})
	for (const id of [
		"movies.mood-cozy.genre-comedy",
		"shows.mood-dark.genre-crime.country-united-kingdom",
		"all.mood-trippy.trope-unreliable-narrator",
	]) {
		const parsed = parseRollId(id)
		assert.ok(parsed)
		assert.equal(rollId(parsed.media, parsed.parts), id)
	}
})

test("what names no blend is refused", () => {
	for (const id of [
		"",
		"movies",
		"films.mood-cozy",
		"movies.mood",
		"movies.mood-",
		"movies.-cozy",
		"movies.service-netflix.mood-cozy",
		"movies.trait-wonder.mood-cozy",
		"movies.mood-cozy.mood-cozy",
		"movies.mood-a.mood-b.mood-c.mood-d",
		"movies.mood-Cozy",
		"movies.mood-cozy genre-comedy",
		`movies.mood-${"x".repeat(200)}`,
	])
		assert.equal(parseRollId(id), null, id)
})

test("a roll has two or three tags", () => {
	assert.deepEqual([0, 1, 2, 3, 4].map(isRollSize), [false, false, true, true, false])
})

test("title refs: movie:603 and back, nothing else", () => {
	assert.equal(titleRef({ media_type: "show", tmdb_id: 1396 }), "show:1396")
	assert.deepEqual(parseTitleRef("movie:603"), { media_type: "movie", tmdb_id: 603 })
	for (const ref of [
		"",
		"movie:",
		"movie:0",
		"movie:-1",
		"film:603",
		"movie:603 ",
		"movie:6.5",
		"movie:1234567890",
		"show:01",
	])
		assert.equal(parseTitleRef(ref), null, ref)
})

test("a tag choice becomes a roll without titles, its tokens in the tags' order", () => {
	const roll = rollOfChoice({
		rollId: "movies.mood-funny.trope-unreliable-narrator",
		media: "movie",
		label: "Funny movies with an unreliable narrator",
		hue: "#facc15",
		href: "/movies/moods/funny?with=trope%3Aunreliable-narrator",
		tags: [
			{ kind: "mood", key: "funny", name: "Funny", hue: "#facc15" },
			{ kind: "trope", key: "unreliable-narrator", name: "Unreliable Narrator", hue: "#38bdf8" },
		],
	})
	assert.equal(roll.id, "movies.mood-funny.trope-unreliable-narrator")
	assert.deepEqual(roll.titles, [])
	assert.deepEqual(
		roll.tags.map((tag) => tag.description),
		[null, null],
	)
	assert.deepEqual(tagTokensOf(roll.id), ["mood-funny", "trope-unreliable-narrator"])
})
