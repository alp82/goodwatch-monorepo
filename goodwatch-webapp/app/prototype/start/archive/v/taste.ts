// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v, "One screen": what a guest loved.
// The loved titles are held for the browser session only (sessionStorage, this variant's own key; no real store, no
// score is written), so they stay through every roll and a reload. The server and the first render know none; the
// session's arrive right after.
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"

const STORE = "gw-proto-start-v:loved"
/** The recommendations are read for ten loved titles at most; an eleventh lets the oldest go. */
export const LOVED_MAX = 10
/** From this many loved titles the panel offers to keep them (the sign-up nudge). */
export const NUDGE_FROM = 3

type Lovable = Pick<SparkTitle, "media_type" | "tmdb_id">

export interface Taste {
	/** The loved titles, the first loved first. */
	loved: SparkTitle[]
	/** Their keys ("movie:603"), in the same order. */
	keys: readonly RecKey[]
	isLoved: (title: Lovable) => boolean
	/** Loves a title, or takes it back. Says which. */
	toggle: (title: SparkTitle) => "loved" | "undone"
	remove: (title: Lovable) => void
	/** The session's loved titles have been read (false on the server and in the first render). */
	ready: boolean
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

export function useTaste(): Taste {
	const [loved, setLoved] = useState<SparkTitle[]>([])
	const [ready, setReady] = useState(false)
	const now = useRef(loved)
	now.current = loved
	useEffect(() => {
		const stored = readStore()
		if (stored.length) setLoved(stored)
		setReady(true)
	}, [])
	useEffect(() => {
		if (ready) writeStore(loved)
	}, [loved, ready])

	const keys = useMemo(() => loved.map(recKey), [loved])
	const set = useMemo(() => new Set(keys), [keys])
	const isLoved = useCallback((title: Lovable) => set.has(recKey(title)), [set])
	const toggle = useCallback((title: SparkTitle) => {
		const id = recKey(title)
		const had = now.current.some((t) => recKey(t) === id)
		setLoved((was) =>
			was.some((t) => recKey(t) === id) ? was.filter((t) => recKey(t) !== id) : [...was, title].slice(-LOVED_MAX),
		)
		return had ? "undone" : "loved"
	}, [])
	const remove = useCallback((title: Lovable) => {
		const id = recKey(title)
		setLoved((was) => was.filter((t) => recKey(t) !== id))
	}, [])

	return useMemo(
		() => ({ loved, keys, isLoved, toggle, remove, ready }),
		[loved, keys, isLoved, toggle, remove, ready],
	)
}
