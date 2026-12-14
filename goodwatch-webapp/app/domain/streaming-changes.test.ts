// Streaming changes (/streaming-changes): how stays become runs, what counts as an arrival, a departure and a move,
// which days a page compares, and the words written from the counts.

import assert from "node:assert/strict"
import { test } from "node:test"
import "../server/title-filter/test-alias.ts"

const {
	runsOf,
	periodsOf,
	throughOf,
	changesOf,
	movesOf,
	changesCopy,
	changeWords,
	periodWords,
	shortPeriodWords,
	COUNTS_START,
} = await import("./streaming-changes.ts")
const { titleKey } = await import("../utils/title-key.ts")

const DAY = 86_400_000
const dec = (d: number) => Date.UTC(2026, 11, d)
const nov = (d: number) => Date.UTC(2026, 10, d)
const NETFLIX = 8
const NETFLIX_ADS = 1796
const HULU = 15
const DISNEY = 337
const RENT_ONLY = 3

const dune = titleKey("movie", 1)
const arcane = titleKey("show", 2)
const heat = titleKey("movie", 3)

const stay = (over: {
	key: number
	service?: number
	landedOn: number
	backfill?: boolean
	droppedOn?: number | null
}) => ({
	service: NETFLIX,
	backfill: false,
	droppedOn: null,
	...over,
})

test("a brand's tiers and a swap of offer type within a day are one run", () => {
	const runs = runsOf([
		stay({ key: dune, landedOn: dec(2), droppedOn: dec(5) }),
		stay({ key: dune, service: NETFLIX_ADS, landedOn: dec(6) }),
	])
	assert.deepEqual(runs, [{ key: dune, brand: "netflix", start: dec(2), arrived: true, end: null }])
})

test("a gap of two days or more is a departure and a new arrival", () => {
	const runs = runsOf([
		stay({ key: dune, landedOn: dec(2), droppedOn: dec(5) }),
		stay({ key: dune, landedOn: dec(7) }),
	])
	assert.equal(runs.length, 2)
	assert.deepEqual(
		runs.map((run) => [run.start, run.end]),
		[
			[dec(2), dec(5)],
			[dec(7), null],
		],
	)
})

test("old catalog never arrives, even when a new offer type starts the same day", () => {
	const runs = runsOf([
		stay({ key: dune, landedOn: nov(1), backfill: true }),
		stay({ key: dune, service: NETFLIX_ADS, landedOn: nov(1) }),
	])
	assert.deepEqual(runs, [
		{ key: dune, brand: "netflix", start: nov(1), arrived: false, end: null },
	])
})

test("services outside the brands are left out", () => {
	assert.deepEqual(runsOf([stay({ key: dune, service: RENT_ONLY, landedOn: dec(2) })]), [])
})

test("the periods: this month to the last day, the same days and the whole month before", () => {
	assert.deepEqual(periodsOf(dec(13)), {
		month: { from: dec(1), to: dec(13) },
		earlier: { from: nov(1), to: nov(13) },
		lastMonth: { from: nov(1), to: nov(30) },
	})
	// The same days stop at the end of a shorter month.
	const march = periodsOf(Date.UTC(2027, 2, 31))
	assert.deepEqual(march.earlier, { from: Date.UTC(2027, 1, 1), to: Date.UTC(2027, 1, 28) })
	// Nothing to compare before the counts start.
	assert.deepEqual(periodsOf(nov(20)), {
		month: { from: nov(1), to: nov(20) },
		earlier: null,
		lastMonth: null,
	})
})

test("the last day with a change, never after today and never before the counts start", () => {
	const runs = runsOf([
		stay({ key: dune, landedOn: dec(9) }),
		stay({ key: arcane, landedOn: nov(2), droppedOn: dec(11) }),
		stay({ key: heat, landedOn: Date.UTC(2026, 9, 1), droppedOn: Date.UTC(2026, 9, 20) }),
	])
	assert.equal(throughOf(runs, dec(13) + 5 * 3600_000), dec(11))
	assert.equal(throughOf(runs, dec(10)), dec(9))
	assert.equal(
		throughOf(runsOf([stay({ key: heat, landedOn: COUNTS_START - DAY })]), dec(13)),
		null,
	)
})

test("counts per service and in total, against the same days of last month", () => {
	const runs = runsOf([
		stay({ key: dune, landedOn: dec(3) }),
		stay({ key: arcane, landedOn: nov(5) }),
		stay({ key: heat, landedOn: nov(2), droppedOn: dec(4) }),
		stay({ key: heat, service: HULU, landedOn: nov(20), droppedOn: nov(25) }),
		stay({ key: arcane, service: HULU, landedOn: nov(1), backfill: true, droppedOn: nov(6) }),
	])
	const changes = changesOf(runs, periodsOf(dec(13)))
	const netflix = changes.brands.find((brand) => brand.slug === "netflix")
	assert.deepEqual(netflix?.month, { arrived: 1, left: 1 })
	assert.deepEqual(netflix?.earlier, { arrived: 2, left: 0 })
	assert.deepEqual(netflix?.lastMonth, { arrived: 2, left: 0 })
	assert.deepEqual(netflix?.arrivedKeys, [dune])
	assert.deepEqual(netflix?.leftKeys, [heat])
	const hulu = changes.brands.find((brand) => brand.slug === "hulu")
	assert.deepEqual(hulu?.month, { arrived: 0, left: 0 })
	assert.deepEqual(hulu?.lastMonth, { arrived: 1, left: 2 })
	assert.deepEqual(changes.total.month, { arrived: 1, left: 1 })
	assert.deepEqual(changes.total.lastMonth, { arrived: 3, left: 2 })
	assert.equal(changes.days.length, 13)
	assert.deepEqual(changes.days[2], { day: dec(3), arrived: 1, left: 0 })
	assert.deepEqual(changes.days[3], { day: dec(4), arrived: 0, left: 1 })
	// A brand with nothing this month or last is left out.
	assert.equal(
		changes.brands.some((brand) => brand.slug === "mubi"),
		false,
	)
})

test("a move: left one service and arrived on another within three days", () => {
	const runs = runsOf([
		stay({ key: dune, service: HULU, landedOn: nov(1), backfill: true, droppedOn: dec(1) }),
		stay({ key: dune, service: DISNEY, landedOn: dec(1) }),
		stay({ key: heat, service: HULU, landedOn: nov(1), backfill: true, droppedOn: dec(2) }),
		stay({ key: heat, service: DISNEY, landedOn: dec(4) }),
		// Too far apart: a departure and an unrelated arrival.
		stay({ key: arcane, service: HULU, landedOn: nov(1), backfill: true, droppedOn: dec(2) }),
		stay({ key: arcane, service: NETFLIX, landedOn: dec(10) }),
	])
	assert.deepEqual(movesOf(runs, { from: dec(1), to: dec(13) }), [
		{ from: "hulu", to: "disney-plus", keys: [dune, heat] },
	])
})

test("the words: periods, changes and the intro written from the counts", () => {
	assert.equal(periodWords({ from: dec(1), to: dec(13) }), "December 1–13")
	assert.equal(periodWords({ from: dec(1), to: dec(1) }), "December 1")
	assert.equal(periodWords({ from: nov(1), to: nov(30) }, true), "November")
	assert.equal(shortPeriodWords({ from: nov(1), to: nov(13) }), "Nov 1–13")
	assert.equal(changeWords(112, 100), "up 12%")
	assert.equal(changeWords(92, 100), "down 8%")
	assert.equal(changeWords(100, 100), "unchanged")
	assert.equal(changeWords(5, 0), null)

	const runs = runsOf([
		stay({ key: dune, service: HULU, landedOn: nov(1), backfill: true, droppedOn: dec(1) }),
		stay({ key: dune, service: DISNEY, landedOn: dec(1) }),
		stay({ key: heat, service: HULU, landedOn: nov(1), backfill: true, droppedOn: dec(2) }),
		stay({ key: heat, service: DISNEY, landedOn: dec(2) }),
		stay({ key: arcane, landedOn: nov(3) }),
		stay({ key: arcane, service: HULU, landedOn: nov(4), droppedOn: nov(9) }),
	])
	const copy = changesCopy(changesOf(runs, periodsOf(dec(13))))
	assert.equal(copy.heading, "What arrived and left on US streaming in December 2026")
	assert.equal(
		copy.title,
		"Streaming changes December 2026: arrived and left in the US | GoodWatch",
	)
	assert.deepEqual(copy.intro, [
		"From December 1–13, 2026, GoodWatch counted 2 arrivals and 2 departures on 3 of the biggest US streaming services.",
		"Disney+ added the most titles (2), and Hulu lost the most (2).",
		"Against the same days of November (November 1–13), arrivals are unchanged and departures up 100%.",
		"2 titles left one service and arrived on another within 3 days; the biggest move was from Hulu to Disney+ (2).",
	])
	assert.ok(copy.description.length <= 170, copy.description)
})

test("the Dataset names the days, the place and the source", async () => {
	const { changesDataset } = await import("./streaming-changes.ts")
	const runs = runsOf([
		stay({ key: dune, landedOn: dec(3) }),
		stay({ key: heat, landedOn: nov(3), droppedOn: dec(5) }),
	])
	const changes = changesOf(runs, periodsOf(dec(13)))
	const ld = changesDataset({
		periods: changes.periods,
		through: dec(13),
		copy: changesCopy(changes),
	})
	assert.equal(ld["@type"], "Dataset")
	assert.equal(ld.temporalCoverage, "2026-11-01/2026-12-13")
	assert.equal(ld.dateModified, "2026-12-13")
	assert.equal(ld.name, "US streaming arrivals and departures, December 1–13, 2026")
	assert.ok(ld.description.length >= 50)
})

test("a jump in arrivals is named, with the service most of them already streamed on", () => {
	const stays = []
	// 60 titles on Hulu since before November arrive on Disney+ on December 1; one more arrived in November.
	for (let id = 100; id < 160; id++) {
		stays.push(
			stay({ key: titleKey("movie", id), service: HULU, landedOn: nov(1), backfill: true }),
		)
		stays.push(stay({ key: titleKey("movie", id), service: DISNEY, landedOn: dec(1) }))
	}
	stays.push(stay({ key: dune, service: DISNEY, landedOn: nov(2) }))
	const changes = changesOf(runsOf(stays), periodsOf(dec(13)))
	const disney = changes.brands.find((brand) => brand.slug === "disney-plus")
	assert.deepEqual(disney?.alsoOn, { slug: "hulu", count: 60 })
	assert.deepEqual(changesCopy(changes).highlights.at(-1), {
		value: 60,
		tone: "arrived",
		slugs: ["disney-plus", "hulu"],
		label: "arrived on Disney+",
		detail: "Against 1 in Nov 1–13. 60 already streamed on Hulu.",
	})
	assert.ok(
		changesCopy(changes).intro.includes(
			"Disney+ added 60 titles, against 1 in the same days of November; 60 of them already streamed on Hulu.",
		),
	)
})

test("a title that left and came back is counted twice but not named as gone", () => {
	const runs = runsOf([
		stay({ key: dune, landedOn: nov(1), backfill: true, droppedOn: dec(2) }),
		stay({ key: dune, landedOn: dec(6) }),
		stay({ key: heat, landedOn: nov(1), backfill: true, droppedOn: dec(3) }),
	])
	const netflix = changesOf(runs, periodsOf(dec(13))).brands.find(
		(brand) => brand.slug === "netflix",
	)
	assert.deepEqual(netflix?.month, { arrived: 1, left: 2 })
	assert.deepEqual(netflix?.leftKeys, [heat])
	assert.deepEqual(netflix?.arrivedKeys, [dune])
})
