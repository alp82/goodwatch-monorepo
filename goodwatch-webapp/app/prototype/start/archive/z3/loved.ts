// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z3 (from variants y and y1): the guest's loved titles.
// Held for the browser session only (sessionStorage, this variant's own key; no real store, no score is written), so
// they stay through every roll and a reload. The server and the first render know none; the session's arrive right
// after.
import { useCallback, useEffect, useMemo, useState } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"

const STORE = "gw-proto-start-z3:loved"
/**
 * The most loved titles kept: each has its threads into the taste and can have a recommendation of its own in the
 * bottom row (model.ts `recsFor`), and five from earlier rolls still stand side by side at the top row's left. A
 * sixth lets the oldest go.
 */
export const LOVED_MAX = 5
/** From this many loved titles the panel offers to keep them (today's sign-up nudge). */
export const LOVED_ENOUGH = 3

type Lovable = Pick<SparkTitle, "media_type" | "tmdb_id">

export interface Loved {
	/** The first loved first. */
	titles: SparkTitle[]
	keys: ReadonlySet<RecKey>
	isLoved: (title: Lovable) => boolean
	toggle: (title: SparkTitle) => void
	remove: (title: Lovable) => void
}

const isTitle = (value: unknown): value is SparkTitle => {
	const title = value as SparkTitle | null
	return (
		!!title &&
		(title.media_type === "movie" || title.media_type === "show") &&
		typeof title.tmdb_id === "number" &&
		typeof title.title === "string" &&
		typeof title.poster_path === "string" &&
		typeof title.href === "string"
	)
}

function readStore(): SparkTitle[] {
	try {
		const raw = window.sessionStorage.getItem(STORE)
		const list: unknown = raw ? JSON.parse(raw) : []
		return Array.isArray(list) ? list.filter(isTitle).slice(-LOVED_MAX) : []
	} catch {
		return []
	}
}

function writeStore(loved: readonly SparkTitle[]): void {
	try {
		if (loved.length) window.sessionStorage.setItem(STORE, JSON.stringify(loved))
		else window.sessionStorage.removeItem(STORE)
	} catch {
		// A private window without storage: the loved titles live as long as the page.
	}
}

export function useLoved(): Loved {
	const [titles, setTitles] = useState<SparkTitle[]>([])
	// The store is only written once the session's titles are in the state: written a render earlier (with none yet),
	// it was emptied for a moment, and a page that mounted twice while hydrating then found nothing to restore.
	const [restored, setRestored] = useState(false)
	useEffect(() => {
		const stored = readStore()
		if (stored.length) setTitles(stored)
		setRestored(true)
	}, [])
	useEffect(() => {
		if (restored) writeStore(titles)
	}, [titles, restored])

	const keys = useMemo(() => new Set(titles.map(recKey)), [titles])
	const isLoved = useCallback((title: Lovable) => keys.has(recKey(title)), [keys])
	const toggle = useCallback((title: SparkTitle) => {
		const id = recKey(title)
		setTitles((was) =>
			was.some((t) => recKey(t) === id) ? was.filter((t) => recKey(t) !== id) : [...was, title].slice(-LOVED_MAX),
		)
	}, [])
	const remove = useCallback((title: Lovable) => {
		const id = recKey(title)
		setTitles((was) => was.filter((t) => recKey(t) !== id))
	}, [])

	return useMemo(() => ({ titles, keys, isLoved, toggle, remove }), [titles, keys, isLoved, toggle, remove])
}

// ---------------------------------------------------------------------------------------------------------
// Words

/** A title as a sentence can carry it: "Dr. Strangelove", not its whole subtitle. */
export const shortTitle = (title: string) => {
	const cut = title.replace(/\s*(:| or:| - ).*$/, "")
	return cut.length >= 3 ? cut : title
}
