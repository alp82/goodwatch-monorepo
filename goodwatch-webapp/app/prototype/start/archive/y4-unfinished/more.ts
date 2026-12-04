// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y4, "The one for you": what the hero says about a
// title beyond its name, year and score. A recommendation carries none of it, so it is read from variant i's
// read-only route (routes/prototype.start-i-title.ts: a film's runtime, a title's tagline and its first two genres,
// the cards' own fields; GET, free, nothing stored), once per title, kept for the page's life. A title missing here
// just says less.
import { useEffect, useSyncExternalStore } from "react"
import type { RecKey } from "~/prototype/start/kit"

export type More = { runtime: number | null; genres: string[]; tagline: string | null }

const known = new Map<RecKey, More>()
const asked = new Set<RecKey>()
let version = 0
const listeners = new Set<() => void>()

async function read(keys: readonly RecKey[]): Promise<void> {
	// The route spells a title "movie-603".
	const response = await fetch(`/prototype/start-i-title?ids=${keys.map((key) => key.replace(":", "-")).join(",")}`)
	if (!response.ok) throw new Error(`title facts ${response.status}`)
	const data = (await response.json()) as {
		titles: Record<string, { runtime: number | null; genres: string[]; tagline?: string | null }>
	}
	for (const key of keys) {
		const got = data.titles[key.replace(":", "-")]
		if (got) known.set(key, { runtime: got.runtime, genres: got.genres ?? [], tagline: got.tagline?.trim() || null })
	}
	version++
	for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
	listeners.add(listener)
	return () => listeners.delete(listener)
}

/** What is known of these titles so far; asks for the rest (the route takes twelve a call). */
export function useMore(keys: readonly RecKey[]): ReadonlyMap<RecKey, More> {
	useSyncExternalStore(
		subscribe,
		() => version,
		() => 0,
	)
	const wanted = keys.join(",")
	useEffect(() => {
		const missing = wanted
			.split(",")
			.filter((key) => key && !asked.has(key as RecKey))
			.slice(0, 12) as RecKey[]
		if (!missing.length) return
		for (const key of missing) asked.add(key)
		read(missing).catch(() => {
			// Asked again with the next recommendations; until then the hero says the year and the kind.
			for (const key of missing) asked.delete(key)
		})
	}, [wanted])
	return known
}

/** "2h 17m", "54 min". */
export function runtimeText(minutes: number): string {
	const h = Math.floor(minutes / 60)
	const m = minutes % 60
	return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m} min`
}

/** "2025 · 1h 59m · Comedy, Science Fiction": only what is known. */
export function metaOf(
	title: { media_type: "movie" | "show"; release_year: number | null },
	more: More | undefined,
): string {
	const kind = title.media_type === "show" ? "Show" : more?.runtime ? runtimeText(more.runtime) : "Movie"
	return [title.release_year ? String(title.release_year) : null, kind, more?.genres.join(", ") || null]
		.filter(Boolean)
		.join(" · ")
}
