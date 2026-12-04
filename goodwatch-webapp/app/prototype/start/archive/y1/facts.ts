// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant y, "It learns you": the facts behind the read.
// What the title snapshot says about a title (its fingerprint scores, and the moods, themes, styles and genres it
// belongs to), read from this variant's own route (routes/prototype.start-y-taste.ts: GET, free, nothing stored),
// kept for the page's life. Asked once per title, however many ask.
import { useSyncExternalStore } from "react"
import type { RecKey } from "~/prototype/start/kit"
import type { Fact, Facts } from "./taste"

/** Everything read so far. Changed in place; `factsVersion` moves with it. */
export const FACTS: Facts = { traits: [], titles: {} }
/** Titles the snapshot doesn't know: not asked again. */
const unknown = new Set<RecKey>()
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
	const data = (await response.json()) as { traits: string[]; titles: Record<string, Fact> }
	if (data.traits.length) FACTS.traits = data.traits
	for (const key of keys) {
		const fact = data.titles[key]
		if (fact) FACTS.titles[key] = fact
		else unknown.add(key)
	}
}

/** Done when the facts of these titles are there (or known to be missing). A failed read is tried once more. */
export function ensureFacts(keys: readonly RecKey[]): Promise<void> {
	const missing = keys.filter((key) => !FACTS.titles[key] && !unknown.has(key) && !asking.has(key))
	if (missing.length) {
		const batches: Promise<void>[] = []
		for (let i = 0; i < missing.length; i += 200) {
			const batch = missing.slice(i, i + 200)
			const ask = read(batch)
				.catch(() => new Promise<void>((resolve, reject) => setTimeout(() => read(batch).then(resolve, reject), 500)))
				.finally(() => {
					for (const key of batch) asking.delete(key)
					told()
				})
			for (const key of batch) asking.set(key, ask)
			batches.push(ask)
		}
	}
	return Promise.all(keys.flatMap((key) => asking.get(key) ?? [])).then(() => {})
}

/** The facts of these titles have been read (a title the snapshot doesn't know counts as read). */
export const factsKnown = (keys: readonly RecKey[]) => keys.every((key) => !!FACTS.titles[key] || unknown.has(key))

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** Moves whenever facts arrive: a component that reads FACTS reads them again. */
export const useFactsVersion = () =>
	useSyncExternalStore(
		subscribe,
		() => version,
		() => 0,
	)
