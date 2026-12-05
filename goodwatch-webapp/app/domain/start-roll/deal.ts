// The pool's deal: which rolls of the pool a page gets, in what order, while a process has no dice table yet (the dice
// then deals step by step, step-deal.ts). Pure and seeded, so the same seed over the same pool deals the same rolls in
// every process (the start page's loader deals one seed per cache period).
//
// - The rolls take turns by what marks them: a blend somebody named by hand about every third roll, between them a
//   mood with a genre, a trope with something, a place, an era, a theme or style, a blend of three.
// - No tag word comes twice in a deal while another roll is left (two cozy rolls in a row read as a stuck dice).
// - No title leads two rolls of a deal: a roll's first titles are new to the deal.
import type { Family, Ingredient } from "~/domain/browse/address"

/** A small seeded generator (mulberry32 over a string hash). */
export function seededRandom(seed: string): () => number {
	let h = 1779033703 ^ seed.length
	for (let i = 0; i < seed.length; i++) {
		h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
		h = (h << 13) | (h >>> 19)
	}
	h = Math.imul(h ^ (h >>> 16), 2246822507)
	h = Math.imul(h ^ (h >>> 13), 3266489909)
	let a = (h ^ (h >>> 16)) >>> 0
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

export function shuffled<T>(items: readonly T[], random: () => number): T[] {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

/** What a roll takes its turn as. */
export type Turn = "written" | "trope" | "feel" | "theme" | "era" | "place" | "three"

const ALL_TURNS: readonly Turn[] = ["written", "trope", "feel", "theme", "era", "place", "three"]

/** The order of the turns. A deal starts anywhere in it and goes round. */
const TURNS: readonly Turn[] = [
	"written",
	"feel",
	"trope",
	"written",
	"three",
	"place",
	"written",
	"theme",
	"trope",
	"written",
	"era",
	"three",
	"written",
	"feel",
]

/** The turn of a blend nobody named: by its most telling part. */
export function turnOf(parts: readonly Ingredient[]): Turn {
	if (parts.length > 2) return "three"
	const has = (family: Family) => parts.some((part) => part.family === family)
	if (has("trope")) return "trope"
	if (has("country")) return "place"
	if (has("decade")) return "era"
	if (has("theme") || has("style")) return "theme"
	return "feel"
}

/** What a deal reads of a roll. */
export interface Dealable {
	id: string
	turn: Turn
	/** Its tags as words: "mood:cozy", "genre:comedy". */
	words: readonly string[]
	/** The keys of its first titles (the ones a visitor sees first). */
	lead: readonly number[]
}

/** The most rolls one deal holds. */
export const MAX_DEAL = 40

/**
 * `count` rolls of the pool for a seed, after `first` (a member's own rolls, which stay in front and count as dealt).
 * Fewer when the pool runs out. The pool must come in a stable order for the seed to mean anything.
 */
export function dealRolls<T extends Dealable>(
	pool: readonly T[],
	options: {
		seed: string
		count: number
		/** Roll ids to leave out: what the page has shown already. */
		exclude?: ReadonlySet<string>
		first?: readonly T[]
	},
): T[] {
	const random = seededRandom(options.seed)
	const buckets = new Map<Turn, T[]>(ALL_TURNS.map((turn) => [turn, []]))
	for (const roll of shuffled(pool, random)) buckets.get(roll.turn)?.push(roll)

	const first = options.first ?? []
	const picked: T[] = [...first]
	const ids = new Set<string>([...(options.exclude ?? []), ...first.map((roll) => roll.id)])
	const words = new Set<string>(first.flatMap((roll) => roll.words))
	const leads = new Set<number>(first.flatMap((roll) => roll.lead))
	const fits = (roll: T, strict: boolean) =>
		!ids.has(roll.id) &&
		!roll.lead.some((key) => leads.has(key)) &&
		(!strict || !roll.words.some((word) => words.has(word)))
	const take = (turn: Turn, strict: boolean): T | null => {
		const bucket = buckets.get(turn) ?? []
		const at = bucket.findIndex((roll) => fits(roll, strict))
		if (at < 0) return null
		const [roll] = bucket.splice(at, 1)
		ids.add(roll.id)
		for (const word of roll.words) words.add(word)
		for (const key of roll.lead) leads.add(key)
		return roll
	}

	const start = Math.floor(random() * TURNS.length)
	const count = Math.max(0, Math.min(MAX_DEAL, Math.floor(options.count)))
	const want = first.length + count
	let misses = 0
	for (let i = 0; picked.length < want && misses < TURNS.length; i++) {
		const turn = TURNS[(start + i) % TURNS.length]
		// The turn's own rolls first; a turn that ran dry gives its place to the next one that has any. Strict first
		// (no word twice in the deal), then any roll whose first titles are new.
		const order = [turn, ...ALL_TURNS.filter((other) => other !== turn)]
		let roll: T | null = null
		for (const strict of [true, false]) {
			for (const candidate of order) {
				roll = take(candidate, strict)
				if (roll) break
			}
			if (roll) break
		}
		if (roll) {
			picked.push(roll)
			misses = 0
		} else misses++
	}
	return picked
}

/** How often one of a member's own rolls leads their page: about every other view. */
export const OWN_LEAD = 0.5

/**
 * A member's own rolls among a deal, so they don't lead every view in the same order: shuffled, one of them first with
 * `OWN_LEAD` (else the deal's first roll leads), the others at random places after the deal's first.
 */
export function placeOwn<T>(own: readonly T[], dealt: readonly T[], random: () => number): T[] {
	const mine = shuffled(own, random)
	const lead = mine.length && random() < OWN_LEAD ? mine.splice(0, 1) : []
	const out = [...lead, ...dealt]
	// The deal's first roll keeps its place: it is the one the page draws whole when no own roll leads.
	const from = Math.min(out.length, lead.length + 1)
	for (const roll of mine)
		out.splice(from + Math.floor(random() * (out.length - from + 1)), 0, roll)
	return out
}
