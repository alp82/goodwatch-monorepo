// The tag menu's rules (tag-menu.ts): which slots can change, how a list is ordered, the first view, the search.
import assert from "node:assert/strict"
import { test } from "node:test"
import "../../server/title-filter/test-alias.ts"
import type { Ingredient } from "../browse/address.ts"
import type { ChoiceRank } from "./tag-menu.ts"
import type { RollTagKind } from "./roll.ts"

const {
	FIRST_VIEW,
	MAX_QUERY,
	compareChoices,
	compareForFirstView,
	firstView,
	holdsQuery,
	nameScore,
	queryOf,
	partsAfterChoice,
	searchTextOf,
	sizeAfterChoice,
	tabItems,
} = await import("./tag-menu.ts")
const { MENU_TAB_MOST, ROLL_TAG_KINDS } = await import("./roll.ts")

test("a choice never leads to a roll of one tag or of four", () => {
	// A roll of two: either tag can change (still two), and a third can be added.
	assert.equal(sizeAfterChoice(2, 0), 2)
	assert.equal(sizeAfterChoice(2, 1), 2)
	assert.equal(sizeAfterChoice(2, "add"), 3)
	// A roll of three: any tag can change, nothing can be added.
	assert.equal(sizeAfterChoice(3, 2), 3)
	assert.equal(sizeAfterChoice(3, "add"), null)
	// A slot that isn't one of the roll's tags names nothing.
	assert.equal(sizeAfterChoice(2, 2), null)
	assert.equal(sizeAfterChoice(3, -1), null)
	assert.equal(sizeAfterChoice(2, 0.5), null)
	// A blend of one tag is no roll: it can only grow.
	assert.equal(sizeAfterChoice(1, 0), null)
	assert.equal(sizeAfterChoice(1, "add"), 2)
	assert.equal(sizeAfterChoice(4, 0), null)
})

test("the tabs: genres last; a tab shows its best eighteen, six rows of three", () => {
	assert.deepEqual(ROLL_TAG_KINDS, ["mood", "trope", "era", "place", "theme", "style", "genre"])
	assert.equal(MENU_TAB_MOST, 18)
	const places = Array.from({ length: 31 }, (_, i) => `place-${i}`)
	assert.deepEqual(tabItems(places), places.slice(0, 18))
	// Fewer: all of them.
	assert.deepEqual(tabItems(["a", "b"]), ["a", "b"])
	assert.deepEqual(tabItems([]), [])
})

const p = (family: Ingredient["family"], slug: string): Ingredient => ({ family, slug })
const said = (parts: Ingredient[] | null) =>
	parts?.map((part) => `${part.family}:${part.slug}`).sort() ?? null

test("a choice takes the tapped tag's place; a genre (or any kind a roll holds one of) takes its namesake's place too", () => {
	const funny = p("mood", "funny")
	const scifi = p("genre", "sci-fi-fantasy")
	const evil = p("trope", "affably-evil")
	const three = [funny, scifi, evil]
	// A mood for the mood.
	assert.deepEqual(said(partsAfterChoice(three, 0, p("mood", "dark"))), [
		"genre:sci-fi-fantasy",
		"mood:dark",
		"trope:affably-evil",
	])
	// A genre in Affably Evil's place: the roll's genre goes as well, so the tapped tag and the old genre make way.
	assert.deepEqual(said(partsAfterChoice(three, 2, p("genre", "animation"))), [
		"genre:animation",
		"mood:funny",
	])
	// A genre for the genre: a plain swap.
	assert.deepEqual(said(partsAfterChoice(three, 1, p("genre", "drama"))), [
		"genre:drama",
		"mood:funny",
		"trope:affably-evil",
	])
	// A roll of a genre and a trope, the trope tapped: the trope stays rather than leave one tag.
	assert.deepEqual(said(partsAfterChoice([scifi, evil], 1, p("genre", "crime"))), [
		"genre:crime",
		"trope:affably-evil",
	])
	// "Add" a genre to a roll that has one: it swaps the genre (still two tags).
	assert.deepEqual(said(partsAfterChoice([funny, scifi], "add", p("genre", "crime"))), [
		"genre:crime",
		"mood:funny",
	])
	// Every kind a roll holds one of works the same way: a style in Affably Evil's place takes Spectacle's place too.
	const spectacle = p("style", "spectacle")
	assert.deepEqual(said(partsAfterChoice([funny, spectacle, evil], 2, p("style", "slow-burn"))), [
		"mood:funny",
		"style:slow-burn",
	])
	// "Add" a style to a roll that has one: it swaps the style.
	assert.deepEqual(said(partsAfterChoice([funny, spectacle], "add", p("style", "slow-burn"))), [
		"mood:funny",
		"style:slow-burn",
	])
	// Moods and tropes still pair with their own kind: a mood in the trope's place keeps the roll's mood.
	assert.deepEqual(said(partsAfterChoice(three, 2, p("mood", "dark"))), [
		"genre:sci-fi-fantasy",
		"mood:dark",
		"mood:funny",
	])
	// What says one thing twice, or is already there, is no choice; nor is a fourth tag.
	assert.equal(partsAfterChoice([funny, scifi], 1, p("genre", "comedy")), null)
	assert.equal(partsAfterChoice(three, 0, p("genre", "sci-fi-fantasy")), null)
	assert.equal(partsAfterChoice(three, "add", p("mood", "dark")), null)
})

const rank = (over: Partial<ChoiceRank>): ChoiceRank => ({
	name: "x",
	written: false,
	spoken: false,
	obscure: false,
	known: 0,
	order: 0,
	...over,
})

test("moods stand in the site's order and decades by year, whatever else is known", () => {
	const a = rank({ name: "Sad", order: 5, known: 900, written: true })
	const b = rank({ name: "Cozy", order: 1, known: 10 })
	assert.ok(compareChoices("mood", b, a) < 0)
	assert.ok(compareChoices("era", rank({ order: 1970 }), rank({ order: 1990, known: 99 })) < 0)
})

test("the other kinds: named blends first, then tropes that say themselves, then the fullest, insiders' tropes last", () => {
	const list = [
		rank({ name: "Shout-Out", obscure: true, known: 400 }),
		rank({ name: "Brick Joke", known: 30 }),
		rank({ name: "Final Girl", spoken: true, known: 12 }),
		rank({ name: "Anti-Hero", spoken: true, known: 80 }),
		rank({ name: "Mac Guffin", written: true, known: 8 }),
		rank({ name: "Big Bad", known: 30 }),
	]
	assert.deepEqual(
		list.sort((a, b) => compareChoices("trope", a, b)).map((item) => item.name),
		["Mac Guffin", "Anti-Hero", "Final Girl", "Big Bad", "Brick Joke", "Shout-Out"],
	)
	// For the first view moods go by how well known their rolls are, named blends ahead.
	const moods = [
		rank({ name: "a", known: 5 }),
		rank({ name: "b", known: 50 }),
		rank({ name: "c", known: 1, written: true }),
	]
	assert.deepEqual(
		moods.sort(compareForFirstView).map((item) => item.name),
		["c", "b", "a"],
	)
})

const listsOf = (sizes: Partial<Record<RollTagKind, number>>) =>
	new Map(
		(Object.entries(sizes) as [RollTagKind, number][]).map(([kind, size]) => [
			kind,
			Array.from({ length: size }, (_, i) => `${kind}-${i}`),
		]),
	)
const countOf = (ids: string[], kind: string) =>
	ids.filter((id) => id.startsWith(`${kind}-`)).length

test("the first view: twelve across kinds, always with tropes, the tag's own kind leading", () => {
	const full = listsOf({ mood: 16, trope: 40, genre: 18, era: 9, place: 14, theme: 8, style: 5 })
	const forMood = firstView(full, "mood")
	assert.equal(forMood.length, FIRST_VIEW)
	assert.equal(countOf(forMood, "mood"), 4)
	assert.equal(countOf(forMood, "trope"), 4)
	assert.equal(countOf(forMood, "genre"), 2)
	// Kind after kind in the menu's order, each kind's best first.
	assert.deepEqual(forMood.slice(0, 5), ["mood-0", "mood-1", "mood-2", "mood-3", "trope-0"])

	const forAdd = firstView(full, null)
	assert.equal(forAdd.length, FIRST_VIEW)
	assert.equal(countOf(forAdd, "trope"), 4)
	assert.equal(countOf(forAdd, "mood"), 3)

	// A decade's own kind leads with four; tropes keep their four.
	const forEra = firstView(full, "era")
	assert.equal(countOf(forEra, "era"), 4)
	assert.equal(countOf(forEra, "trope"), 4)
	assert.equal(forEra.length, FIRST_VIEW)
})

test("the first view: what a kind can't fill goes to the others; nothing is listed twice", () => {
	// A roll with a genre has no genre list (two genres aren't combined), and few tropes fit.
	const some = listsOf({ mood: 16, trope: 2, era: 9, place: 3 })
	const view = firstView(some, "mood")
	assert.equal(view.length, FIRST_VIEW)
	assert.equal(countOf(view, "trope"), 2)
	assert.equal(new Set(view).size, view.length)
	// Fewer than twelve choices in all: every one of them.
	const few = listsOf({ mood: 3, trope: 1 })
	assert.deepEqual(firstView(few, "trope"), ["mood-0", "mood-1", "mood-2", "trope-0"])
	assert.deepEqual(firstView(new Map(), "mood"), [])
})

test("a search reads a tag's name, the everyday words for it, and the site's line about it", () => {
	const scifi = searchTextOf({ kind: "genre", key: "science-fiction", name: "Science Fiction" })
	const narrator = searchTextOf({
		kind: "trope",
		key: "unreliable-narrator",
		name: "Unreliable Narrator",
		about: "The one telling the story can't be trusted.",
	})
	const japan = searchTextOf({ kind: "place", key: "japan", name: "Japan", demonym: "Japanese" })
	const eighties = searchTextOf({ kind: "era", key: "1980s", name: "1980s" })
	assert.equal(nameScore(scifi, queryOf("Science Fiction")), 100)
	assert.equal(nameScore(scifi, queryOf("sci")), 80)
	assert.equal(nameScore(scifi, queryOf("sci fi")), 70)
	assert.equal(nameScore(scifi, queryOf("scifi")), 70)
	assert.equal(nameScore(scifi, queryOf("fiction")), 60)
	assert.equal(nameScore(scifi, queryOf("sciencefic")), 45)
	assert.equal(nameScore(narrator, queryOf("narr")), 60)
	assert.equal(nameScore(narrator, queryOf("twist")), 70)
	assert.equal(nameScore(narrator, queryOf("trusted")), 20)
	// A short word doesn't reach into the line about the tag.
	assert.equal(nameScore(narrator, queryOf("the")), 0)
	assert.equal(nameScore(japan, queryOf("japanese")), 70)
	assert.equal(nameScore(japan, queryOf("anime")), 70)
	assert.equal(nameScore(eighties, queryOf("eighties")), 70)
	assert.equal(nameScore(eighties, queryOf("nineties")), 0)
	assert.equal(nameScore(scifi, queryOf("")), 0)
	assert.equal(nameScore(scifi, queryOf("western")), 0)
})

test("the search is read without accents, case or punctuation, and bounded", () => {
	assert.equal(queryOf("  Chekhov’s  GUN! "), "chekhovs gun")
	assert.equal(queryOf("Amélie"), "amelie")
	assert.equal(queryOf("x".repeat(500)).length, MAX_QUERY)
	assert.equal(queryOf("?!"), "")
})

test("a found trope must hold every word typed in its own words", () => {
	const heist = {
		label: "Heist Clash",
		say: "with a heist clash",
		line: "Two crews turn up for the same job.",
	}
	const atheist = {
		label: "Hollywood Atheist",
		say: "with a Hollywood atheist",
		line: "Bitter about it, too.",
	}
	assert.ok(holdsQuery(heist, queryOf("heist")))
	assert.ok(holdsQuery(heist, queryOf("crews job")))
	assert.ok(!holdsQuery(atheist, queryOf("heist")))
	assert.ok(!holdsQuery(heist, queryOf("heist wedding")))
	// Typed without the space: the name from one of its words on.
	assert.ok(
		holdsQuery(
			{ label: "Red Herring", say: "with a red herring", line: "A false lead." },
			queryOf("redherring"),
		),
	)
	assert.ok(holdsQuery({ label: "The Red Herring", say: "x", line: "y" }, queryOf("redher")))
	// A word typed may be the start of one of the trope's words, never its middle.
	assert.ok(holdsQuery({ label: "Red Herring", say: "x", line: "y" }, queryOf("her")))
	assert.ok(!holdsQuery({ label: "Red Herring", say: "x", line: "y" }, queryOf("erring")))
})
