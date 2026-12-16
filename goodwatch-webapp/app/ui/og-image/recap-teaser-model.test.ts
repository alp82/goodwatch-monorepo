import assert from "node:assert/strict"
import { test } from "node:test"
import { DEFAULT_VISIBILITY, setOptOut } from "../../domain/profile.ts"
import { RECAP_VERSION, type RecapData, recapFor } from "../../server/recap/model.ts"
import { buildRecapTeaserContent } from "./recap-teaser-model.ts"

const sampleRecap = (over: Partial<RecapData> = {}): RecapData => ({
	v: RECAP_VERSION,
	year: 2026,
	short: false,
	scored: 34,
	minutes: 2647,
	episodes: 14,
	months: [0, 3, 3, 3, 1, 1, 1, 1, 3, 12, 4, 2],
	genre: { name: "Comedy", count: 19, last: 23, keys: ["movie:1327819"] },
	back: { oldest: { key: "movie:14136", year: 1968 }, decades: [], countries: ["LV"] },
	surprise: null,
	top5: [
		{ key: "show:1396", score: 10 },
		{ key: "show:105248", score: 9 },
	],
	shows: { count: 3, keys: ["show:63351"] },
	people: { kind: "solo" },
	badges: [],
	personality: null,
	hotTake: null,
	decade: {
		decade: 2020,
		count: 19,
		average: 2014,
		decades: [
			[2010, 5],
			[2020, 19],
		],
	},
	passport: {
		countries: 16,
		languages: 6,
		stamps: [{ code: "US", count: 28 }],
		abroad: { code: "GB", count: 5 },
		home: "DE",
	},
	trope: null,
	gem: null,
	fast: null,
	streak: null,
	onlyTen: { key: "show:1396", everyone: 9.3 },
	centurion: null,
	again: null,
	runtime: null,
	critics: null,
	moods: null,
	anime: null,
	budget: null,
	cheapGem: null,
	priciest: null,
	boxOffice: null,
	littleFilm: null,
	blockbuster: null,
	...over,
})

/** The story cards a signed-out visitor sees, as the OG route passes them. */
const guestCards = (data: RecapData, visibility = DEFAULT_VISIBILITY) =>
	recapFor(data, { viewer: "guest", visibility, twinVisible: false })?.cards ?? []
const build = (data: RecapData, visibility = DEFAULT_VISIBILITY) =>
	buildRecapTeaserContent("ana", data, visibility, guestCards(data, visibility))

test("builds Year-in-Numbers teaser rows from real saved recap stats without revealing the #1 title", () => {
	const data = sampleRecap()
	const content = buildRecapTeaserContent("alperortac", data, DEFAULT_VISIBILITY, guestCards(data))
	assert.ok(content)
	assert.equal(content.kind, "recap-teaser")
	assert.equal(content.handle, "alperortac")
	assert.equal(content.year, 2026)
	assert.equal(content.cardCount, guestCards(data).length)
	assert.deepEqual(content.lines, [
		{ n: "34", words: "titles scored" },
		{ n: "16", words: "countries" },
		{ n: "12", words: "titles in October", short: "in October" },
	])
	assert.doesNotMatch(JSON.stringify(content), /1396|Breaking Bad|105248|onlyTen/i)
})

test("returns null when profile is opted out or recap has no scored titles", () => {
	assert.equal(build(sampleRecap(), setOptOut(DEFAULT_VISIBILITY, true)), null)
	assert.equal(build(sampleRecap({ scored: 0 })), null)
})

test("a full recap without a passport falls back to hours, then decades, as the story shows them", () => {
	const noPassport = sampleRecap({ passport: null, minutes: 900 })
	assert.deepEqual(build(noPassport)?.lines, [
		{ n: "34", words: "titles scored" },
		{ n: "15", words: "hours watched" },
		{ n: "12", words: "titles in October", short: "in October" },
	])
	assert.deepEqual(build(noPassport, { ...DEFAULT_VISIBILITY, hours: "me" })?.lines, [
		{ n: "34", words: "titles scored" },
		{ n: "2", words: "decades explored" },
		{ n: "12", words: "titles in October", short: "in October" },
	])
})

test("a short recap teases only figures its short story shows: no countries, decades or peak month", () => {
	const short = sampleRecap({
		scored: 12,
		short: true,
		minutes: 900,
		months: [0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0],
	})
	const withHours = build(short)
	assert.equal(withHours?.cardCount, 3)
	assert.deepEqual(withHours?.lines, [
		{ n: "12", words: "titles scored" },
		{ n: "15", words: "hours watched" },
	])
	assert.deepEqual(build(short, { ...DEFAULT_VISIBILITY, hours: "me" })?.lines, [
		{ n: "12", words: "titles scored" },
	])
})
