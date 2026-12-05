// The dice's deal (step-deal.ts) over a made-up world: every word has a size, and a blend is full when its words' sizes
// add up to enough (less among shows). The deal only lands on full rolls, keeps to its shares, repeats nothing, keeps
// a kept tag, and falls back to the other kind only when a word's own kind has too few partners.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"
import type { Kind } from "../browse/address.ts"
import type { DealMedia, StepDeal, Word, WordFacts } from "./step-deal.ts"

const {
	MIN_PARTNERS,
	OWN_PARTNERS,
	THIRD_CHANCE,
	WRITTEN_SHARE,
	dealSteps,
	mayAdd,
	mayPair,
	partOf,
	tableOf,
} = await import("./step-deal.ts")
const { seededRandom } = await import("./deal.ts")

/** Each word's size; "mood:narrow" is a word with almost no partners. */
const SIZE: Record<Word, number> = {
	"mood:cozy": 5,
	"mood:dark": 5,
	"mood:funny": 6,
	"mood:sad": 4,
	"mood:tense": 4,
	"mood:trippy": 3,
	"mood:narrow": 0.5,
	"genre:drama": 6,
	"genre:crime": 4,
	"genre:western": 2,
	"genre:horror": 3,
	"genre:animation": 3,
	"decade:1980s": 3,
	"decade:1990s": 3,
	"decade:2010s": 4,
	"country:japan": 2,
	"country:france": 2,
	"theme:sports": 3,
	"theme:money": 3,
	"style:slow-burn": 3,
	"trope:time-travel": 3,
	"trope:anti-hero": 3,
	"trope:brick-joke": 3,
}
const HUED = new Set(["mood", "theme", "style", "trope"])
/** Brick Joke isn't dealt (its name doesn't say itself), but it can be kept. */
const UNDEALT = new Set(["trope:brick-joke"])
/** What a blend needs to be full: shows have fewer titles, both kinds together more. */
const NEED: Record<Kind, Record<number, number>> = {
	movie: { 2: 7, 3: 12 },
	show: { 2: 8, 3: 13 },
	all: { 2: 6, 3: 10 },
}
const isFull = (media: Kind, words: readonly Word[]) =>
	words.reduce((sum, word) => sum + SIZE[word], 0) >= NEED[media][words.length]
const ORDER: Record<DealMedia, Kind[]> = {
	movie: ["movie", "show", "all"],
	show: ["show", "movie", "all"],
}
const fullIn = (media: DealMedia, words: readonly Word[]) =>
	ORDER[media].find((kind) => isFull(kind, words)) ?? null
const idOf = (media: Kind, words: readonly Word[]) =>
	`${media}.${[...words].sort().join(".").replace(/:/g, "-")}`

const KIND = {
	mood: "mood",
	genre: "genre",
	decade: "era",
	country: "place",
	theme: "theme",
	style: "style",
	trope: "trope",
} as const

async function world(): Promise<StepDeal> {
	const tables = {} as StepDeal["tables"]
	for (const media of ["movie", "show"] as const) {
		const words = new Map<Word, Omit<WordFacts, "first"> & { plenty: boolean }>()
		for (const word of Object.keys(SIZE)) {
			const family = partOf(word).family as keyof typeof KIND
			words.set(word, {
				kind: KIND[family],
				hue: HUED.has(family),
				dealt: !UNDEALT.has(word),
				plenty: SIZE[word] >= 1,
			})
		}
		tables[media] = await tableOf(media, words, (a, b) => fullIn(media, [a, b]))
	}
	const written = [
		{
			id: idOf("movie", ["mood:cozy", "genre:crime"]),
			media: "movie" as const,
			words: ["mood:cozy", "genre:crime"],
			label: "Cozy crime capers",
		},
		{
			id: idOf("movie", ["mood:dark", "genre:drama"]),
			media: "movie" as const,
			words: ["mood:dark", "genre:drama"],
		},
		{
			id: idOf("show", ["mood:funny", "genre:crime"]),
			media: "show" as const,
			words: ["mood:funny", "genre:crime"],
		},
	]
	return { tables, written }
}

const deal = (w: StepDeal, seed: string, over: Partial<Parameters<typeof dealSteps>[1]> = {}) =>
	dealSteps(w, {
		random: seededRandom(seed),
		count: 30,
		idOf,
		tripleOf: (media, words) => isFull(media, words),
		...over,
	})

test("the table: every pair that may stand and is full, both ways, in the kind it is full in", async () => {
	const w = await world()
	const movie = w.tables.movie
	assert.equal(movie.partners.get("mood:funny")?.get("genre:drama"), "movie")
	assert.equal(movie.partners.get("genre:drama")?.get("mood:funny"), "movie")
	// Full only among movies: a show's table keeps it, as a movie pair.
	assert.equal(isFull("show", ["mood:sad", "genre:horror"]), false)
	assert.equal(w.tables.show.partners.get("mood:sad")?.get("genre:horror"), "movie")
	// Two genres, two tropes, and a pair that says one thing twice never stand.
	assert.equal(mayPair("genre:drama", "genre:crime"), false)
	assert.equal(movie.partners.get("genre:drama")?.has("genre:crime"), false)
	assert.equal(mayPair("trope:time-travel", "trope:anti-hero"), false)
	assert.equal(mayPair("mood:funny", "genre:comedy"), false)
	// A word with few partners never comes first.
	assert.equal(movie.words.get("mood:narrow")?.first, false)
	assert.ok((movie.partners.get("mood:funny")?.size ?? 0) >= MIN_PARTNERS)
	assert.equal(movie.words.get("mood:funny")?.first, true)
	// A third word: one trope at most, never three moods.
	assert.equal(mayAdd(["mood:dark", "genre:crime"], "trope:anti-hero"), true)
	assert.equal(mayAdd(["mood:dark", "trope:time-travel"], "trope:anti-hero"), false)
	assert.equal(mayAdd(["mood:dark", "mood:cozy"], "mood:funny"), false)
})

test("every roll dealt is full, in the kind it says, with a colored word", async () => {
	const w = await world()
	for (const seed of ["a", "b", "c", "d"]) {
		const rolls = deal(w, seed)
		assert.ok(rolls.length >= 20, `${seed}: ${rolls.length}`)
		for (const roll of rolls) {
			assert.ok(isFull(roll.media, roll.words), `${roll.id} isn't full among ${roll.media}`)
			assert.equal(roll.id, idOf(roll.media, roll.words))
			assert.ok(roll.words.length === 2 || roll.words.length === 3)
			assert.ok(
				roll.words.some((word) => HUED.has(partOf(word).family)),
				roll.id,
			)
			assert.ok(!roll.words.includes("trope:brick-joke"), "a word that isn't dealt")
		}
	}
})

test("the same seed deals the same rolls", async () => {
	const w = await world()
	assert.deepEqual(deal(w, "same"), deal(w, "same"))
	assert.notDeepEqual(
		deal(w, "same").map((roll) => roll.id),
		deal(w, "other").map((roll) => roll.id),
	)
})

test("no roll twice, nothing left out comes back, and a roll shares no word with the one before", async () => {
	const w = await world()
	const first = deal(w, "x", { count: 12 })
	const exclude = new Set(first.map((roll) => roll.id))
	const last = first.at(-1)?.words ?? []
	const next = deal(w, "y", { count: 12, exclude, previous: last })
	assert.equal(new Set(first.map((roll) => roll.id)).size, first.length)
	for (const roll of next) assert.ok(!exclude.has(roll.id), roll.id)
	assert.ok(next[0].words.every((word) => !last.includes(word)))
	for (const rolls of [first, next])
		for (let i = 1; i < rolls.length; i++)
			assert.ok(
				rolls[i].words.every((word) => !rolls[i - 1].words.includes(word)),
				`${rolls[i - 1].id} then ${rolls[i].id}`,
			)
})

test("about one roll in four is a written mix; a built roll that is one goes by its name", async () => {
	const w = await world()
	let written = 0
	let all = 0
	for (let s = 0; s < 200; s++) {
		const rolls = deal(w, `w${s}`, { count: 4 })
		all += rolls.length
		written += rolls.filter((roll) => roll.written).length
		for (const roll of rolls)
			if (roll.id === idOf("movie", ["mood:cozy", "genre:crime"]))
				assert.equal(roll.label, "Cozy crime capers")
	}
	const share = written / all
	assert.ok(share > WRITTEN_SHARE - 0.07 && share < WRITTEN_SHARE + 0.07, `written ${share}`)
})

test("a third word comes with THIRD_CHANCE when a full triple is there, never when none is", async () => {
	const w = await world()
	let built = 0
	let three = 0
	for (let s = 0; s < 120; s++)
		for (const roll of deal(w, `t${s}`, { count: 6, tripleOf: () => true })) {
			if (roll.written) continue
			built++
			if (roll.words.length === 3) three++
		}
	// Every pair here has some third word that may join it.
	const share = three / built
	assert.ok(Math.abs(share - THIRD_CHANCE) < 0.08, `three ${share}`)
	const none = deal(w, "n", { tripleOf: () => false })
	assert.ok(none.length > 0)
	assert.ok(none.every((roll) => roll.words.length === 2))
	// In the made-up world (as in the real one) only some triples are full: those that are dealt are.
	const some = deal(w, "s", { count: 40 })
	assert.ok(some.some((roll) => roll.words.length === 3))
})

test("a show roll's second word: the pairs full among shows first, the others only for a word with few", async () => {
	const w = await world()
	const table = w.tables.show
	const rolls = deal(w, "shows", { count: 30, media: "show" })
	const built = rolls.filter((roll) => !roll.written)
	assert.ok(built.length > 10)
	let checked = 0
	for (const roll of built) {
		const [first] = roll.words
		const hued = HUED.has(partOf(first).family)
		const own = [...(table.partners.get(first) ?? [])].filter(
			([word, kind]) =>
				kind === "show" && !UNDEALT.has(word) && (hued || HUED.has(partOf(word).family)),
		).length
		// Enough of its own even after the roll before took a few words away.
		if (own >= OWN_PARTNERS + 3) {
			checked++
			assert.equal(roll.media, "show", roll.id)
		}
	}
	assert.ok(checked > 3, `checked ${checked}`)
	assert.ok(
		built.some((roll) => roll.media !== "show"),
		"a narrow word falls back",
	)
	// Written mixes of another kind stay out of a show deal.
	assert.ok(rolls.filter((roll) => roll.written).every((roll) => roll.media === "show"))
})

test("a kept word is in every roll, written mixes aside; a word that can't be kept deals nothing", async () => {
	const w = await world()
	const kept = deal(w, "k", { count: 8, keep: { word: "decade:1980s", media: "movie" } })
	assert.ok(kept.length >= 4)
	for (const roll of kept) {
		assert.ok(roll.words.includes("decade:1980s"), roll.id)
		assert.ok(isFull(roll.media, roll.words), roll.id)
	}
	// A word nobody deals can still be kept.
	const joke = deal(w, "j", { count: 5, keep: { word: "trope:brick-joke", media: "movie" } })
	assert.ok(joke.length > 0)
	assert.ok(joke.every((roll) => roll.words.includes("trope:brick-joke")))
	// Consecutive kept rolls share the kept word only.
	for (let i = 1; i < kept.length; i++) {
		const shared = kept[i].words.filter((word) => kept[i - 1].words.includes(word))
		assert.deepEqual(shared, ["decade:1980s"])
	}
	assert.deepEqual(deal(w, "u", { keep: { word: "mood:unknown", media: "movie" } }), [])
	// A narrow kept word runs out: fewer rolls, never a thin one.
	const narrow = deal(w, "z", { count: 30, keep: { word: "country:japan", media: "show" } })
	assert.ok(narrow.length < 30)
	for (const roll of narrow) assert.ok(isFull(roll.media, roll.words), roll.id)
})
