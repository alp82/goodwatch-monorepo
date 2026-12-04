// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y3, "Yours on the wall": the titles a guest loved.
// Held for the browser session only (sessionStorage, this variant's own key; no real store, no score is written), so
// they stay through every roll and a reload. The server and the first render know none; the session's arrive right
// after.
// Every loved title has a place on the wall (a frame in the painted room, Wall.tsx) and keeps it until it is taken
// down: taking one down never moves the others, and the next loved title takes the first free frame.
// Three frames hang from the start; a fourth is hung when a fourth title is loved. The wall holds four: a fifth
// takes the oldest one's frame (and the tap says which title made room).
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { type RecKey, type SparkTitle, recKey } from "~/prototype/start/kit"

const STORE = "gw-proto-start-y3:loved"
/** The frames the wall can hold: two on each side of the sofa. One more loved title lets the oldest go, and takes its frame. */
export const WALL = 4
/** The frames that hang from the start, empty. */
export const WALL_START = 3
export const LOVED_MAX = WALL
/** From this many loved titles the panel offers to keep them (today's sign-up nudge). */
export const LOVED_ENOUGH = 3

type Lovable = Pick<SparkTitle, "media_type" | "tmdb_id">

/** A loved title and its frame (0 to WALL - 1). */
type Hung = { title: SparkTitle; place: number }

/** What a tap did: the title went up into this frame, or came down. */
export type Tapped = { loved: true; place: number; madeRoom: SparkTitle | null } | { loved: false }

export interface Loved {
	/** The first loved first. */
	titles: SparkTitle[]
	/** The wall, frame by frame: the title in it, or null. */
	places: (SparkTitle | null)[]
	/** How many frames hang: the first three always, the fourth while it holds a title. */
	frames: number
	keys: ReadonlySet<RecKey>
	isLoved: (title: Lovable) => boolean
	toggle: (title: SparkTitle) => Tapped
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

function readStore(): Hung[] {
	try {
		const raw = window.sessionStorage.getItem(STORE)
		const list: unknown = raw ? JSON.parse(raw) : []
		if (!Array.isArray(list)) return []
		const out: Hung[] = []
		for (const entry of list as Partial<Hung>[]) {
			const place = entry?.place
			if (!isTitle(entry?.title) || typeof place !== "number" || place < 0 || place >= WALL) continue
			if (out.some((hung) => hung.place === place)) continue
			out.push({ title: entry.title, place })
		}
		return out
	} catch {
		return []
	}
}

function writeStore(hung: readonly Hung[]): void {
	try {
		if (hung.length) window.sessionStorage.setItem(STORE, JSON.stringify(hung))
		else window.sessionStorage.removeItem(STORE)
	} catch {
		// A private window without storage: the loved titles live as long as the page.
	}
}

export function useLoved(): Loved {
	const [hung, setHung] = useState<Hung[]>([])
	// The wall as it is right now, for a tap that must know its frame before the next render.
	const now = useRef<Hung[]>(hung)
	const read = useRef(false)
	const set = useCallback((next: Hung[]) => {
		now.current = next
		setHung(next)
	}, [])
	useEffect(() => {
		read.current = true
		const stored = readStore()
		if (stored.length) set(stored)
	}, [set])
	useEffect(() => {
		if (read.current) writeStore(hung)
	}, [hung])

	const keys = useMemo(() => new Set(hung.map((entry) => recKey(entry.title))), [hung])
	const isLoved = useCallback((title: Lovable) => keys.has(recKey(title)), [keys])
	const toggle = useCallback(
		(title: SparkTitle): Tapped => {
			const id = recKey(title)
			const was = now.current
			if (was.some((entry) => recKey(entry.title) === id)) {
				set(was.filter((entry) => recKey(entry.title) !== id))
				return { loved: false }
			}
			// A full wall: the oldest comes down, and its frame is the new one's.
			const full = was.length >= WALL
			const kept = full ? was.slice(1) : was
			let place = 0
			while (kept.some((entry) => entry.place === place)) place++
			set([...kept, { title, place }])
			return { loved: true, place, madeRoom: full ? was[0].title : null }
		},
		[set],
	)
	const remove = useCallback(
		(title: Lovable) => {
			const id = recKey(title)
			set(now.current.filter((entry) => recKey(entry.title) !== id))
		},
		[set],
	)

	return useMemo(() => {
		const places: (SparkTitle | null)[] = Array.from({ length: WALL }, () => null)
		for (const entry of hung) places[entry.place] = entry.title
		const frames = hung.reduce((most, entry) => Math.max(most, entry.place + 1), WALL_START)
		return { titles: hung.map((entry) => entry.title), places, frames, keys, isLoved, toggle, remove }
	}, [hung, keys, isLoved, toggle, remove])
}

// ---------------------------------------------------------------------------------------------------------
// Words

/** A title as a sentence can carry it: "Dr. Strangelove", not its whole subtitle. */
export const shortTitle = (title: string) => {
	const cut = title.replace(/\s*(:| or:| - ).*$/, "")
	return cut.length >= 3 ? cut : title
}
