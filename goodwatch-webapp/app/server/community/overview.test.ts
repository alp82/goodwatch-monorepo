// The Community Overview's week from the public feed: who watched and loved what, the header's score columns, the
// quoted review, and the share lists of the week.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
	RAIN_CARDS,
	TITLE_FACES,
	type WeekRow,
	listsThisWeek,
	newestRated,
	pickReview,
	rainByScore,
	scoreSpread,
	tallyTitles,
	weekOverview,
} from "./overview.ts"

const MONDAY = Date.UTC(2026, 11, 14)
let n = 0
const title = (name: string, score: number | null = null) => ({
	title: name,
	href: `/movie/${name.toLowerCase()}`,
	poster: `/${name}.jpg`,
	score,
})
const row = (
	handle: string,
	kind: WeekRow["kind"],
	items: WeekRow["items"],
	over: Partial<WeekRow> = {},
): WeekRow => ({
	handle,
	avatar: null,
	id: `${kind}:${n++}`,
	kind,
	at: MONDAY + 3600_000,
	items,
	...over,
})
const rated = (handle: string, name: string, score: number, over: Partial<WeekRow> = {}) =>
	row(handle, "rated", [title(name, score)], over)

test("a title everyone watched needs two members; each member counts once, with their score once", () => {
	const rows = [
		rated("ana", "Dune", 9),
		rated("ana", "Dune", 7),
		row("bo", "finished", [title("Dune", 8)]),
		rated("cy", "Alien", 6),
	]
	const [dune, ...rest] = tallyTitles(rows)
	assert.equal(rest.length, 0, "a title one member rated is not one everyone watched")
	assert.equal(dune.members, 2)
	assert.equal(dune.average, 8.5, "ana's first score counts, bo's finish brings its score")
	assert.deepEqual(
		dune.faces.map((f) => f.handle),
		["ana", "bo"],
	)
})

test("loved counts only scores of 8 or more, most members first, faces capped", () => {
	const fans = Array.from({ length: TITLE_FACES + 3 }, (_, i) => rated(`fan${i}`, "Heat", 10))
	const rows = [
		...fans,
		rated("ana", "Alien", 8),
		rated("bo", "Alien", 9),
		rated("cy", "Cats", 7),
		rated("dee", "Cats", 7),
	]
	const loved = tallyTitles(rows, true)
	assert.deepEqual(
		loved.map((t) => t.title),
		["Heat", "Alien"],
	)
	assert.equal(loved[0].members, TITLE_FACES + 3)
	assert.equal(loved[0].faces.length, TITLE_FACES)
})

test("the score spread counts public ratings once per member and title, rounded into 1 to 10", () => {
	const spread = scoreSpread([
		rated("ana", "Dune", 9),
		rated("ana", "Dune", 9),
		rated("bo", "Dune", 9.4),
		rated("cy", "Cats", 1),
	])
	assert.equal(spread[8], 2)
	assert.equal(spread[0], 1)
	assert.equal(
		spread.reduce((a, b) => a + b, 0),
		3,
	)
})

test("score columns take turns between members, quieter members first, never a title twice in a row", () => {
	const rows = [
		rated("busy", "A", 10),
		rated("busy", "B", 10),
		rated("busy", "C", 10),
		rated("quiet", "Q", 10),
		rated("once", "D", 7),
	]
	const rain = rainByScore(rows)
	assert.deepEqual(
		rain[9].map((c) => `${c.handle}:${c.title}`),
		["quiet:Q", "busy:A", "busy:B", "busy:C"],
	)
	assert.deepEqual(
		rain[6].map((c) => c.handle),
		["once"],
	)
	assert.equal(rain[0].length, 0)
	const same = rainByScore([
		rated("x", "A", 9),
		rated("y", "A", 9),
		rated("y", "B", 9),
		rated("z", "C", 9),
	])[8]
	assert.equal(same.length, 4)
	for (let i = 1; i < same.length; i++) assert.notEqual(same[i].href, same[i - 1].href)
})

test("a score column keeps at most RAIN_CARDS posters, and none without a poster", () => {
	const rows = Array.from({ length: RAIN_CARDS + 5 }, (_, i) => rated(`m${i}`, `T${i}`, 8))
	rows.push(row("np", "rated", [{ ...title("NoPoster", 8), poster: null }]))
	const column = rainByScore(rows)[7]
	assert.equal(column.length, RAIN_CARDS)
	assert.ok(column.every((c) => c.poster))
})

test("the quoted review is never behind a spoiler warning and prefers a title of the week's most watched", () => {
	const review = (handle: string, name: string, over: Partial<WeekRow> = {}) =>
		row(handle, "review", [title(name, 9)], {
			review: `${handle} on ${name}`,
			href: `/movie/${name}#talk`,
			...over,
		})
	const watched = tallyTitles([rated("ana", "Dune", 9), rated("bo", "Dune", 8)])
	const spoiler = review("ana", "Dune", { spoiler: true })
	const newest = review("cy", "Cats")
	const onDune = review("bo", "Dune")
	assert.equal(pickReview([spoiler, newest, onDune], watched)?.text, "bo on Dune")
	assert.equal(pickReview([spoiler, newest, onDune], watched)?.mostWatched, true)
	assert.equal(pickReview([spoiler, newest], watched)?.handle, "cy")
	assert.equal(pickReview([spoiler], watched), null)
	assert.equal(
		pickReview([review("dee", "Cats", { review: null })], watched),
		null,
		"a covered review has no text",
	)
})

test("the week counts from Monday; the headline prefers the anonymous totals and falls back to public rows", () => {
	const lastWeek = rated("old", "Dune", 10, { at: MONDAY - 1 })
	const rows = [rated("ana", "Dune", 9), rated("bo", "Dune", 8), row("cy", "badge", []), lastWeek]
	const week = weekOverview(rows, MONDAY, {})
	assert.equal(week.members, 3)
	assert.equal(week.ratings, 2)
	assert.equal(week.publicRaters, 2)
	assert.equal(week.scores[9], 0, "last week's 10 is not this week's")
	assert.equal(week.average, 8.5)
	const withTotals = weekOverview(rows, MONDAY, { members: 41, ratings: 1168 })
	assert.equal(withTotals.members, 41)
	assert.equal(withTotals.ratings, 1168)
})

test("only share lists made this week (card dates are UTC days)", () => {
	const lists = [
		{ handle: "ana", list: { date: "Dec 14, 2026" } },
		{ handle: "bo", list: { date: "Dec 13, 2026" } },
		{ handle: "cy", list: { date: "Dec 18, 2026" } },
	]
	assert.deepEqual(
		listsThisWeek(lists, MONDAY).map((l) => l.handle),
		["ana", "cy"],
	)
})

test("the week keeps each member's newest public rating, newest first", () => {
	const row = (handle: string, at: number, kind: "rated" | "finished" = "rated"): WeekRow => ({
		handle,
		avatar: null,
		id: `${kind}:${handle}:${at}`,
		kind,
		at,
		items: [{ title: "T", poster: "/p.jpg", score: 8, href: "/movie/1-t" }],
	})
	const newest = newestRated([
		row("a", 10),
		row("b", 30),
		row("c", 20, "finished"),
		row("d", 40),
		row("d", 35),
	])
	assert.deepEqual(
		newest.map((r) => [r.handle, r.at]),
		[
			["d", 40],
			["b", 30],
			["a", 10],
		],
	)
})
