// Patterns across members for the Community Overview: who is drawn, the minimum group sizes, and what leaves the
// module (bins of members, never one member's value).
import assert from "node:assert/strict"
import { test } from "node:test"
import { FUN_BINS } from "../../domain/stats/snapshot.ts"
import {
	MIN_FINGERPRINT_SCORES,
	MIN_TROPE_TITLES,
	type Score,
	type TropeCarriers,
	bin,
	keyOf,
	pearson,
	tasteStrips,
	tropeLeaders,
	tropePosters,
} from "./fun.ts"
import { MIN_AVERAGE_MEMBERS, MIN_TITLE_MEMBERS, type Counts } from "./members.ts"

const id = (i: number) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`
const everyone: Counts = () => true
const KEYS = ["romance", "violence", "wonder", "direction"]

/**
 * `members` members who each score `titles` movies; a title's fingerprint rises with its number on every key but the
 * last, and every member scores the titles to follow the key `follows` picks for them.
 */
function room(members: number, titles: number, follows: (m: number) => number) {
	const scores: Score[] = []
	const prints = new Map<string, number[]>()
	for (let t = 0; t < titles; t++) prints.set(`movie-${t}`, [t % 10, (t * 7) % 10, (t * 3) % 10, 5])
	for (let m = 0; m < members; m++)
		for (let t = 0; t < titles; t++) {
			const print = prints.get(`movie-${t}`)!
			scores.push({
				userId: id(m),
				type: "movie",
				tmdbId: t,
				score: Math.max(1, Math.min(10, 1 + print[follows(m)])),
			})
		}
	return { scores, prints }
}

test("pearson and the bins: values past the reach land in the end bins", () => {
	assert.equal(pearson([1, 2, 3], [2, 4, 6]), 1)
	assert.equal(pearson([1, 1, 1], [1, 2, 3]), null)
	const bins = bin([-1, -0.7, 0, 0.7, 1])
	assert.equal(bins.length, FUN_BINS)
	assert.equal(bins[0], 2)
	assert.equal(bins[FUN_BINS - 1], 2)
	assert.equal(bins[Math.floor(FUN_BINS / 2)], 1)
})

test("taste draws only members who share their Taste, with enough fingerprinted scores, and needs 25 of them", () => {
	const { scores, prints } = room(MIN_AVERAGE_MEMBERS, MIN_FINGERPRINT_SCORES, () => 0)
	const worded = (k: string) => k !== "direction"
	const strips = tasteStrips(scores, everyone, prints, KEYS, worded)
	assert.ok(strips)
	assert.equal(strips.members, MIN_AVERAGE_MEMBERS)
	assert.equal(strips.strips[0].key, "romance", "everyone's scores follow romance")
	assert.equal(strips.strips[0].rewards, 1)
	assert.ok(
		strips.strips.every((s) => s.key !== "direction"),
		"craft attributes have no sentence",
	)
	assert.equal(
		strips.strips[0].bins.reduce((a, b) => a + b, 0),
		MIN_AVERAGE_MEMBERS,
		"bins count members",
	)
	const hidden: Counts = (userId, part) => part !== "taste" || userId !== id(0)
	assert.equal(tasteStrips(scores, hidden, prints, KEYS, worded), null, "one member less, too few")
	const short = room(MIN_AVERAGE_MEMBERS, MIN_FINGERPRINT_SCORES - 1, () => 0)
	assert.equal(tasteStrips(short.scores, everyone, short.prints, KEYS, worded), null)
})

test("taste shows the shared, the splitting and the punished attribute", () => {
	// Half the room follows violence, half its opposite; everyone follows romance; nobody rewards wonder.
	const { scores, prints } = room(30, 40, (m) => (m % 2 ? 1 : 0))
	for (const s of scores) {
		const m = Number(s.userId.slice(-2))
		const print = prints.get(keyOf(s))!
		s.score = 4 + print[0] * 0.6 + (m % 2 ? print[1] : 9 - print[1]) * 0.25 - print[2] * 0.2
	}
	const strips = tasteStrips(scores, everyone, prints, KEYS, () => true)
	assert.ok(strips)
	assert.deepEqual(
		strips.strips.map((s) => [s.key, s.role]),
		[
			["romance", "shared"],
			["violence", "split"],
			["wonder", "punished"],
		],
	)
})

/** A catalog of tropes as fixed title sets, every title played straight unless named. */
function carriers(titles: number[], bent: number[] = []): TropeCarriers {
	const keys = new Set(titles.map((t) => `movie-${t}`))
	return {
		has: (k) => keys.has(k),
		straight: (k) => keys.has(k) && !bent.some((b) => k === `movie-${b}`),
	}
}

test("tropes: the one members score above their usual and the one below, with straight, widely scored posters", () => {
	const scores: Score[] = []
	const up = Array.from({ length: MIN_TROPE_TITLES }, (_, i) => i)
	const down = Array.from({ length: MIN_TROPE_TITLES }, (_, i) => 100 + i)
	const plain = Array.from({ length: 20 }, (_, i) => 200 + i)
	for (let m = 0; m < MIN_AVERAGE_MEMBERS; m++) {
		for (const t of up) scores.push({ userId: id(m), type: "movie", tmdbId: t, score: 9 })
		for (const t of down) scores.push({ userId: id(m), type: "movie", tmdbId: t, score: 3 })
		for (const t of plain) scores.push({ userId: id(m), type: "movie", tmdbId: t, score: 6 })
	}
	const tropes = [
		{ id: "Up", carriers: carriers(up, [0]) },
		{ id: "Down", carriers: carriers(down) },
	]
	const leaders = tropeLeaders(scores, tropes)
	assert.ok(leaders)
	assert.equal(leaders.up.id, "Up")
	assert.equal(leaders.down.id, "Down")
	assert.equal(leaders.up.above, 1)
	assert.equal(leaders.down.above, 0)
	assert.equal(leaders.up.members, MIN_AVERAGE_MEMBERS)
	assert.ok(
		!leaders.up.keys.includes("movie-0"),
		"a title that bends the trope is no poster for it",
	)
	assert.equal(leaders.up.keys.length, MIN_TROPE_TITLES - 1)
	// One member fewer and no trope has enough members.
	const fewer = scores.filter((s) => s.userId !== id(0))
	assert.equal(tropeLeaders(fewer, tropes), null)
})

test("trope posters need ten members who scored them", () => {
	const scores: Score[] = []
	const up = Array.from({ length: MIN_TROPE_TITLES }, (_, i) => i)
	const down = Array.from({ length: MIN_TROPE_TITLES }, (_, i) => 100 + i)
	for (let m = 0; m < MIN_AVERAGE_MEMBERS; m++) {
		for (const t of up) scores.push({ userId: id(m), type: "movie", tmdbId: t, score: 9 })
		for (const t of down) scores.push({ userId: id(m), type: "movie", tmdbId: t, score: 3 })
		for (let t = 0; t < 20; t++)
			scores.push({ userId: id(m), type: "movie", tmdbId: 200 + t, score: 6 })
	}
	// A title only a few members scored, but scored higher than their usual.
	for (let m = 0; m < MIN_TITLE_MEMBERS - 1; m++)
		scores.push({ userId: id(m), type: "movie", tmdbId: 50, score: 10 })
	const leaders = tropeLeaders(scores, [
		{ id: "Up", carriers: carriers([...up, 50]) },
		{ id: "Down", carriers: carriers(down) },
	])
	assert.ok(leaders)
	assert.ok(!leaders.up.keys.includes("movie-50"))
})

test("trope posters: movies first, one per franchise, four at most", () => {
	const named = new Map(
		[
			["show-1", "The Wire"],
			["movie-1", "Alien"],
			["movie-2", "Aliens"],
			["movie-3", "Alien: Covenant"],
			["movie-4", "The Thing"],
			["movie-5", "Heat"],
			["movie-6", "Jaws"],
		].map(([k, t]) => [
			k,
			{ type: k.split("-")[0] as "movie" | "show", tmdbId: 1, title: t, year: null, poster: null },
		]),
	)
	assert.deepEqual(
		tropePosters([...named.keys()], named).map((t) => t.title),
		["Alien", "Aliens", "The Thing", "Heat"],
	)
})
