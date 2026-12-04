// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant r, "It sorts for you": the guest's taste.
// - The loved titles: held for the browser session only (sessionStorage, this variant's own key; no real store, no
//   score is written), so they stay through every roll and a reload.
// - The ranking of a spark for those titles: the spark's best-known titles (its first page, 36) with the site's match
//   for each (the kit's `matchFor`), kept per spark and taste and read ahead for the next rolls, so a roll arrives
//   sorted.
// - The famous titles of "pick favorites" (the kit's DEMO_TASTES, one of each taste in turn).
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react"
import {
	DEMO_TASTES,
	type RecKey,
	type SparkResponse,
	type SparkTitle,
	matchFor,
	recKey,
} from "~/prototype/start/kit"

const STORE = "gw-proto-start-r:loved"
/** The recommendations read takes ten loved titles; an eleventh lets the oldest go. */
export const LOVED_MAX = 10
/** How many of a spark's titles are ranked: its first page, the ones most people know. */
export const RANK_POOL = 36
/** The picks from everything are offered from this many loved titles. */
export const BEYOND_FROM = 2

/** ms between a tap and the list's answer. */
const TAP_BEAT = 260

export type Order = "you" | "popular"

export interface Taste {
	/** The loved titles, the first loved first. */
	loved: SparkTitle[]
	/** `loved` as the requests spell it ("movie:603,show:1396"); "" for none. */
	key: string
	isLoved: (title: Pick<SparkTitle, "media_type" | "tmdb_id">) => boolean
	toggle: (title: SparkTitle) => void
	remove: (title: Pick<SparkTitle, "media_type" | "tmdb_id">) => void
	/** The posters are love toggles (the switch in the list's heading). */
	picking: boolean
	setPicking: (on: boolean) => void
	order: Order
	setOrder: (order: Order) => void
	/** Something is loved and the order is the visitor's: the list is sorted for them. */
	sorted: boolean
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
		// A private window without storage: the taste lives as long as the page.
	}
}

/** The guest's taste. The server and the first render know none; the session's loved titles arrive right after. */
export function useTaste(): Taste {
	const [loved, setLoved] = useState<SparkTitle[]>([])
	const [picking, setPicking] = useState(false)
	const [order, setOrder] = useState<Order>("you")
	const read = useRef(false)
	useEffect(() => {
		read.current = true
		const stored = readStore()
		if (stored.length) setLoved(stored)
	}, [])
	useEffect(() => {
		if (read.current) writeStore(loved)
	}, [loved])

	const key = useMemo(() => loved.map(recKey).join(","), [loved])
	const keys = useMemo(() => new Set(loved.map(recKey)), [loved])
	const isLoved = useCallback(
		(title: Pick<SparkTitle, "media_type" | "tmdb_id">) => keys.has(recKey(title)),
		[keys],
	)
	const toggle = useCallback((title: SparkTitle) => {
		const id = recKey(title)
		setLoved((was) =>
			was.some((t) => recKey(t) === id) ? was.filter((t) => recKey(t) !== id) : [...was, title].slice(-LOVED_MAX),
		)
		// A new love is answered with the visitor's order, whatever was on show.
		setOrder("you")
	}, [])
	const remove = useCallback((title: Pick<SparkTitle, "media_type" | "tmdb_id">) => {
		const id = recKey(title)
		setLoved((was) => was.filter((t) => recKey(t) !== id))
	}, [])

	return useMemo(
		() => ({
			loved,
			key,
			isLoved,
			toggle,
			remove,
			picking,
			setPicking,
			order,
			setOrder,
			sorted: loved.length > 0 && order === "you",
		}),
		[loved, key, isLoved, toggle, remove, picking, order],
	)
}

// ---------------------------------------------------------------------------------------------------------
// Words

/** A title as a sentence can carry it: "Dr. Strangelove", not its whole subtitle. */
export const shortTitle = (title: string) => {
	const cut = title.replace(/\s*(:| or:| - ).*$/, "")
	return cut.length >= 3 ? cut : title
}

export const joinNames = (names: readonly string[]) =>
	names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`

/** "Brazil", "Brazil and Parasite", "Brazil, Parasite and 2 more": the latest loved first. */
export function lovedNames(loved: readonly SparkTitle[], most = 3): string {
	const names = [...loved].reverse().map((title) => shortTitle(title.title))
	if (names.length <= most) return joinNames(names)
	return `${names.slice(0, most - 1).join(", ")} and ${names.length - (most - 1)} more`
}

// ---------------------------------------------------------------------------------------------------------
// A spark ranked for a taste

export type Rank = {
	/** The spark's first page, in its own order (best-known first). */
	titles: SparkTitle[]
	/** The site's match of each for this taste (50 to 99); a title without a fingerprint has none. */
	match: Record<RecKey, number>
}

const pages = new Map<string, Promise<SparkTitle[]>>()
const ranks = new Map<string, Rank | "failed">()
const asking = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()

const rankKey = (sparkId: string, lovedKey: string) => `${lovedKey}|${sparkId}`

function firstPage(sparkId: string): Promise<SparkTitle[]> {
	const had = pages.get(sparkId)
	if (had) return had
	const asked = fetch(`/prototype/start-spark?id=${encodeURIComponent(sparkId)}&page=1&lines=1`)
		.then((response) => {
			if (!response.ok) throw new Error(`spark ${response.status}`)
			return response.json() as Promise<SparkResponse>
		})
		.then((data) => data.titles.slice(0, RANK_POOL))
	pages.set(sparkId, asked)
	asked.catch(() => pages.delete(sparkId))
	return asked
}

/**
 * Reads a spark's ranking for a taste (once; the answer is kept for the page's life). `beat`: the least time before
 * the answer shows, so a tap's heart lands before the list moves.
 */
export function readRank(sparkId: string, lovedKey: string, beat = 0): Promise<void> {
	if (!lovedKey) return Promise.resolve()
	const key = rankKey(sparkId, lovedKey)
	if (ranks.has(key)) return Promise.resolve()
	const had = asking.get(key)
	if (had) return had
	const wait = beat > 0 ? new Promise<void>((done) => setTimeout(done, beat)) : Promise.resolve()
	const asked = firstPage(sparkId)
		.then(async (titles) => {
			const { match } = await matchFor(titles, lovedKey.split(","))
			await wait
			if (ranks.size > 300) ranks.clear()
			ranks.set(key, { titles, match })
		})
		.catch((error) => {
			console.error("Start prototype (r): ranking a spark failed", error)
			ranks.set(key, "failed")
		})
		.finally(() => {
			asking.delete(key)
			for (const listener of listeners) listener()
		})
	asking.set(key, asked)
	return asked
}

export type Ranked = {
	/** The ranking to show: this taste's, or (while a new one is on its way) the one shown before for this spark. */
	rank: Rank | null
	/** The taste the ranking on show was made for. */
	forKey: string
	/** This taste's ranking is still on its way. */
	loading: boolean
	failed: boolean
}

/** A spark's ranking for the taste, read when asked for and kept. Without loved titles: none, and nothing is asked. */
export function useRanked(sparkId: string | null, lovedKey: string): Ranked {
	const [, arrived] = useReducer((n: number) => n + 1, 0)
	useEffect(() => {
		listeners.add(arrived)
		return () => {
			listeners.delete(arrived)
		}
	}, [])
	// The ranking shown last, per spark: it stays while the next taste's is read.
	const last = useRef<{ sparkId: string; lovedKey: string } | null>(null)
	const key = sparkId && lovedKey ? rankKey(sparkId, lovedKey) : null
	const now = key ? ranks.get(key) : undefined
	const asked = useRef<string | null>(null)
	useEffect(() => {
		const onShow = asked.current === sparkId
		asked.current = sparkId
		// A tap in the list on show: the heart first, then the answer. A new list is read at once.
		if (sparkId && lovedKey) void readRank(sparkId, lovedKey, onShow ? TAP_BEAT : 0)
	}, [sparkId, lovedKey])
	if (!sparkId || !lovedKey) {
		last.current = null
		return { rank: null, forKey: "", loading: false, failed: false }
	}
	if (now && now !== "failed") {
		last.current = { sparkId, lovedKey }
		return { rank: now, forKey: lovedKey, loading: false, failed: false }
	}
	const before =
		last.current && last.current.sparkId === sparkId ? ranks.get(rankKey(sparkId, last.current.lovedKey)) : undefined
	return {
		rank: before && before !== "failed" ? before : null,
		forKey: before && before !== "failed" && last.current ? last.current.lovedKey : "",
		loading: now !== "failed",
		failed: now === "failed",
	}
}

/**
 * The spark's titles in the visitor's order: the loved ones first (in the order they were loved), then the best match
 * first; equal matches keep the spark's own order, and a title without a match stands last. `lovedKey`: the taste the
 * ranking was made for.
 */
export function rankedTitles(rank: Rank, lovedKey: string): SparkTitle[] {
	const lovedAt = new Map(lovedKey.split(",").map((key, i) => [key, i]))
	return rank.titles
		.map((title, at) => {
			const key = recKey(title)
			return { title, at, pin: lovedAt.get(key) ?? -1, match: rank.match[key] ?? 0 }
		})
		.sort((a, b) => {
			if (a.pin >= 0 && b.pin >= 0) return a.pin - b.pin
			if (a.pin >= 0) return -1
			if (b.pin >= 0) return 1
			return b.match - a.match || a.at - b.at
		})
		.map((entry) => entry.title)
}

// ---------------------------------------------------------------------------------------------------------
// Famous titles to love when the roll shows nothing the visitor knows

/** The kit's nine demo tastes, one title of each in turn: any stretch of the row spans the genres. */
export const FAVORITES: readonly SparkTitle[] = (() => {
	const out: SparkTitle[] = []
	const seen = new Set<RecKey>()
	for (let turn = 0; turn < 3; turn++)
		for (const taste of DEMO_TASTES) {
			const title = taste.loved[turn]
			if (!title || seen.has(recKey(title))) continue
			seen.add(recKey(title))
			out.push(title)
		}
	return out
})()
