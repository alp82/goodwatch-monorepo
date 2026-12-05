// The dice's measured table (domain/start-roll/step-deal.ts deals from it): per kind, every word a roll may be made
// of and every pair of them that is full, measured once with the code's own rule (roll-blends.server.ts `fullBlend`).
//
// - Built in the background, once per title snapshot version and UTC day (the roll pool's key), when a page process
//   starts and by the first deal that finds it out of date; the table before keeps dealing meanwhile. A search role
//   never builds it.
// - Until a process has its first table, the deal comes from the roll pool (roll-pool.server.ts), as before.
// - A deal is then lookups and a few triple measurements, each a bit-set walk over one tag's rows.
import type { Ingredient, Kind } from "~/domain/browse/address"
import {
	CHOICE_FLOOR,
	FIRST_WORD_FLOOR,
	SPOKEN_TROPES,
	WRITTEN_FLOOR,
	wordOf,
} from "~/domain/start-roll/blends"
import {
	type DealMedia,
	type StepDeal,
	type StepTable,
	type Word,
	type WordFacts,
	type WrittenMix,
	mayPair,
	partOf,
	tableOf,
} from "~/domain/start-roll/step-deal"
import { TAG_KIND_OF_FAMILY, rollId } from "~/domain/start-roll/roll-id"
import { breathe } from "~/server/browse/breathe"
import { ensureTropes } from "~/server/browse/tropes.server"
import { processRole } from "~/server/role.server"
import { getTitleSnapshot } from "~/server/title-snapshot/index.server"
import {
	type Atlases,
	type Measure,
	canonical,
	fullBlend,
	measure,
	namingAtlases,
	reaches,
} from "./roll-blends.server"

/** A failed build is tried again after this long. */
const RETRY_MS = 30_000
/** Tables for a kept word outside the deal's vocabulary, kept for a while. */
const KEPT_TABLES = 60

export type StepVocabulary = (atlases: Atlases, media: DealMedia) => Record<string, string[]>

export type Steps = StepDeal & {
	key: string
	atlases: Atlases
	/** How long the build took, and how many pairs it measured. */
	ms: number
	pairs: number
}

let current: Steps | null = null
let building: string | null = null
let failedAt = 0

const stepsKey = () => {
	const snapshot = getTitleSnapshot()
	return snapshot ? `${snapshot.version}|${Math.floor(Date.now() / 864e5)}` : null
}

/** A word's facts in one kind, or null when the kind doesn't know it. */
function factsOf(
	atlases: Atlases,
	media: DealMedia,
	word: Word,
	dealt: boolean,
	kept?: Map<string, Measure>,
): (Omit<WordFacts, "first"> & { plenty: boolean }) | null {
	const part = partOf(word)
	const kind = TAG_KIND_OF_FAMILY[part.family]
	const sorted = canonical(atlases, media, [part])
	if (!kind || !sorted) return null
	return {
		kind,
		hue: !!atlases[media].ref(sorted[0]).hue,
		dealt,
		plenty: reaches(measure(atlases, media, sorted, kept), FIRST_WORD_FLOOR),
	}
}

/** The kind a blend of these words is full in, the asked kind first; null when none. */
export function fullIn(
	atlases: Atlases,
	media: Kind,
	words: readonly Word[],
	kept?: Map<string, Measure>,
): Kind | null {
	return fullBlend(atlases, media, words.map(partOf), kept)?.media ?? null
}

/** Whether a blend of these words is full in this very kind. */
export function fullAs(
	atlases: Atlases,
	media: Kind,
	words: readonly Word[],
	kept?: Map<string, Measure>,
): boolean {
	const parts = words.map(partOf)
	const sorted = canonical(atlases, media, parts)
	return (
		!!sorted &&
		sorted.length === parts.length &&
		reaches(measure(atlases, media, sorted, kept), CHOICE_FLOOR)
	)
}

/** The roll's id in a kind, or null when the kind can't name the blend. */
export function idOf(atlases: Atlases, media: Kind, words: readonly Word[]): string | null {
	const parts = words.map(partOf)
	const sorted = canonical(atlases, media, parts)
	return sorted && sorted.length === parts.length ? rollId(media, sorted) : null
}

async function build(key: string, vocabularyOf: StepVocabulary, written: WrittenSeeds) {
	const started = performance.now()
	const atlases = await namingAtlases()
	await ensureTropes()
	const kept = new Map<string, Measure>()
	let pairs = 0
	const tables = {} as Record<DealMedia, StepTable>
	for (const media of ["movie", "show"] as const) {
		const vocabulary = vocabularyOf(atlases, media)
		const words = new Map<Word, Omit<WordFacts, "first"> & { plenty: boolean }>()
		for (const [family, slugs] of Object.entries(vocabulary))
			for (const slug of slugs) {
				const word = `${family}:${slug}`
				// Tropes are dealt by the ones whose name says itself; the others can still be kept.
				const facts = factsOf(
					atlases,
					media,
					word,
					family !== "trope" || SPOKEN_TROPES.has(slug),
					kept,
				)
				if (facts) words.set(word, facts)
			}
		tables[media] = await tableOf(
			media,
			words,
			(a, b) => {
				pairs++
				return fullIn(atlases, media, [a, b], kept)
			},
			breathe,
		)
	}
	const mixes: WrittenMix[] = []
	for (const seed of written()) {
		const sorted = canonical(atlases, seed.media, seed.parts)
		if (!sorted || !reaches(measure(atlases, seed.media, sorted, kept), WRITTEN_FLOOR)) continue
		// Written or not, the dice only lands on a full roll.
		if (fullIn(atlases, seed.media, sorted.map(wordOf), kept) !== seed.media) continue
		const mix: WrittenMix = {
			id: rollId(seed.media, sorted),
			media: seed.media,
			words: sorted.map(wordOf),
		}
		if (seed.label) mix.label = seed.label
		if (!mixes.some((other) => other.id === mix.id)) mixes.push(mix)
	}
	mixes.sort((a, b) => a.id.localeCompare(b.id))
	const ms = Math.round(performance.now() - started)
	current = { key, atlases, tables, written: mixes, ms, pairs }
	keptTables.clear()
	const partners = (media: DealMedia) =>
		[...tables[media].partners.values()].reduce((sum, list) => sum + list.size, 0) / 2
	console.info(
		`Start page: dice table ready, ${tables.movie.words.size}/${tables.show.words.size} words, ${partners("movie")}/${partners("show")} full pairs of ${pairs} measured, ${mixes.length} written mixes, in ${ms} ms`,
	)
}

export type WrittenSeeds = () => { media: Kind; parts: Ingredient[]; label?: string }[]

/**
 * The table that deals now, or null while a process has none yet (the caller deals from the pool). Starts a build
 * when the table is out of date; never waits for one.
 */
export function readySteps(vocabularyOf: StepVocabulary, written: WrittenSeeds): Steps | null {
	if (processRole() === "search") return null
	const key = stepsKey()
	if (!key) return current
	if (current?.key !== key && building !== key && Date.now() - failedAt > RETRY_MS) {
		building = key
		build(key, vocabularyOf, written)
			.catch((error) => {
				failedAt = Date.now()
				console.error("Start page: building the dice table failed", error)
			})
			.finally(() => {
				if (building === key) building = null
			})
	}
	return current
}

const keptTables = new Map<string, StepTable>()

/**
 * The kind's table with a kept word in it: the table itself when the word is one of its own, else the table with
 * the word's full partners measured now (some hundred measurements, kept for later). Null when the kind doesn't know
 * the word.
 */
export function tableWith(steps: Steps, media: DealMedia, word: Word): StepTable | null {
	const table = steps.tables[media]
	if (table.words.has(word)) return table
	const id = `${media}|${word}`
	const hit = keptTables.get(id)
	if (hit) return hit
	const facts = factsOf(steps.atlases, media, word, false)
	if (!facts) return null
	const partners = new Map<Word, Kind>()
	for (const other of table.words.keys()) {
		if (!mayPair(word, other)) continue
		const landed = fullIn(steps.atlases, media, [word, other])
		if (landed) partners.set(other, landed)
	}
	const { plenty: _, ...rest } = facts
	const out: StepTable = {
		media,
		words: new Map(table.words).set(word, { ...rest, first: false }),
		partners: new Map(table.partners).set(word, partners),
	}
	if (keptTables.size >= KEPT_TABLES) keptTables.clear()
	keptTables.set(id, out)
	return out
}
