// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant t, "The deck": how close titles are to one
// title, read once. The kit's match read (`matchFor`, free and read-only) for a taste of exactly one title: the deck
// asks it for the pile (which cards are the neighbourhood of a loved title, which are far), the picks for the titles
// that were turned down (a pick close to one of those gives way). Kept for the page's life.
import { useEffect, useState } from "react"
import { type RecKey, matchFor } from "~/prototype/start/kit"

const known = new Map<RecKey, Map<RecKey, number>>()
const asking = new Map<string, Promise<void>>()

/** The match of `title` for a taste of `base` alone; undefined while unread, NaN when the catalog can't say. */
export const fitOf = (base: RecKey, title: RecKey): number | undefined => known.get(base)?.get(title)

const missing = (base: RecKey, keys: readonly RecKey[]) => {
	const have = known.get(base)
	return have ? keys.filter((key) => !have.has(key)) : [...keys]
}

function readFits(base: RecKey, keys: readonly RecKey[]): Promise<void> {
	const ask = missing(base, keys)
	if (!ask.length) return Promise.resolve()
	const id = `${base}|${ask.join(",")}`
	let run = asking.get(id)
	if (!run) {
		const keep = (match: Record<RecKey, number>) => {
			const have = known.get(base) ?? new Map<RecKey, number>()
			for (const key of ask) if (!have.has(key)) have.set(key, match[key] ?? Number.NaN)
			known.set(base, have)
		}
		run = matchFor(ask.slice(0, 300), [base])
			.then((answer) => keep(answer.match))
			.catch((error) => {
				// A failed read must not hold the deck up: the titles count as unknown.
				console.error("Start prototype (t): reading matches failed", error)
				keep({})
			})
			.finally(() => asking.delete(id))
		asking.set(id, run)
	}
	return run
}

/** Reads ahead: the card on top may be loved next, and its neighbourhood decides the card after it. */
export function warmFits(base: RecKey, keys: readonly RecKey[]): void {
	void readFits(base, keys)
}

/**
 * Reads how close `keys` are to each of `bases`. `ready`: all of it is there (then `fitOf` answers for every pair).
 * The component draws again when a read arrives.
 */
export function useFits(bases: readonly RecKey[], keys: readonly RecKey[]): { ready: boolean; version: number } {
	const [version, setVersion] = useState(0)
	const baseId = bases.join(",")
	const keyId = keys.join(",")
	// biome-ignore lint/correctness/useExhaustiveDependencies: the lists are named by their keys
	useEffect(() => {
		let live = true
		for (const base of bases) {
			if (!missing(base, keys).length) continue
			readFits(base, keys).then(() => {
				if (live) setVersion((n) => n + 1)
			})
		}
		return () => {
			live = false
		}
	}, [baseId, keyId])
	return { ready: bases.every((base) => !missing(base, keys).length), version }
}
