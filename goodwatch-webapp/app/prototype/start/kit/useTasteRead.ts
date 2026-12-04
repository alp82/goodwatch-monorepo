// PROTOTYPE (start page, round 7) - throwaway, never merge. The kit's taste read as a hook, and the facts behind it.
// The facts (what the title snapshot says a title is like) are read from `/prototype/start-y-taste` (GET, free,
// nothing stored; variant y's route, reused as it stands: the read needs nothing it doesn't answer), once per title
// however many ask, and kept for the page's life in one store every variant shares. The read itself is
// taste-read.ts: always two or three diverse traits from the first loved title on.
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import {
	NO_TASTE,
	type TasteFact,
	type TasteFacts,
	type TasteRanked,
	type TasteRead,
	has,
	rankFor,
	readTaste,
	strengthOf,
	traitsOf,
} from "./taste-read"
import { type RecKey, type SparkTitle, recKey } from "./types"

// ---------------------------------------------------------------------------------------------------------
// The facts store

/** Everything read so far. Changed in place; `useTasteFactsVersion` moves with it. */
export const TASTE_FACTS: TasteFacts = { traits: [], titles: {} }
/** Titles the snapshot doesn't know: not asked again. */
const unknown = new Set<RecKey>()
/** Titles whose read failed twice: asked again by `retry` (or the next time they are asked for). */
const failed = new Set<RecKey>()
const asking = new Map<RecKey, Promise<void>>()
let version = 0
const listeners = new Set<() => void>()

const told = () => {
	version++
	for (const listener of listeners) listener()
}

async function read(keys: readonly RecKey[]): Promise<void> {
	const response = await fetch(`/prototype/start-y-taste?ids=${keys.join(",")}`)
	if (!response.ok) throw new Error(`taste facts ${response.status}`)
	const data = (await response.json()) as { traits: string[]; titles: Record<string, TasteFact> }
	if (data.traits.length) TASTE_FACTS.traits = data.traits
	for (const key of keys) {
		const fact = data.titles[key]
		if (fact) TASTE_FACTS.titles[key] = fact
		else unknown.add(key)
	}
}

/**
 * Done when the facts of these titles are there (or known to be missing). For the loved titles the hook asks by
 * itself; ask here for recommendation candidates before ranking them. A failed read is tried once more; a second
 * failure rejects (and the next call asks again).
 */
export function ensureTasteFacts(keys: readonly RecKey[]): Promise<void> {
	const missing = keys.filter((key) => !TASTE_FACTS.titles[key] && !unknown.has(key) && !asking.has(key))
	for (let i = 0; i < missing.length; i += 200) {
		const batch = missing.slice(i, i + 200)
		for (const key of batch) failed.delete(key)
		const ask = read(batch)
			.catch(() => new Promise<void>((resolve, reject) => setTimeout(() => read(batch).then(resolve, reject), 500)))
			.catch((error) => {
				for (const key of batch) failed.add(key)
				throw error
			})
			.finally(() => {
				for (const key of batch) asking.delete(key)
				told()
			})
		for (const key of batch) asking.set(key, ask)
	}
	return Promise.all(keys.flatMap((key) => asking.get(key) ?? [])).then(() => {})
}

/** The facts of these titles have been read (a title the snapshot doesn't know counts as read). */
export const tasteFactsKnown = (keys: readonly RecKey[]) =>
	keys.every((key) => !!TASTE_FACTS.titles[key] || unknown.has(key))

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Moves whenever facts arrive: a component that reads TASTE_FACTS reads them again. */
export const useTasteFactsVersion = () =>
	useSyncExternalStore(
		subscribe,
		() => version,
		() => 0,
	)

// ---------------------------------------------------------------------------------------------------------
// The hook

export type UseTasteRead = TasteRead & {
	/** A loved title's facts are on their way (`state` is "loading"; traits and sentence are the read before). */
	reading: boolean
	/** A loved title's facts couldn't be read (twice). The read is of the others; `retry` asks again. */
	failed: boolean
	retry: () => void
	/** The shared facts store (changed in place) and the counter that moves when facts arrive. */
	facts: TasteFacts
	version: number
	/** Reads the facts of more titles (recommendation candidates). Resolves when they are there. */
	ensure: (keys: readonly RecKey[]) => Promise<void>
	/** Whether a title has a trait itself, at the trait's bar. False until its facts are there. */
	has: (titleKey: RecKey, traitKey: string) => boolean
	/** The read's traits a title has itself (trait keys, in the read's order). */
	traitsOf: (titleKey: RecKey) => string[]
	/** How far a title stands above the average title on a trait: to choose the one or two it is strongest in. */
	strengthOf: (titleKey: RecKey, traitKey: string) => number
	/** Candidates (keys, in your order) by how many of the read's traits they have, and which. */
	rankFor: (candidates: readonly RecKey[]) => TasteRanked
}

const NO_KEYS: readonly RecKey[] = []
const LOADING: TasteRead = { ...NO_TASTE, state: "loading" }

/**
 * The taste of the loved titles (oldest first, as the page keeps them): two or three diverse traits and the
 * sentence that says them, from the first loved title on. While a newly loved title's facts are on their way the
 * read before it stays (`state: "loading"`), so the words never blink; each read is handed the one before, so the
 * sentence grows instead of reshuffling. Nothing loved: `state: "empty"`, no traits, an empty sentence.
 */
export function useTasteRead(loved: readonly Pick<SparkTitle, "media_type" | "tmdb_id">[]): UseTasteRead {
	const lovedKey = loved.map(recKey).join(",")
	const keys = useMemo<readonly RecKey[]>(() => (lovedKey ? lovedKey.split(",") : NO_KEYS), [lovedKey])
	const version = useTasteFactsVersion()
	useEffect(() => {
		ensureTasteFacts(keys).catch((error) => console.error("Start prototype: reading the taste facts failed", error))
	}, [keys])

	// The read before: handed to the next one, and shown while facts are on their way.
	const last = useRef<TasteRead>(NO_TASTE)
	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts (or a failure) arrive
	const { known, broke } = useMemo(
		() => ({ known: tasteFactsKnown(keys), broke: keys.some((key) => failed.has(key)) }),
		[keys, version],
	)
	// Worked out once per loved set (not again when other titles' facts arrive: a read leans on the one before, so
	// a second one for the same titles could move words nobody asked to move).
	const read = useMemo<TasteRead>(() => {
		if (!keys.length) return NO_TASTE
		if (!known && !broke) return last.current.state === "empty" ? LOADING : { ...last.current, state: "loading" }
		const next = readTaste(TASTE_FACTS, keys, last.current)
		// Nothing to read from yet (the only loved titles are the ones that failed): still loading.
		return next.state === "empty" && broke ? LOADING : next
	}, [keys, known, broke])
	useEffect(() => {
		if (read.state !== "loading") last.current = read
	}, [read])

	const retry = useCallback(() => {
		for (const key of keys) failed.delete(key)
		ensureTasteFacts(keys).catch((error) => console.error("Start prototype: reading the taste facts failed", error))
	}, [keys])

	// biome-ignore lint/correctness/useExhaustiveDependencies: `version` moves when facts arrive (the store is changed in place)
	return useMemo<UseTasteRead>(
		() => ({
			...read,
			reading: read.state === "loading",
			failed: broke,
			retry,
			facts: TASTE_FACTS,
			version,
			ensure: ensureTasteFacts,
			has: (titleKey, traitKey) => has(TASTE_FACTS, titleKey, traitKey),
			traitsOf: (titleKey) => traitsOf(read, TASTE_FACTS, titleKey),
			strengthOf: (titleKey, traitKey) => strengthOf(TASTE_FACTS, titleKey, traitKey),
			rankFor: (candidates) => rankFor(read, TASTE_FACTS, candidates),
		}),
		[read, broke, retry, version],
	)
}
