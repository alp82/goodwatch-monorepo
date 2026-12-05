// The seeded deal (deal.ts): the same seed deals the same rolls, the rolls take turns, no word and no leading title
// comes twice while there is a choice, and what the page has shown stays out.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"
import type { Dealable, Turn } from "./deal.ts"

const { MAX_DEAL, OWN_LEAD, dealRolls, placeOwn, seededRandom, shuffled, turnOf } =
	await import("./deal.ts")

const MOODS = [
	"cozy",
	"dark",
	"funny",
	"sad",
	"tense",
	"trippy",
	"scary",
	"romantic",
	"magical",
	"deep",
	"quirky",
	"thrilling",
]
const GENRES = [
	"comedy",
	"drama",
	"crime",
	"horror",
	"western",
	"romance",
	"fantasy",
	"thriller",
	"mystery",
	"animation",
]
const TURN_OF: Turn[] = ["written", "trope", "feel", "theme", "era", "place", "three"]

/** A pool of mood and genre pairs: 120 rolls, every turn among them, each with six leading titles of its own. */
function pool(): Dealable[] {
	const rolls: Dealable[] = []
	MOODS.forEach((mood, m) =>
		GENRES.forEach((genre, g) => {
			const n = m * GENRES.length + g
			rolls.push({
				id: `movies.mood-${mood}.genre-${genre}`,
				turn: TURN_OF[n % TURN_OF.length],
				words: [`mood:${mood}`, `genre:${genre}`],
				lead: [0, 1, 2, 3, 4, 5].map((i) => n * 10 + i),
			})
		}),
	)
	return rolls.sort((a, b) => a.id.localeCompare(b.id))
}

const ids = (rolls: readonly Dealable[]) => rolls.map((roll) => roll.id)

test("the generator and the shuffle are seeded", () => {
	const a = seededRandom("abc")
	const b = seededRandom("abc")
	const c = seededRandom("abd")
	const first = [a(), a(), a()]
	assert.deepEqual(first, [b(), b(), b()])
	assert.notDeepEqual(first, [c(), c(), c()])
	for (const value of first) assert.ok(value >= 0 && value < 1)
	const items = [1, 2, 3, 4, 5, 6, 7, 8]
	const mixed = shuffled(items, seededRandom("s"))
	assert.deepEqual(mixed, shuffled(items, seededRandom("s")))
	assert.deepEqual([...mixed].sort(), items)
	assert.deepEqual(items, [1, 2, 3, 4, 5, 6, 7, 8])
})

test("the same seed deals the same rolls; another seed deals others", () => {
	const a = dealRolls(pool(), { seed: "478390", count: 8 })
	assert.equal(a.length, 8)
	assert.deepEqual(ids(a), ids(dealRolls(pool(), { seed: "478390", count: 8 })))
	assert.notDeepEqual(ids(a), ids(dealRolls(pool(), { seed: "478391", count: 8 })))
	assert.equal(new Set(ids(a)).size, 8)
})

test("no word and no leading title twice in a deal while there is a choice", () => {
	for (const seed of ["a", "b", "c", "d", "e"]) {
		const dealt = dealRolls(pool(), { seed, count: 10 })
		assert.equal(dealt.length, 10)
		const words = dealt.flatMap((roll) => roll.words)
		assert.equal(new Set(words).size, words.length, `a word twice (seed ${seed})`)
		const leads = dealt.flatMap((roll) => roll.lead)
		assert.equal(new Set(leads).size, leads.length)
	}
})

test("when the words run out the deal goes on with words that were dealt, never with a roll or a lead twice", () => {
	// Ten genres: the eleventh roll must repeat a genre.
	const dealt = dealRolls(pool(), { seed: "long", count: 30 })
	assert.equal(dealt.length, 30)
	assert.equal(new Set(ids(dealt)).size, 30)
	const leads = dealt.flatMap((roll) => roll.lead)
	assert.equal(new Set(leads).size, leads.length)
})

test("the rolls take turns: a named blend about every third, never two free turns alike in a row", () => {
	const dealt = dealRolls(pool(), { seed: "turns", count: 10 })
	const turns = dealt.map((roll) => roll.turn)
	const written = turns.filter((turn) => turn === "written").length
	assert.ok(written >= 3 && written <= 5, `${written} named of 10`)
	for (let i = 1; i < turns.length; i++)
		if (turns[i] !== "written") assert.notEqual(turns[i], turns[i - 1], turns.join(" "))
	// Every kind of turn shows up in a deal of fourteen.
	const all = new Set(dealRolls(pool(), { seed: "turns", count: 14 }).map((roll) => roll.turn))
	assert.equal(all.size, TURN_OF.length)
})

test("a turn that ran dry gives its place to the next one that has rolls", () => {
	const onlyFeel = pool()
		.filter((roll) => roll.turn === "feel")
		.slice(0, 6)
	assert.equal(dealRolls(onlyFeel, { seed: "x", count: 4 }).length, 4)
})

test("what the page has shown stays out", () => {
	const first = dealRolls(pool(), { seed: "one", count: 8 })
	const next = dealRolls(pool(), { seed: "two", count: 8, exclude: new Set(ids(first)) })
	assert.equal(next.length, 8)
	for (const roll of next) assert.ok(!ids(first).includes(roll.id))
})

test("a member's own rolls stay in front, on top of the count, and their words and leads count as dealt", () => {
	const all = pool()
	const own: Dealable = {
		id: "all.mood-cozy.theme-family",
		turn: "written",
		words: ["mood:cozy", "theme:family"],
		lead: all[0].lead,
	}
	const dealt = dealRolls(all, { seed: "member", count: 6, first: [own] })
	assert.equal(dealt.length, 7)
	assert.equal(dealt[0], own)
	for (const roll of dealt.slice(1)) {
		assert.ok(!roll.words.includes("mood:cozy"))
		assert.ok(!roll.lead.some((key) => own.lead.includes(key)))
	}
})

test("a deal is bounded, and a pool that runs out deals what it has", () => {
	assert.equal(dealRolls(pool(), { seed: "big", count: 1000 }).length, MAX_DEAL)
	assert.equal(dealRolls(pool().slice(0, 3), { seed: "small", count: 8 }).length, 3)
	assert.deepEqual(dealRolls([], { seed: "none", count: 8 }), [])
	assert.deepEqual(dealRolls(pool(), { seed: "zero", count: 0 }), [])
	assert.deepEqual(dealRolls(pool(), { seed: "neg", count: -4 }), [])
})

test("the turn of a blend nobody named goes by its most telling part", () => {
	const part = (family: string, slug = "x") =>
		({ family, slug }) as Parameters<typeof turnOf>[0][number]
	assert.equal(turnOf([part("mood"), part("genre")]), "feel")
	assert.equal(turnOf([part("mood"), part("mood", "y")]), "feel")
	assert.equal(turnOf([part("mood"), part("trope")]), "trope")
	assert.equal(turnOf([part("trope"), part("decade")]), "trope")
	assert.equal(turnOf([part("mood"), part("country")]), "place")
	assert.equal(turnOf([part("mood"), part("decade")]), "era")
	assert.equal(turnOf([part("theme"), part("decade")]), "era")
	assert.equal(turnOf([part("mood"), part("theme")]), "theme")
	assert.equal(turnOf([part("style"), part("genre")]), "theme")
	assert.equal(turnOf([part("mood"), part("genre"), part("trope")]), "three")
})

test("a member's own rolls lead about every other view, shuffled, the rest mixed in after the deal's first", () => {
	const own = ["own-1", "own-2", "own-3"]
	const dealt = ["a", "b", "c", "d", "e", "f", "g", "h"]
	const leads = new Map<string, number>()
	const views = 2000
	for (let view = 0; view < views; view++) {
		const out = placeOwn(own, dealt, seededRandom(`view-${view}`))
		// Nothing lost, nothing twice, the deal's own order kept.
		assert.deepEqual([...out].sort(), [...own, ...dealt].sort())
		assert.deepEqual(
			out.filter((id) => !own.includes(id)),
			dealt,
		)
		// Either an own roll leads and the deal's first comes next, or the deal's first leads.
		const ownLeads = own.includes(out[0])
		assert.equal(out[ownLeads ? 1 : 0], "a")
		leads.set(out[0], (leads.get(out[0]) ?? 0) + 1)
	}
	const ownShare = own.reduce((sum, id) => sum + (leads.get(id) ?? 0), 0) / views
	assert.ok(Math.abs(ownShare - OWN_LEAD) < 0.05, `own rolls lead ${ownShare}`)
	// Each of them leads in turn, not always the first one.
	for (const id of own)
		assert.ok((leads.get(id) ?? 0) > views * 0.1, `${id} leads ${leads.get(id)}`)
})

test("placing own rolls with an injected random: a draw under OWN_LEAD leads with one, else none leads", () => {
	const draws = (...values: number[]) => {
		let at = 0
		return () => values[at++] ?? 0
	}
	// Shuffle of two (one draw), the lead coin, then one place for the other.
	assert.deepEqual(placeOwn(["x", "y"], ["a", "b"], draws(0.9, 0.1, 0.99)), ["x", "a", "b", "y"])
	assert.deepEqual(placeOwn(["x", "y"], ["a", "b"], draws(0.9, 0.9, 0, 0)), ["a", "y", "x", "b"])
	assert.deepEqual(placeOwn([], ["a", "b"], draws(0.1)), ["a", "b"])
	assert.deepEqual(placeOwn(["x"], [], draws(0.9)), ["x"])
})
