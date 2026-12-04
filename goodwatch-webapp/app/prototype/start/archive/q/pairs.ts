// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant q, "This or that": which two titles stand in the
// duel, and what the choices so far say. Pure (no React, no reads), so the rules can be run on their own.
//
// A pair is two titles of one kind (two movies, or two shows) that most people know at least one of, and that differ,
// so a choice says something:
// 1. The first pair is worlds apart: two of the kit's demo anchors from opposite tastes (Interstellar or Superbad?),
//    picked by the page's seed, so the server draws it too.
// 2. Then the pairs take turns between "narrow" (two well-known titles from the neighbourhood of the picks so far
//    that are unlike each other: which way inside your taste?) and "probe" (one from the neighbourhood against a
//    famous one from far away, in a corner the duel hasn't touched: are you sure?).
// How alike two titles are is read from their fingerprints (the title snapshot's own scores, as z-scores:
// /prototype/start-q-facts), how well known from their number of ratings.
// No title stands in the duel twice, and none that the page shows elsewhere (`taken`).
import type { RecKey, SparkTitle } from "~/prototype/start/kit"

export type Fact = { votes: number; genres: string[]; raw: number[]; z: number[] }
export type Facts = { traits: string[]; titles: Record<RecKey, Fact> }

export type Candidate = {
	key: RecKey
	title: SparkTitle
	/** Where it comes from: a demo anchor (famous by hand), the page's own titles, or the picks so far. */
	source: "anchor" | "page" | "rec"
	/** A rec's match for the taste so far. */
	match?: number
}

export type PairKind = "apart" | "narrow" | "probe"
export type Pair = { left: Candidate; right: Candidate; kind: PairKind }

/** Ratings a title needs to stand in the duel at all, and to be the one "everybody knows" of its pair. */
export const KNOWN = 1_400_000
export const FAMOUS = 3_000_000

/** How well a title that isn't one of the picks has to fit the taste to count as its neighbourhood (a cosine). */
const NEAR = 0.45

/** After this many choices the duel says it has enough (and again after as many more). */
export const ENOUGH = 5

// ---------------------------------------------------------------------------------------------------------
// The first pair: anchors from opposite tastes, by hand (keys of kit/demo-tastes.ts).

const FIRST: readonly (readonly [RecKey, RecKey])[] = [
	["movie:157336", "movie:8363"], // Interstellar / Superbad
	["movie:238", "movie:129"], // The Godfather / Spirited Away
	["movie:694", "movie:313369"], // The Shining / La La Land
	["movie:550", "movie:773"], // Fight Club / Little Miss Sunshine
	["movie:419430", "movie:18785"], // Get Out / The Hangover
	["movie:769", "movie:194"], // GoodFellas / Amélie
	["movie:38", "movie:949"], // Eternal Sunshine of the Spotless Mind / Heat
	["movie:210577", "movie:4935"], // Gone Girl / Howl's Moving Castle
	["movie:329865", "movie:55721"], // Arrival / Bridesmaids
]

/** A number from 0 to 1 for a text: the same text, the same number (the server and the browser agree). */
export function hashOf(text: string): number {
	let hash = 2166136261
	for (let i = 0; i < text.length; i++) {
		hash ^= text.charCodeAt(i)
		hash = Math.imul(hash, 16777619)
	}
	return ((hash >>> 0) % 100000) / 100000
}

export function firstPair(
	anchors: readonly Candidate[],
	seed: string,
	taken: ReadonlySet<RecKey>,
): Pair | null {
	const byKey = new Map(anchors.map((anchor) => [anchor.key, anchor]))
	const free = FIRST.filter(([a, b]) => byKey.has(a) && byKey.has(b) && !taken.has(a) && !taken.has(b))
	if (!free.length) return null
	const from = Math.floor(hashOf(`first:${seed}`) * free.length)
	const [a, b] = free[from]
	// Which one stands left is the seed's call too.
	const swap = hashOf(`side:${seed}`) < 0.5
	const left = byKey.get(swap ? b : a) as Candidate
	const right = byKey.get(swap ? a : b) as Candidate
	return { left, right, kind: "apart" }
}

// ---------------------------------------------------------------------------------------------------------
// Fingerprint math on the z rows

type Vec = number[]

function unit(v: Vec): Vec | null {
	let squares = 0
	for (const x of v) squares += x * x
	if (!squares) return null
	const norm = Math.sqrt(squares)
	return v.map((x) => x / norm)
}

const dot = (a: Vec, b: Vec) => {
	let sum = 0
	for (let i = 0; i < a.length; i++) sum += a[i] * b[i]
	return sum
}

function meanOf(rows: Vec[]): Vec | null {
	if (!rows.length) return null
	const out = new Array<number>(rows[0].length).fill(0)
	for (const row of rows) for (let i = 0; i < out.length; i++) out[i] += row[i] / rows.length
	return out
}

/**
 * The taste the choices make, as the recommendations read it: what the chosen titles are like, minus what the
 * passed-over ones from far away are like. Null without a chosen title the facts know.
 */
export function tasteOf(facts: Facts, chosen: readonly RecKey[], against: readonly RecKey[]): Vec | null {
	const units = (keys: readonly RecKey[]) =>
		keys.flatMap((key) => {
			const fact = facts.titles[key]
			const u = fact ? unit(fact.z) : null
			return u ? [u] : []
		})
	const plus = meanOf(units(chosen))
	if (!plus) return null
	const minus = meanOf(units(against))
	return unit(minus ? plus.map((x, i) => x - 0.5 * minus[i]) : plus)
}

// ---------------------------------------------------------------------------------------------------------
// The next pair

export type DealInput = {
	/** Every title the duel may show, with `taken` still in it. */
	candidates: readonly Candidate[]
	facts: Facts
	/** Dealt before, or on the page elsewhere right now (the results above, the picks on show). */
	taken: ReadonlySet<RecKey>
	chosen: readonly RecKey[]
	/** The passed-over titles that count against (see `countsAgainst`). */
	against: readonly RecKey[]
	/** Every title passed over or skipped so far: a probe looks for a corner away from them too. */
	passed: readonly RecKey[]
	seed: string
}

type Known = Candidate & { fact: Fact; u: Vec; fame: number; show: boolean }

/** How well known a title is, 0 (just known enough) to 1 (everybody). */
const fameOf = (votes: number) =>
	Math.max(0, Math.min(1, Math.log10(Math.max(votes, KNOWN) / KNOWN) / Math.log10(9_000_000 / KNOWN)))

function knownOf(input: DealInput): Known[] {
	const seen = new Set<RecKey>()
	const out: Known[] = []
	for (const candidate of input.candidates) {
		if (seen.has(candidate.key) || input.taken.has(candidate.key)) continue
		seen.add(candidate.key)
		const fact = input.facts.titles[candidate.key]
		const u = fact ? unit(fact.z) : null
		if (!fact || !u || !candidate.title.poster_path) continue
		if (candidate.source !== "anchor" && fact.votes < KNOWN) continue
		out.push({
			...candidate,
			fact,
			u,
			fame: candidate.source === "anchor" ? Math.max(0.5, fameOf(fact.votes)) : fameOf(fact.votes),
			show: candidate.title.media_type === "show",
		})
	}
	return out
}

/** One of the two has to be a title everybody knows. */
const oneFamous = (a: Known, b: Known) =>
	a.source === "anchor" || b.source === "anchor" || Math.max(a.fact.votes, b.fact.votes) >= FAMOUS

/** The pair's sides by the seed, so the "safe" one doesn't always stand left. */
function sided(a: Candidate, b: Candidate, kind: PairKind, seed: string): Pair {
	return hashOf(`side:${seed}:${a.key}:${b.key}`) < 0.5 ? { left: a, right: b, kind } : { left: b, right: a, kind }
}

function best<T>(items: readonly T[], score: (item: T) => number): T | null {
	let top: T | null = null
	let topScore = Number.NEGATIVE_INFINITY
	for (const item of items) {
		const s = score(item)
		if (s > topScore) {
			top = item
			topScore = s
		}
	}
	return top
}

/** Two famous titles as unlike each other as the pool has (and unlike what the duel has shown). */
function apart(pool: Known[], input: DealInput, taste: Vec | null): Pair | null {
	let top: [Known, Known] | null = null
	let topScore = Number.NEGATIVE_INFINITY
	const shown = [...input.chosen, ...input.passed].flatMap((key) => {
		const fact = input.facts.titles[key]
		const u = fact ? unit(fact.z) : null
		return u ? [u] : []
	})
	const fresh = (x: Known) => (shown.length ? Math.max(...shown.map((u) => dot(u, x.u))) : 0)
	for (let i = 0; i < pool.length; i++)
		for (let j = i + 1; j < pool.length; j++) {
			const a = pool[i]
			const b = pool[j]
			if (a.show !== b.show || !oneFamous(a, b)) continue
			const score =
				-dot(a.u, b.u) +
				0.3 * (a.fame + b.fame) -
				0.25 * (fresh(a) + fresh(b)) -
				(taste ? 0.2 * Math.abs(dot(taste, a.u) - dot(taste, b.u)) : 0) +
				0.12 * hashOf(`apart:${input.seed}:${a.key}:${b.key}`)
			if (score > topScore) {
				top = [a, b]
				topScore = score
			}
		}
	return top ? sided(top[0], top[1], "apart", input.seed) : null
}

/** Two well-known titles near the taste and unlike each other: which way inside it? */
function narrow(pool: Known[], input: DealInput, taste: Vec): Pair | null {
	const near = pool
		.map((x) => ({ x, fit: dot(taste, x.u) }))
		.filter(({ x, fit }) => x.source === "rec" || fit >= NEAR)
		.sort((a, b) => b.fit - a.fit)
		.slice(0, 16)
	let top: [Known, Known] | null = null
	let topScore = Number.NEGATIVE_INFINITY
	for (let i = 0; i < near.length; i++)
		for (let j = i + 1; j < near.length; j++) {
			const a = near[i]
			const b = near[j]
			if (a.x.show !== b.x.show || !oneFamous(a.x, b.x)) continue
			const score =
				1.0 * (a.fit + b.fit) -
				0.45 * dot(a.x.u, b.x.u) +
				0.3 * (a.x.fame + b.x.fame) +
				0.08 * hashOf(`narrow:${input.seed}:${a.x.key}:${b.x.key}`)
			if (score > topScore) {
				top = [a.x, b.x]
				topScore = score
			}
		}
	return top ? sided(top[0], top[1], "narrow", input.seed) : null
}

/** One from the taste's neighbourhood against a famous one far from it, in a corner the duel hasn't shown. */
function probe(pool: Known[], input: DealInput, taste: Vec): Pair | null {
	const shown = [...input.chosen, ...input.passed].flatMap((key) => {
		const fact = input.facts.titles[key]
		const u = fact ? unit(fact.z) : null
		return u ? [u] : []
	})
	let top: [Known, Known] | null = null
	let topScore = Number.NEGATIVE_INFINITY
	for (const a of pool) {
		const fit = dot(taste, a.u)
		if (a.source !== "rec" && fit < NEAR) continue
		for (const b of pool) {
			if (a === b || a.show !== b.show || !oneFamous(a, b)) continue
			const far = dot(taste, b.u)
			if (far > 0.05) continue
			const known = shown.length ? Math.max(...shown.map((u) => dot(u, b.u))) : 0
			const score =
				0.7 * fit -
				0.6 * far -
				0.5 * known +
				0.3 * a.fame +
				0.45 * b.fame +
				0.08 * hashOf(`probe:${input.seed}:${a.key}:${b.key}`)
			if (score > topScore) {
				top = [a, b]
				topScore = score
			}
		}
	}
	return top ? sided(top[0], top[1], "probe", input.seed) : null
}

/**
 * The pair after the choices so far. The kinds take turns: the first is worlds apart, then narrow, probe, narrow,
 * probe… When a kind finds no pair (the pool is thin), the next one is tried. Null: nothing is left to ask.
 */
export function nextPair(input: DealInput): Pair | null {
	const pool = knownOf(input)
	if (pool.length < 2) return null
	const taste = tasteOf(input.facts, input.chosen, input.against)
	if (!taste) return apart(pool, input, null)
	const turn = input.chosen.length % 2 === 1 ? [narrow, probe] : [probe, narrow]
	for (const kind of turn) {
		const pair = kind(pool, input, taste)
		if (pair) return pair
	}
	return apart(pool, input, taste)
}

/**
 * Does the passed-over title count against? "I'd rather watch this one" between two neighbours says little about
 * the other; between two worlds it does. So only the pairs dealt as far apart count, and only when the fingerprints
 * agree that they are.
 */
export function countsAgainst(facts: Facts, pair: Pair, chosen: RecKey, passed: RecKey): boolean {
	if (pair.kind === "narrow") return false
	const a = facts.titles[chosen]
	const b = facts.titles[passed]
	const ua = a ? unit(a.z) : null
	const ub = b ? unit(b.z) : null
	// The first pair is far apart by hand: it counts before the facts have arrived.
	if (!ua || !ub) return pair.kind === "apart"
	return dot(ua, ub) < 0.3
}

// ---------------------------------------------------------------------------------------------------------
// What the choices share, in the fingerprint's own words

export type Learned = {
	/** Fingerprint keys the chosen titles are strong in, the most telling first (up to three). */
	toward: string[]
	/** A fingerprint key the passed-over titles from far away are strong in and the chosen ones are not. */
	away: string[]
}

/** Scores that say how a title is made more than what it is like to watch: left out of the line. */
const UNSAID = new Set(["music_centrality"])

/**
 * Honest and cheap: a quality is named only when most of the chosen titles score 6 of 10 or more on it themselves
 * (and their average does), ranked by how far that stands above the average title. `away`: the same for the
 * passed-over titles that count against, where no chosen title has much of it.
 */
export function learnedFrom(facts: Facts, chosen: readonly RecKey[], against: readonly RecKey[]): Learned {
	const rows = (keys: readonly RecKey[]) => keys.flatMap((key) => facts.titles[key] ?? [])
	const plus = rows(chosen)
	const minus = rows(against)
	if (!plus.length) return { toward: [], away: [] }
	const need = Math.max(1, Math.ceil(plus.length * 0.6))
	const toward: { key: string; score: number }[] = []
	const away: { key: string; score: number }[] = []
	facts.traits.forEach((key, k) => {
		if (UNSAID.has(key)) return
		const mean = (list: Fact[], field: "raw" | "z") =>
			list.reduce((sum, fact) => sum + (field === "raw" ? Math.max(0, fact.raw[k] ?? 0) : (fact.z[k] ?? 0)), 0) /
			Math.max(1, list.length)
		const strong = plus.filter((fact) => fact.raw[k] >= 6).length
		const z = mean(plus, "z")
		if (strong >= need && mean(plus, "raw") >= 6 && z >= 0.5)
			toward.push({ key, score: z - (minus.length ? 0.4 * mean(minus, "z") : 0) })
		if (
			minus.length &&
			mean(minus, "raw") >= 6 &&
			minus.every((fact) => fact.raw[k] >= 5) &&
			plus.every((fact) => fact.raw[k] <= 4)
		)
			away.push({ key, score: mean(minus, "z") - z })
	})
	toward.sort((a, b) => b.score - a.score)
	away.sort((a, b) => b.score - a.score)
	return { toward: toward.slice(0, 3).map((x) => x.key), away: away.slice(0, 1).map((x) => x.key) }
}
