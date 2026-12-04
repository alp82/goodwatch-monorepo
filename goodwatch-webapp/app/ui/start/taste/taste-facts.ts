// What the start page knows about titles for the taste read (domain/taste-read.ts): their fingerprint scores and the
// moods, themes, styles, genres and country they belong to, read from /api/start/taste-facts. One store for the page:
// a title is asked for once however many parts ask, and what was read is kept for the page's life.
//
// Framework-free: `subscribeTasteFacts` and `tasteFactsVersion` are what a component watches (useTaste.ts).
import type { TitleRef } from "../../../domain/start-roll/roll.ts"
import type { TasteFact, TasteFacts } from "../../../domain/taste-read.ts"

/** Everything read so far. Changed in place; `tasteFactsVersion` moves with it. */
export const TASTE_FACTS: TasteFacts = { traits: [], titles: {} }

/** Titles asked for in one request. */
const PER_REQUEST = 100
/** ms before a failed read is tried once more. */
const RETRY_MS = 500

/** Titles the catalog doesn't know: not asked again. */
const unknown = new Set<TitleRef>()
/** Titles whose read failed twice: asked again the next time they are asked for. */
const failed = new Set<TitleRef>()
const asking = new Map<TitleRef, Promise<void>>()
let version = 0
const listeners = new Set<() => void>()

const told = () => {
	version++
	for (const listener of listeners) listener()
}

async function read(refs: readonly TitleRef[]): Promise<void> {
	const response = await fetch(`/api/start/taste-facts?ids=${refs.join(",")}`)
	if (!response.ok) throw new Error(`taste facts ${response.status}`)
	const data = (await response.json()) as {
		traits?: string[]
		titles?: Record<string, TasteFact>
	}
	// While the server's catalog loads it knows no title yet, and says so by letting nothing keep its answer: a title
	// missing from such an answer is asked for again, not taken for unknown.
	const settled = !/no-store/i.test(response.headers.get("Cache-Control") ?? "")
	if (data.traits?.length) TASTE_FACTS.traits = data.traits
	let waiting = false
	for (const ref of refs) {
		const fact = data.titles?.[ref]
		if (fact) TASTE_FACTS.titles[ref] = fact
		else if (settled) unknown.add(ref)
		else waiting = true
	}
	if (waiting) throw new Error("taste facts: the catalog is still loading")
}

const later = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Done when the facts of these titles are there (or known to be missing). A failed read is tried once more; a
 * second failure rejects, and the next call asks again.
 */
export function ensureTasteFacts(refs: readonly TitleRef[]): Promise<void> {
	const missing = [
		...new Set(
			refs.filter((ref) => !TASTE_FACTS.titles[ref] && !unknown.has(ref) && !asking.has(ref)),
		),
	]
	for (let i = 0; i < missing.length; i += PER_REQUEST) {
		const batch = missing.slice(i, i + PER_REQUEST)
		for (const ref of batch) failed.delete(ref)
		const ask = read(batch)
			.catch(() => later(RETRY_MS).then(() => read(batch)))
			.catch((error) => {
				for (const ref of batch) failed.add(ref)
				throw error
			})
			.finally(() => {
				for (const ref of batch) asking.delete(ref)
				told()
			})
		for (const ref of batch) asking.set(ref, ask)
	}
	return Promise.all(refs.flatMap((ref) => asking.get(ref) ?? [])).then(() => {})
}

/** The facts of these titles have been read (a title the catalog doesn't know counts as read). */
export const tasteFactsKnown = (refs: readonly TitleRef[]) =>
	refs.every((ref) => !!TASTE_FACTS.titles[ref] || unknown.has(ref))

/** One of these titles' facts couldn't be read. */
export const tasteFactsFailed = (refs: readonly TitleRef[]) => refs.some((ref) => failed.has(ref))

/** These titles are asked for again by the next `ensureTasteFacts`. */
export function forgetTasteFactsFailure(refs: readonly TitleRef[]): void {
	for (const ref of refs) failed.delete(ref)
}

export const subscribeTasteFacts = (listener: () => void) => {
	listeners.add(listener)
	return () => {
		listeners.delete(listener)
	}
}

/** Moves whenever facts (or a failure) arrive. */
export const tasteFactsVersion = () => version

/** For tests: the store as a new page has it. */
export function resetTasteFacts(): void {
	TASTE_FACTS.traits = []
	TASTE_FACTS.titles = {}
	unknown.clear()
	failed.clear()
	asking.clear()
	version = 0
}
