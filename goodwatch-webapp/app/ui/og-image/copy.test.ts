import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"

const { runtimeLabel, topListCopy, DISCOVERY_COPY, STATIC_PAGE_COPY, SUBTEXT_MAX_LENGTH } =
	await import("./copy.ts")

test("a movie's length reads as hours and minutes", () => {
	assert.equal(runtimeLabel(136), "2h 16m")
	assert.equal(runtimeLabel(120), "2h")
	assert.equal(runtimeLabel(45), "45m")
	assert.equal(runtimeLabel(7), "7m")
	assert.equal(runtimeLabel(873), "14h 33m")
})

test("a missing or impossible length gives no label", () => {
	for (const minutes of [0, null, undefined, -5, Number.NaN])
		assert.equal(runtimeLabel(minutes), "")
})

test("the Top lists and the people list have cards whose subtitle fits", () => {
	assert.deepEqual(topListCopy("shows"), {
		tag: "Top TV shows",
		title: "Top TV shows of all time",
		subtitle: "Ranked by GoodWatch score",
	})
	for (const copy of [topListCopy("movies"), STATIC_PAGE_COPY["/people"]])
		assert.ok(copy.subtitle.length <= SUBTEXT_MAX_LENGTH, copy.subtitle)
})

test("the Explorer share card uses the shared mood names", () => {
	const copy = DISCOVERY_COPY.explorer
	assert.deepEqual(
		copy.islands?.map((island) => island.label),
		["Trippy", "Funny"],
	)
	assert.equal(copy.bridge?.label, "Trippy + Funny")
})

test("Watch entry pages have their own card copy and versions; guest Taste cards stay", async () => {
	const { cardVersion } = await import("./card-versions.ts")
	for (const path of ["/watch/shows", "/watch/movies", "/watch/for-you"]) {
		assert.ok(STATIC_PAGE_COPY[path]?.title, path)
		assert.equal(cardVersion(path), 1)
	}
	assert.ok(STATIC_PAGE_COPY["/taste"])
	assert.ok(STATIC_PAGE_COPY["/taste/quiz"])
	assert.equal(cardVersion("/taste/quiz"), 2)
})

test("the By your tropes cloud holds twelve different tropes in three sizes", async () => {
	const { TROPES_CARD_COPY } = await import("./copy.ts")
	const names = TROPES_CARD_COPY.tropes.map((trope) => trope.name)
	assert.equal(new Set(names).size, 12)
	assert.deepEqual(
		[...new Set(TROPES_CARD_COPY.tropes.map((trope) => trope.weight))].sort(),
		[1, 2, 3],
	)
})

test("the Community cards name their page, count scores as the Overview does, and have their own versions", async () => {
	const { COMMUNITY_CARD_COPY } = await import("./copy.ts")
	const { cardVersion } = await import("./card-versions.ts")
	assert.deepEqual(COMMUNITY_CARD_COPY.strip, {
		overview: "Community",
		activity: "Activity",
		find: "Find",
	})
	assert.equal(COMMUNITY_CARD_COPY.countOf(10, 101), "101 tens")
	assert.equal(COMMUNITY_CARD_COPY.countOf(9, 1), "a single 9")
	assert.equal(COMMUNITY_CARD_COPY.countOf(5, 0), "no fives")
	assert.equal(COMMUNITY_CARD_COPY.sameScore(1204), "Same score on 1,204 titles this week")
	// Each pitch is set as two lines, so no word is left alone on a third.
	for (const lines of Object.values(COMMUNITY_CARD_COPY.pitch)) assert.equal(lines.length, 2)
	for (const path of ["/community", "/community/activity", "/community/find"])
		assert.equal(cardVersion(path), 1, path)
})
