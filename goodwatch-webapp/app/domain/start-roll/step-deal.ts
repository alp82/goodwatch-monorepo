// The dice's deal (docs/implementation/start-page-redesign.md, "The deal"): a roll is built tag by tag, and each step
// only picks words that keep the roll full, so the dice never lands on a thin roll. Pure and seeded: the server hands
// in its measured table (server/start-page/roll-steps.server.ts) and a random source.
//
// 1. About one roll in four is a written mix (a blend somebody named), drawn directly.
// 2. The rest: the roll's kind (movies about seven in ten, else shows), then a first word, its kind drawn by weight so
//    the many tropes don't take over, among the words that alone have plenty of titles and many full partners.
// 3. A second word among the first's full partners (the pair is full in the roll's kind, else the other kind, else
//    both: the roll is whatever kind it is full in, and its label says so). The pair needs a colored word.
// 4. With THIRD_CHANCE a third word among the words that are full partners of both, broad kinds preferred; the triple
//    is measured, and the first full one stays. No full triple, or the coin says no: the roll keeps two tags.
//
// No roll twice in a deal or among the rolls left out, and a roll shares no word with the one before it. A kept tag is
// the first word of every roll. The same seed over the same table deals the same rolls.
import type { Family, Ingredient, Kind } from "~/domain/browse/address"
import { mayJoin } from "./blends"
import type { RollTagKind } from "./roll"
import { TAG_KIND_OF_FAMILY } from "./roll-id"

/** A word of the deal: "mood:cozy". */
export type Word = string
/** The kinds the deal draws rolls of; a pair or a triple may be full only in both together ("all"). */
export type DealMedia = "movie" | "show"

export const partOf = (word: Word): Ingredient => {
	const cut = word.indexOf(":")
	return { family: word.slice(0, cut) as Family, slug: word.slice(cut + 1) }
}

/** A share of the deal's rolls that are a written mix, drawn directly. */
export const WRITTEN_SHARE = 0.25
/** A share of the built rolls that are movies (today's pool: 72 %); the rest shows. */
export const MOVIE_SHARE = 0.7
/** How often a built roll tries for a third word (tuned so about half the dealt rolls have three tags). */
export const THIRD_CHANCE = 0.9
/** How many third words a roll measures before it stays at two tags. */
export const THIRD_TRIES = 12
/** A first word needs this many full partners in its kind (fewer: a narrow word, never drawn first). */
export const MIN_PARTNERS = 8
/** A second word is drawn among the pairs full in the roll's own kind while there are this many. */
export const OWN_PARTNERS = 4
/** How many times a roll is drawn again when it can't be finished or was dealt already. */
const ATTEMPTS = 40

/** The kinds' weights per step. The first and second: balanced, so 90 tropes count as one kind; the third: broad first. */
export const FIRST_WEIGHTS: Record<RollTagKind, number> = {
	mood: 3,
	genre: 2,
	trope: 2,
	era: 1,
	place: 1,
	theme: 1,
	style: 1,
}
export const SECOND_WEIGHTS: Record<RollTagKind, number> = {
	mood: 3,
	genre: 3,
	trope: 2,
	era: 1.5,
	place: 1,
	theme: 1.5,
	style: 1,
}
export const THIRD_WEIGHTS: Record<RollTagKind, number> = {
	mood: 3,
	genre: 3,
	theme: 2,
	style: 2,
	era: 1,
	trope: 1,
	place: 0.5,
}

/** What the deal knows of a word in one kind. */
export type WordFacts = {
	kind: RollTagKind
	/** It has a color of its own (a roll needs one: the room is lit by it). */
	hue: boolean
	/** It may be dealt (a kept word may be one that isn't: a trope without a spoken name, a place nobody deals). */
	dealt: boolean
	/** Plenty of titles alone and at least MIN_PARTNERS full partners: a roll may start on it. */
	first: boolean
}

/** One kind's measured table. */
export interface StepTable {
	media: DealMedia
	words: ReadonlyMap<Word, WordFacts>
	/** Each word's full partners, with the kind their pair is full in (the table's own first, then the other, then both). */
	partners: ReadonlyMap<Word, ReadonlyMap<Word, Kind>>
}

/** A blend somebody named that is full. `label`: its hand-written name (Browse's curated blends go by Browse's). */
export type WrittenMix = { id: string; media: Kind; words: readonly Word[]; label?: string }

export type DealtRoll = {
	id: string
	media: Kind
	words: Word[]
	/** A written mix (drawn directly, or built and found to be one). */
	written: boolean
	/** A written mix's own name. */
	label?: string
}

/** Whether two words may stand as a pair (and a trope only with words that aren't tropes). */
export const mayPair = (a: Word, b: Word) => {
	const x = partOf(a)
	const y = partOf(b)
	return !(x.family === "trope" && y.family === "trope") && mayJoin([x], y)
}

/** Whether a third word may join a pair: the same rules, one trope at most, and never three moods. */
export const mayAdd = (pair: readonly Word[], word: Word) => {
	const part = partOf(word)
	const parts = pair.map(partOf)
	const same = parts.filter((p) => p.family === part.family).length
	return (part.family === "trope" ? same === 0 : same < 2) && mayJoin(parts, part)
}

export const kindOfWord = (word: Word): RollTagKind | null =>
	TAG_KIND_OF_FAMILY[partOf(word).family] ?? null

/** One of the items, each as likely as its kind's weight over its kind's count (so a kind's weight is the kind's share). */
function pickByKind(
	words: readonly Word[],
	weights: Record<RollTagKind, number>,
	random: () => number,
): Word | null {
	const byKind = new Map<RollTagKind, Word[]>()
	for (const word of words) {
		const kind = kindOfWord(word)
		if (!kind || !weights[kind]) continue
		const list = byKind.get(kind)
		if (list) list.push(word)
		else byKind.set(kind, [word])
	}
	let total = 0
	for (const kind of byKind.keys()) total += weights[kind]
	if (!total) return null
	let at = random() * total
	for (const [kind, list] of byKind) {
		at -= weights[kind]
		if (at < 0) return list[Math.floor(random() * list.length)]
	}
	const last = [...byKind.values()].at(-1) ?? []
	return last[Math.floor(random() * last.length)] ?? null
}

/** The first `most` words in a weighted random order: each next one drawn as `pickByKind` draws. */
function orderByKind(
	words: readonly Word[],
	weights: Record<RollTagKind, number>,
	random: () => number,
	most: number,
): Word[] {
	const left = [...words]
	const out: Word[] = []
	while (left.length && out.length < most) {
		const word = pickByKind(left, weights, random)
		if (!word) break
		out.push(word)
		left.splice(left.indexOf(word), 1)
	}
	return out
}

/**
 * A kind's table from its words: every pair that may stand (`mayPair`) is measured once by `pairOf` (the kind the
 * pair is full in, or null), and a word may come first when it has `plenty` of titles alone and MIN_PARTNERS full
 * partners. `pause` lets a long build give way to requests now and then.
 */
export async function tableOf(
	media: DealMedia,
	words: ReadonlyMap<Word, Omit<WordFacts, "first"> & { plenty: boolean }>,
	pairOf: (a: Word, b: Word) => Kind | null,
	pause: () => Promise<void> = async () => {},
): Promise<StepTable> {
	const list = [...words.keys()].sort()
	const partners = new Map<Word, Map<Word, Kind>>(list.map((word) => [word, new Map()]))
	for (let i = 0; i < list.length; i++) {
		for (let j = i + 1; j < list.length; j++) {
			const [a, b] = [list[i], list[j]]
			if (!mayPair(a, b)) continue
			await pause()
			const landed = pairOf(a, b)
			if (!landed) continue
			partners.get(a)?.set(b, landed)
			partners.get(b)?.set(a, landed)
		}
	}
	const facts = new Map<Word, WordFacts>()
	for (const word of list) {
		const { plenty, ...rest } = words.get(word) as Omit<WordFacts, "first"> & { plenty: boolean }
		let dealt = 0
		for (const partner of partners.get(word)?.keys() ?? []) if (words.get(partner)?.dealt) dealt++
		facts.set(word, { ...rest, first: plenty && dealt >= MIN_PARTNERS })
	}
	return { media, words: facts, partners }
}

export type StepDeal = {
	tables: Record<DealMedia, StepTable>
	written: readonly WrittenMix[]
}

export type StepDealOptions = {
	random: () => number
	count: number
	/** Roll ids to leave out: what the page has shown and holds. */
	exclude?: ReadonlySet<string>
	/** The words of the roll before the deal's first (the last one the page holds). */
	previous?: readonly Word[]
	/** Only rolls drawn in this kind (a roll still lands where it is full). */
	media?: DealMedia
	/** A kept tag: the first word of every roll, in this kind. No written mixes are drawn directly. */
	keep?: { word: Word; media: DealMedia }
	/** The roll's id, or null when the kind can't name the blend. */
	idOf: (media: Kind, words: readonly Word[]) => string | null
	/** Whether a triple is full in this kind. */
	tripleOf: (media: Kind, words: readonly Word[]) => boolean
}

/**
 * `count` rolls, each full. Fewer when the table runs out (a kept word with few partners). With `keep` each roll has
 * the kept word.
 */
export function dealSteps(deal: StepDeal, options: StepDealOptions): DealtRoll[] {
	const { random, keep } = options
	const exclude = options.exclude ?? new Set<string>()
	const taken = new Set<string>()
	const out: DealtRoll[] = []
	/** First words of this deal: drawn again only when nothing else finishes a roll. */
	const firsts = new Set<Word>()
	let previous = new Set<Word>(options.previous ?? [])
	const fresh = (word: Word) => word === keep?.word || !previous.has(word)
	const free = (id: string | null): id is string => !!id && !exclude.has(id) && !taken.has(id)
	// A built roll that is a written mix goes by the mix's name.
	const named = new Map(deal.written.map((mix) => [mix.id, mix.label]))
	const builtAs = (id: string, media: Kind, words: Word[]): DealtRoll => {
		if (!named.has(id)) return { id, media, words, written: false }
		const label = named.get(id)
		return label ? { id, media, words, written: true, label } : { id, media, words, written: true }
	}

	const writtenRoll = (): DealtRoll | null => {
		const open = deal.written.filter(
			(mix) =>
				(!options.media || mix.media === options.media) &&
				free(mix.id) &&
				mix.words.every((word) => !previous.has(word)),
		)
		if (!open.length) return null
		const mix = open[Math.floor(random() * open.length)]
		const roll: DealtRoll = { id: mix.id, media: mix.media, words: [...mix.words], written: true }
		if (mix.label) roll.label = mix.label
		return roll
	}

	const builtRoll = (strict: boolean): DealtRoll | null => {
		const media: DealMedia =
			keep?.media ?? options.media ?? (random() < MOVIE_SHARE ? "movie" : "show")
		const table = deal.tables[media]
		let first: Word | null
		if (keep) first = table.words.has(keep.word) ? keep.word : null
		else {
			const starts: Word[] = []
			for (const [word, facts] of table.words)
				if (facts.first && facts.dealt && fresh(word) && !(strict && firsts.has(word)))
					starts.push(word)
			first = pickByKind(starts, FIRST_WEIGHTS, random)
		}
		if (!first) return null
		const firstFacts = table.words.get(first)
		const partners = table.partners.get(first)
		if (!firstFacts || !partners) return null
		const own: Word[] = []
		const elsewhere: Word[] = []
		for (const [word, landed] of partners) {
			const facts = table.words.get(word)
			if (facts?.dealt && fresh(word) && (facts.hue || firstFacts.hue))
				(landed === media ? own : elsewhere).push(word)
		}
		// A narrow word (too few full partners left): drawn again.
		if (!keep && own.length + elsewhere.length < MIN_PARTNERS) return null
		// The roll's own kind first: a pair full only in the other kind or in both is drawn when its own are few.
		const second = pickByKind(
			own.length >= OWN_PARTNERS ? own : [...own, ...elsewhere],
			SECOND_WEIGHTS,
			random,
		)
		if (!second) return null
		const pair = [first, second]
		const pairMedia = partners.get(second) as Kind
		let roll: DealtRoll | null = null
		if (random() < THIRD_CHANCE) {
			const others = table.partners.get(second)
			const thirds: Word[] = []
			for (const word of partners.keys())
				if (
					word !== second &&
					others?.has(word) &&
					table.words.get(word)?.dealt &&
					fresh(word) &&
					mayAdd(pair, word)
				)
					thirds.push(word)
			for (const third of orderByKind(thirds, THIRD_WEIGHTS, random, THIRD_TRIES)) {
				const words = [...pair, third]
				// The third word keeps the pair's kind.
				if (!options.tripleOf(pairMedia, words)) continue
				const id = options.idOf(pairMedia, words)
				if (!free(id)) continue
				roll = builtAs(id, pairMedia, words)
				break
			}
		}
		if (!roll) {
			const id = options.idOf(pairMedia, pair)
			if (free(id)) roll = builtAs(id, pairMedia, pair)
		}
		if (roll) firsts.add(first)
		return roll
	}

	const count = Math.max(0, Math.floor(options.count))
	while (out.length < count) {
		let roll: DealtRoll | null = null
		for (let attempt = 0; attempt < ATTEMPTS && !roll; attempt++) {
			const strict = attempt < ATTEMPTS / 2
			roll = !keep && random() < WRITTEN_SHARE ? writtenRoll() : null
			roll ??= builtRoll(strict)
		}
		if (!roll) break
		taken.add(roll.id)
		previous = new Set(roll.words)
		out.push(roll)
	}
	return out
}
