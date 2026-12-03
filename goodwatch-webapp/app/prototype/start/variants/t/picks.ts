// PROTOTYPE (start page, round 4) - throwaway, never merge. Variant t, "The deck": the places of "Picks for you".
// Ten places (a rail; a wide screen shows the first four or so). Before anything is loved they hold what's popular,
// said so. Then every loved title brings its own picks, read one loved title at a time (variant p's finding, checked
// again here: Inception and Friends averaged bring gentle dramedies nobody asked for; each on its own brings Tenet
// and New Girl). An answer changes the row in place: a pick that still holds stays exactly where it is, a new loved
// title takes every other place from the first, and what leaves is replaced where it stood.
import { type RecKey, type RecTitle, type SparkTitle, type StartVariantProps, recKey } from "~/prototype/start/kit"
import { phonePosterSrcSet, PHONE_THUMBNAIL_MEDIA } from "~/utils/poster-thumbnail"
import { type SizeRule, tmdbFluidImage } from "~/utils/tmdb-image"
import { titlePath } from "~/utils/helpers"

export const SLOTS = 10
/** A place's `from` while it holds a popular title. */
export const POPULAR = "popular"
/** A pick this close to a title that was turned down (and counts) gives way. */
export const CLOSE = 66

/** A pick in its place: the title, its match (none for a popular one), and the loved title that brought it. */
export type Pick = { title: SparkTitle; match: number | null; reasons: string[]; from: RecKey }
export type Slots = readonly (Pick | null)[]

/** A pick's drawn width: a rail card. */
export const PICK_SIZES: SizeRule[] = [
	["(min-width: 1080px)", "140px"],
	[null, "120px"],
]
export const PICK_MAX = 200

type PageTitle = StartVariantProps["titles"][number]

/** What's popular, as picks: today's shelf, then the Top 10s taking turns. */
export function popularOf(titles: StartVariantProps["titles"], browse: StartVariantProps["browse"]): Pick[] {
	const tops: PageTitle[] = []
	for (let i = 0; i < Math.max(browse.top.movie.length, browse.top.show.length); i++) {
		if (browse.top.movie[i]) tops.push(browse.top.movie[i])
		if (browse.top.show[i]) tops.push(browse.top.show[i])
	}
	const seen = new Set<RecKey>()
	const out: Pick[] = []
	for (const title of [...titles, ...tops]) {
		const key = recKey(title)
		if (!title.poster_path || seen.has(key)) continue
		seen.add(key)
		out.push({
			title: {
				media_type: title.media_type,
				tmdb_id: title.tmdb_id,
				title: title.title,
				release_year: title.release_year ?? 0,
				poster_path: title.poster_path,
				backdrop_path: null,
				score: title.goodwatch_overall_score_normalized_percent ?? null,
				href: titlePath(title.media_type, title.tmdb_id, title.title),
			},
			match: null,
			reasons: [],
			from: POPULAR,
		})
	}
	return out
}

const sameSlots = (a: Slots, b: Slots) =>
	a.length === b.length &&
	a.every((slot, i) => slot?.from === b[i]?.from && slot?.title === b[i]?.title && slot?.match === b[i]?.match)

/**
 * The places after an answer, a read, or a change of what stands elsewhere on the screen (`blocked`).
 * - Nothing loved: what's popular. A popular title that is still free stays where it is.
 * - Loved, but no picks read yet: what is on show stays (the row is never empty between two answers).
 * - Else: a pick leaves its place when its loved title is gone, when it stands elsewhere now, or when its loved
 *   title's list no longer holds it. A loved title with no place yet takes every n-th place from the first (n loved
 *   titles), each from whoever holds the most. Empty places go to the loved title that holds the fewest.
 * Returns `prev` itself when nothing changed.
 */
export function arrange(
	prev: Slots,
	/** Oldest first. */
	loved: readonly RecKey[],
	/** A loved title's picks, the best first, without the ones that gave way. */
	lists: ReadonlyMap<RecKey, readonly RecTitle[]>,
	popular: readonly Pick[],
	blocked: ReadonlySet<RecKey>,
): Slots {
	const slots: (Pick | null)[] = Array.from({ length: SLOTS }, (_, i) => prev[i] ?? null)
	const active = loved.filter((key) => lists.has(key))
	const used = () => new Set(slots.flatMap((slot) => (slot ? [recKey(slot.title)] : [])))

	if (!active.length) {
		if (loved.length && prev.some(Boolean)) return prev
		for (let i = 0; i < SLOTS; i++) {
			const slot = slots[i]
			if (slot && (slot.from !== POPULAR || blocked.has(recKey(slot.title)))) slots[i] = null
		}
		const on = used()
		const rest = popular.filter((pick) => !on.has(recKey(pick.title)) && !blocked.has(recKey(pick.title)))
		for (let i = 0; i < SLOTS; i++) if (!slots[i]) slots[i] = rest.shift() ?? null
		return sameSlots(prev, slots) ? prev : slots
	}

	const out = (title: SparkTitle) => blocked.has(recKey(title)) || loved.includes(recKey(title))
	const holds = (from: RecKey, title: SparkTitle) =>
		lists.get(from)?.some((pick) => recKey(pick) === recKey(title)) ?? false
	for (let i = 0; i < SLOTS; i++) {
		const slot = slots[i]
		if (slot && (!active.includes(slot.from) || out(slot.title) || !holds(slot.from, slot.title))) slots[i] = null
	}
	const on = used()
	const next = (from: RecKey) => lists.get(from)?.find((title) => !on.has(recKey(title)) && !out(title)) ?? null
	const held = (from: RecKey) => slots.filter((slot) => slot?.from === from).length
	const put = (i: number, from: RecKey) => {
		const title = next(from)
		if (!title) return false
		slots[i] = { title, match: title.match, reasons: title.reasons, from }
		on.add(recKey(title))
		return true
	}

	for (const from of active) {
		if (held(from) > 0 || !next(from)) continue
		const share = Math.max(1, Math.floor(SLOTS / active.length))
		const claimed: number[] = []
		for (let k = 0; k < share; k++) {
			const want = k * active.length
			const most = Math.max(0, ...active.filter((key) => key !== from).map(held))
			let best = -1
			for (let i = 0; i < SLOTS; i++) {
				if (claimed.includes(i)) continue
				const slot = slots[i]
				// An empty place, or one of whoever holds the most (never a loved title's last one).
				if (slot && (held(slot.from) !== most || most < 2)) continue
				if (best < 0 || Math.abs(i - want) < Math.abs(best - want)) best = i
			}
			if (best < 0) break
			const gone = slots[best]
			if (gone) on.delete(recKey(gone.title))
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
		const source = tmdbFluidImage("poster", path, PICK_SIZES, {
			fallbackWidth: PICK_MAX,
			minWidth: 100,
			maxWidth: PICK_MAX,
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
