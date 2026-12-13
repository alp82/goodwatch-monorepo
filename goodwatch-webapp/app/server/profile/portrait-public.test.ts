import assert from "node:assert/strict"
import { test } from "node:test"
import type { EveryoneView, PortraitTitle, SidesView } from "../taste-portrait/view.ts"
import { publicView } from "./portrait-public.ts"

const title = (key: number, mine: number | null): PortraitTitle =>
	({
		key,
		mediaType: "movie",
		anime: false,
		tmdbId: key,
		title: `T${key}`,
		year: 2000,
		poster: "/p.jpg",
		backdrop: null,
		score: 70,
		mine,
		match: mine === null ? 88 : null,
		onMyServices: mine === null ? true : null,
		reasons: mine === null ? ["wit_wordplay"] : [],
		services: mine === null ? [{ id: 8, name: "Netflix", logo_path: "/n.png" }] : null,
	}) as unknown as PortraitTitle

const sides = {
	tab: "sides",
	status: "ready",
	subject: { kind: "member", rated: 50, usual: 7 },
	titles: { 1: title(1, 9), 2: title(2, null), 3: title(3, 8), 4: title(4, null) },
	sides: [
		{
			id: "a",
			name: "Witty sci-fi",
			attributes: [],
			count: 5,
			average: 8,
			here: [1],
			image: 1,
			moods: [],
			edges: [
				{
					id: "e",
					kind: "step",
					name: "x",
					tail: null,
					toward: null,
					why: "",
					average: 8,
					count: 1,
					rated: [3],
					suggestions: [4],
					image: 4,
				},
			],
			moreOfThis: [2],
		},
	],
	headline: null,
	openFirst: "a",
	hasServices: true,
	services: [{ id: 8, name: "Netflix", logo_path: "/n.png" }],
} as unknown as SidesView

test("a public sides view keeps the loved titles and drops suggestions, services and match", () => {
	const view = publicView(sides, true)
	assert.deepEqual(Object.keys(view.titles).sort(), ["1", "3"])
	assert.equal(view.titles[1].mine, 9)
	assert.equal(view.hasServices, false)
	assert.deepEqual(view.services, [])
	assert.deepEqual(view.sides[0].moreOfThis, [])
	assert.deepEqual(view.sides[0].edges[0].suggestions, [])
	assert.equal(view.sides[0].edges[0].image, null)
	assert.equal(view.sides[0].image, 1)
})

test("without the owner's scores, titles carry none and the crowd rows go", () => {
	const everyone = {
		tab: "everyone",
		status: "ready",
		subject: { kind: "member", rated: 50, usual: 7 },
		titles: { 1: title(1, 9) },
		headline: "",
		agreement: 0.5,
		offset: 0,
		counted: 50,
		higher: [{ key: 1, mine: 9, everyone: 60, delta: 3 }],
		lower: [],
		attributes: [],
		genres: [],
	} as unknown as EveryoneView
	const hidden = publicView(everyone, false)
	assert.deepEqual(hidden.higher, [])
	assert.deepEqual(hidden.titles, {})
	assert.equal(publicView(everyone, true).higher.length, 1)
})

// Q75: every portrait list is picked by score (loved, lowest rated, exceptions), so hidden Scores list no title even
// when Seen is visible, and the group sentences lose the averages they quote.
test("without the owner's scores, no portrait list or score-quoting sentence remains", () => {
	const result = publicView(
		{
			...sides,
			sides: sides.sides.map((side) => ({
				...side,
				edges: side.edges.map((edge) => ({
					...edge,
					why: "You've rated 12 titles like this, 6.8 on average. Usually you give 7.4.",
				})),
			})),
		},
		false,
	)
	assert.deepEqual(result.titles, {})
	assert.deepEqual(result.sides[0].here, [])
	assert.equal(result.sides[0].image, null)
	assert.deepEqual(result.sides[0].edges[0].rated, [])
	assert.equal(result.sides[0].edges[0].average, null)
	assert.equal(result.sides[0].edges[0].why, "")
	assert.doesNotMatch(JSON.stringify(result), /6\.8|7\.4/)
	const print = publicView(
		{
			tab: "fingerprint",
			titles: sides.titles,
			mostYou: [1],
			attributes: [
				{ carriers: [1], against: [3], exception: 1, defining: [3], lift: 1.2, vs: 0.4 },
			],
		} as unknown as import("../taste-portrait/view.ts").FingerprintView,
		false,
	)
	assert.deepEqual(print.titles, {})
	assert.deepEqual(print.mostYou, [])
	assert.deepEqual(print.attributes[0].carriers, [])
	assert.deepEqual(print.attributes[0].against, [])
	assert.equal(print.attributes[0].exception, null)
	assert.equal(print.attributes[0].lift, null)
	assert.equal(print.attributes[0].vs, null)
})

test("without the owner's scores, nothing measured from them leaves the everyone view", () => {
	const gap = { key: "drama", label: "Drama", delta: 25 }
	const everyone = {
		tab: "everyone",
		status: "ready",
		subject: { kind: "member", rated: 50, usual: 7 },
		titles: {},
		headline: "You mostly agree with everyone",
		agreement: 0.62,
		offset: 8,
		counted: 50,
		higher: [],
		lower: [],
		attributes: [gap],
		genres: [gap],
		gapGroups: { genres: [gap], traits: [gap] },
	} as unknown as EveryoneView
	const hidden = publicView(everyone, false)
	assert.equal(hidden.headline, "")
	assert.equal(hidden.agreement, 0)
	assert.equal(hidden.offset, 0)
	assert.equal(hidden.counted, 0)
	assert.deepEqual(hidden.attributes, [])
	assert.deepEqual(hidden.genres, [])
	assert.deepEqual(hidden.gapGroups, { genres: [], traits: [] })
	const shown = publicView(everyone, true)
	assert.equal(shown.offset, 8)
	assert.equal(shown.genres.length, 1)
})
