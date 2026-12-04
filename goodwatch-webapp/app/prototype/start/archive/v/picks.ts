// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant v, "One screen": the places of the picks.
// One row of six places under the results, empty until something is loved. Every loved title brings its own picks,
// read one loved title at a time (the kit's note, checked in rounds 4's p and t: two unlike titles averaged bring
// titles nobody asked for; each on its own brings what it should). The first loved title fills the row. A later one
// takes every n-th place from the first (n loved titles), each from whoever holds the most, so a pick that still
// holds stays exactly where it is and what leaves is replaced where it stood.
import { type RecKey, type RecTitle, recKey } from "~/prototype/start/kit"
import { phonePosterSrcSet, PHONE_THUMBNAIL_MEDIA } from "~/utils/poster-thumbnail"
import { tmdbFluidImage } from "~/utils/tmdb-image"
import { RAIL_MAX_WIDTH, RAIL_SIZES } from "./model"

export const SLOTS = 6
/** A loved title's picks are read twice: the few best known (they lead), and enough to fill its places. */
export const CORE = 8
export const READ = 36

/** A pick in its place, and the loved title that brought it. */
export type Pick = { title: RecTitle; from: RecKey }
export type Slots = readonly (Pick | null)[]

export const NO_SLOTS: Slots = Array.from({ length: SLOTS }, () => null)

const sameSlots = (a: Slots, b: Slots) =>
	a.length === b.length && a.every((slot, i) => slot?.from === b[i]?.from && slot?.title === b[i]?.title)

/**
 * The places after a tap, a read, or a change of what stands in the results above (`blocked`).
 * - Nothing loved: every place is empty.
 * - Loved, but no picks read yet: what is on show stays (the row never empties between two taps).
 * - Else: a pick leaves its place when its loved title is gone, when it stands among the results now, or when it
 *   has been loved itself. A loved title with no place yet takes every n-th place from the first. Empty places go
 *   to the loved title that holds the fewest.
 * Returns `prev` itself when nothing changed.
 */
export function arrange(
	prev: Slots,
	/** Oldest first. */
	loved: readonly RecKey[],
	/** A loved title's picks, the best first. */
	lists: ReadonlyMap<RecKey, readonly RecTitle[]>,
	blocked: ReadonlySet<RecKey>,
): Slots {
	if (!loved.length) return prev.some(Boolean) ? NO_SLOTS : prev
	const active = loved.filter((key) => lists.has(key))
	if (!active.length) return prev

	const slots: (Pick | null)[] = Array.from({ length: SLOTS }, (_, i) => prev[i] ?? null)
	const out = (title: RecTitle) => blocked.has(recKey(title)) || loved.includes(recKey(title))
	for (let i = 0; i < SLOTS; i++) {
		const slot = slots[i]
		if (slot && (!active.includes(slot.from) || out(slot.title))) slots[i] = null
	}
	const on = new Set(slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])))
	// A title that gives its place to a new loved title's pick doesn't come back in another place right away.
	const left = new Set<RecKey>()
	const free = (title: RecTitle) => !on.has(recKey(title)) && !out(title)
	const next = (from: RecKey) => {
		const list = lists.get(from)
		return list?.find((title) => free(title) && !left.has(recKey(title))) ?? list?.find(free) ?? null
	}
	const held = (from: RecKey) => slots.filter((slot) => slot?.from === from).length
	const put = (i: number, from: RecKey) => {
		const title = next(from)
		if (!title) return false
		slots[i] = { title, from }
		on.add(recKey(title))
		return true
	}

	for (const from of active) {
		if (held(from) > 0 || !next(from)) continue
		const others = active.filter((key) => key !== from)
		const share = Math.max(1, Math.floor(SLOTS / active.length))
		const claimed: number[] = []
		for (let k = 0; k < share; k++) {
			const want = k * active.length
			const most = Math.max(0, ...others.map(held))
			// Whoever holds the most gives a place; when everyone holds one, the oldest loved title does.
			const giver = most < 2 ? others.find((key) => held(key) > 0) : null
			let best = -1
			for (let i = 0; i < SLOTS; i++) {
				if (claimed.includes(i)) continue
				const slot = slots[i]
				if (slot && (most < 2 ? slot.from !== giver || k > 0 : held(slot.from) !== most)) continue
				if (best < 0 || Math.abs(i - want) < Math.abs(best - want)) best = i
			}
			if (best < 0) break
			const gone = slots[best]
			if (gone) {
				on.delete(recKey(gone.title))
				left.add(recKey(gone.title))
			}
			slots[best] = null
			claimed.push(best)
		}
		for (const i of claimed.sort((a, b) => a - b)) put(i, from)
	}

	for (let i = 0; i < SLOTS; i++) {
		if (slots[i]) continue
		const order = [...active].sort((a, b) => held(a) - held(b) || active.indexOf(b) - active.indexOf(a))
		for (const from of order) if (put(i, from)) break
	}
	return sameSlots(prev, slots) ? prev : slots
}

/**
 * Loads the posters of titles as the row's cards will ask for them; done when they are there, or after `wait` ms at
 * the latest. So picks arrive as pictures, not as frames that fill in.
 */
export function loadPosters(titles: readonly { poster_path: string | null }[], wait: number): Promise<void> {
	if (typeof window === "undefined") return Promise.resolve()
	const phone = window.matchMedia(PHONE_THUMBNAIL_MEDIA).matches
	const loads = titles.flatMap((title) => {
		const path = title.poster_path
		if (!path) return []
		const source = tmdbFluidImage("poster", path, RAIL_SIZES, {
			fallbackWidth: RAIL_MAX_WIDTH,
			minWidth: 100,
			maxWidth: RAIL_MAX_WIDTH,
		})
		return [
			new Promise<void>((resolve) => {
				const image = new Image()
				image.onload = () => resolve()
				image.onerror = () => resolve()
				image.decoding = "async"
				if (source.sizes) image.sizes = source.sizes
				const srcset = phone ? phonePosterSrcSet(path) : source.srcSet
				if (srcset) image.srcset = srcset
				image.src = source.src
			}),
		]
	})
	return Promise.race([
		Promise.all(loads).then(() => {}),
		new Promise<void>((resolve) => window.setTimeout(resolve, wait)),
	])
}
