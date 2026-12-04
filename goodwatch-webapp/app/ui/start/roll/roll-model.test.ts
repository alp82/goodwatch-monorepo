// The pure parts of the roll's state (roll-model.ts): the order of the rolls, the roll a visit starts on, what a
// roll can come from next, the shuffles, the tags' sizes and the paging of a row.
import assert from "node:assert/strict"
import { test } from "node:test"
import type { Roll } from "../../../domain/start-roll/roll.ts"
import {
	ARRIVALS_KEPT,
	arrivalRoll,
	faceOf,
	gridPageTarget,
	indexRolls,
	PIPS,
	railPageTarget,
	reshuffled,
	rollOrder,
	shuffled,
	tagsSize,
	tokenOfTag,
	upcomingRolls,
	withArrival,
} from "./roll-model.ts"

const roll = (id: string, extra: Partial<Roll> = {}): Roll => ({
	id,
	media: "movie",
	label: id,
	tags: [
		{ kind: "mood", key: "cozy", name: "Cozy", hue: "#fb923c", description: null },
		{ kind: "genre", key: "comedy", name: "Comedy", hue: null, description: null },
	],
	hue: "#fb923c",
	href: `/${id}`,
	titles: [],
	...extra,
})

/** A random source that answers the given numbers in turn (then 0). */
const draws = (...values: number[]) => {
	let at = 0
	return () => values[at++] ?? 0
}

test("a member's own rolls take turns with the deal's, theirs first", () => {
	const order = rollOrder([
		roll("own-1", { personal: true }),
		roll("own-2", { personal: true }),
		roll("a"),
		roll("b"),
		roll("c"),
	])
	assert.deepEqual(
		order.map((r) => r.id),
		["own-1", "a", "own-2", "b", "c"],
	)
	assert.deepEqual(
		rollOrder([roll("a"), roll("b")]).map((r) => r.id),
		["a", "b"],
	)
	assert.deepEqual(rollOrder([]), [])
})

test("a visit starts on the first roll this browser hasn't arrived on, and on the first again once it has seen all", () => {
	const order = [roll("a"), roll("b"), roll("c")]
	assert.equal(arrivalRoll(order, new Set())?.id, "a")
	assert.equal(arrivalRoll(order, new Set(["a"]))?.id, "b")
	assert.equal(arrivalRoll(order, new Set(["a", "b", "c"]))?.id, "a")
	assert.equal(arrivalRoll([], new Set(["a"])), null)
})

test("the remembered arrivals keep the latest, each once", () => {
	assert.deepEqual(withArrival(["a", "b"], "c"), ["a", "b", "c"])
	assert.deepEqual(withArrival(["a", "b"], "a"), ["b", "a"])
	const many = Array.from({ length: ARRIVALS_KEPT }, (_, i) => `r${i}`)
	const next = withArrival(many, "new")
	assert.equal(next.length, ARRIVALS_KEPT)
	assert.equal(next[0], "r1")
	assert.equal(next.at(-1), "new")
})

test("the next rolls come from the deal, without what was seen or is gone", () => {
	const next = upcomingRolls({
		queue: ["a", "b", "c", "d"],
		kept: null,
		seen: new Set(["a"]),
		gone: new Set(["c"]),
	})
	assert.deepEqual(next, { ids: ["b", "d"], lastKept: false })
})

test("while a tag is kept the rolls come from its own; after the last one the deal goes on", () => {
	const state = { queue: ["a", "b"], kept: ["k1", "k2"], gone: new Set<string>() }
	assert.deepEqual(upcomingRolls({ ...state, seen: new Set(["k1"]) }), {
		ids: ["k2"],
		lastKept: false,
	})
	// The roll on show is the last one with the tag: the next roll lets it go and comes from the deal.
	assert.deepEqual(upcomingRolls({ ...state, seen: new Set(["k1", "k2"]) }), {
		ids: ["a", "b"],
		lastKept: true,
	})
})

test("a shuffle keeps every item, and a reshuffle never answers the order it was given", () => {
	const items = ["a", "b", "c", "d", "e"]
	assert.deepEqual([...shuffled(items)].sort(), items)
	// Draws that leave everything in place (j === i for every i): the reshuffle still changes the order.
	const stay = () => 0.999
	assert.deepEqual(shuffled(items, stay), items)
	const next = reshuffled(items, stay)
	assert.deepEqual([...next].sort(), items)
	assert.notDeepEqual(next, items)
	assert.deepEqual(reshuffled(["only"]), ["only"])
	assert.deepEqual(reshuffled([]), [])
	// A normal draw is used as it is.
	assert.deepEqual(reshuffled(["a", "b"], draws(0)), ["b", "a"])
})

test("a tag's id token, and the pool's rolls by tag", () => {
	const cozy = roll("movies.mood-cozy.genre-comedy")
	assert.equal(tokenOfTag(cozy, { kind: "mood", key: "cozy" }), "mood-cozy")
	assert.equal(tokenOfTag(cozy, { kind: "genre", key: "comedy" }), "genre-comedy")
	assert.equal(tokenOfTag(cozy, { kind: "trope", key: "heist" }), null)
	// An id whose tokens don't line up with the tags names none.
	assert.equal(tokenOfTag(roll("movies.mood-cozy"), { kind: "mood", key: "cozy" }), null)
	const index = indexRolls([
		{ id: "movies.mood-cozy.genre-comedy" },
		{ id: "shows.mood-cozy.country-japan" },
		{ id: "movies.mood-dark.genre-comedy" },
	])
	assert.deepEqual(index.get("mood-cozy"), [
		"movies.mood-cozy.genre-comedy",
		"shows.mood-cozy.country-japan",
	])
	assert.deepEqual(index.get("genre-comedy"), [
		"movies.mood-cozy.genre-comedy",
		"movies.mood-dark.genre-comedy",
	])
	assert.equal(index.get("mood-sad"), undefined)
})

test("the tags stand at headline size and step down until they fit one line", () => {
	assert.deepEqual(tagsSize(["Dark", "Comedy"], true), { phone: 0, wide: 0 })
	// Three long names step down on a phone long before they do on a wide screen.
	const long = tagsSize(["Otherworldly", "Unreliable Narrator", "Australia"], false)
	assert.ok(long.phone >= 4, `phone ${long.phone}`)
	assert.ok(long.wide >= 1 && long.wide <= 3, `wide ${long.wide}`)
	// Never past the smallest size.
	const huge = tagsSize(
		["A very long tag name indeed", "Another very long tag name", "And a third long one"],
		false,
	)
	assert.deepEqual(huge, { phone: 5, wide: 3 })
	// The Add control takes room too.
	assert.ok(
		tagsSize(["Thrilling", "Documentary"], true).phone >=
			tagsSize(["Thrilling", "Documentary"], false).phone,
	)
})

test("a roll always shows the same face of the die, from 1 to 6", () => {
	for (const id of [
		"movies.mood-cozy.genre-comedy",
		"shows.trope-heist.decade-1990s",
		"none",
		"",
	]) {
		const face = faceOf(id)
		assert.ok(face >= 1 && face <= 6, `${id}: ${face}`)
		assert.equal(faceOf(id), face)
		assert.equal(PIPS[face].length, face)
	}
})

test("a phone's grid pages by one view; a rail by the columns that stand whole in sight, back as forward", () => {
	assert.equal(gridPageTarget(0, 390, 1), 390)
	assert.equal(gridPageTarget(390, 390, 1), 780)
	assert.equal(gridPageTarget(395, 390, -1), 0)
	assert.equal(gridPageTarget(0, 390, -1), 0)
	// Seven cards of 162 px with 14 px between them stand whole in 1218 px.
	const stride = 176
	assert.equal(railPageTarget(0, 1218, stride, 162, 1), 7 * stride)
	assert.equal(railPageTarget(7 * stride, 1218, stride, 162, -1), 0)
	assert.equal(railPageTarget(7 * stride, 1218, stride, 162, 1), 14 * stride)
	// A view narrower than a card still moves by one.
	assert.equal(railPageTarget(0, 100, stride, 162, 1), stride)
	assert.equal(railPageTarget(stride, 100, stride, 162, -1), 0)
})
