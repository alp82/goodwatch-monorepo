// The pure parts of the roll's state (roll-model.ts): the roll a visit starts on, what a
// roll can come from next, the shuffles, the tags' sizes and the paging of a row.
import assert from "node:assert/strict"
import { test } from "node:test"
import type { Roll } from "../../../domain/start-roll/roll.ts"
import {
	ARRIVALS_KEPT,
	arrivalRoll,
	arrivedBefore,
	faceOf,
	gridPageTarget,
	keptTagOf,
	PIPS,
	railPageTarget,
	reshuffled,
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

test("a guest's stored roll counts as arrived on by any remembered arrival, a member's by the last one only", () => {
	assert.equal(arrivedBefore("a", ["a", "b"], true), true)
	assert.equal(arrivedBefore("c", ["a", "b"], true), false)
	assert.equal(arrivedBefore("a", ["a", "b"], false), false)
	assert.equal(arrivedBefore("b", ["a", "b"], false), true)
	assert.equal(arrivedBefore("a", [], false), false)
})

test("a guest who arrived on the stored roll before moves on to the fresh deal's first roll they haven't arrived on", () => {
	const stored = roll("stored")
	const fresh = [roll("seen-1"), roll("new-1"), roll("new-2")]
	// A first visit stays on the stored roll.
	assert.equal(arrivalRoll(stored, fresh, [], true), null)
	assert.equal(arrivalRoll(stored, fresh, ["other"], true), null)
	// Seen before: the fresh deal's first unseen.
	assert.equal(arrivalRoll(stored, fresh, ["seen-1", "stored"], true)?.id, "new-1")
	// The deal never runs dry the way the page's eight did: a later reload's fresh deal has others again.
	const later = [roll("new-3"), roll("new-4")]
	assert.equal(
		arrivalRoll(stored, later, ["stored", "seen-1", "new-1", "new-2"], true)?.id,
		"new-3",
	)
	// Everything seen: anything but the roll arrived on last time.
	assert.equal(
		arrivalRoll(stored, [roll("new-1"), roll("new-2")], ["stored", "new-1", "new-2"], true)?.id,
		"new-1",
	)
	assert.equal(
		arrivalRoll(stored, [roll("stored"), roll("new-2")], ["new-2", "stored"], true)?.id,
		"new-2",
	)
	// Nothing else to move to, or no roll at all: stay.
	assert.equal(arrivalRoll(stored, [stored], ["stored"], true), null)
	assert.equal(arrivalRoll(stored, [], ["stored"], true), null)
	assert.equal(arrivalRoll(null, fresh, ["stored"], true), null)
})

test("a member moves on only from the roll they arrived on last time, to the next of their deal", () => {
	const own = roll("own-1", { personal: true })
	const deal = [own, roll("a"), roll("own-2", { personal: true })]
	// Their own roll led an earlier view, not the last: it may lead again.
	assert.equal(arrivalRoll(own, deal, ["own-1", "x"], false), null)
	// It led the last view: the next roll of this deal.
	assert.equal(arrivalRoll(own, deal, ["x", "own-1"], false)?.id, "a")
	assert.equal(arrivalRoll(roll("a"), [roll("a"), own], ["a"], false)?.id, "own-1")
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

test("a tag's id token, and a kept tag as the deal asks for it", () => {
	const cozy = roll("movies.mood-cozy.genre-comedy")
	assert.equal(tokenOfTag(cozy, { kind: "mood", key: "cozy" }), "mood-cozy")
	assert.equal(tokenOfTag(cozy, { kind: "genre", key: "comedy" }), "genre-comedy")
	assert.equal(tokenOfTag(cozy, { kind: "trope", key: "heist" }), null)
	// An id whose tokens don't line up with the tags names none.
	assert.equal(tokenOfTag(roll("movies.mood-cozy"), { kind: "mood", key: "cozy" }), null)
	assert.equal(keptTagOf(cozy, { kind: "mood", key: "cozy" }), "movies.mood-cozy")
	assert.equal(
		keptTagOf(roll("shows.mood-cozy.genre-comedy"), { kind: "genre", key: "comedy" }),
		"shows.genre-comedy",
	)
	assert.equal(keptTagOf(cozy, { kind: "trope", key: "heist" }), null)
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
