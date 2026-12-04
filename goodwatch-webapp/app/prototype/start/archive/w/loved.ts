// PROTOTYPE (start page, round 5) - throwaway, never merge. Variant w, "Because you loved": the lanes' pure parts.
// The picks panel holds up to three lanes, one per loved title. A lane is a place: the first loved title takes the
// first free one and stays there; taking a title back empties its lane and moves nothing else. With three lanes
// taken, a fourth loved title takes the place of the one loved longest ago (a hand-over the panel says, and can
// take back). Every lane shows its own title's picks (one read per loved title: a single loved title answers
// sharply, three unrelated ones averaged answer blandly), and no title stands in two lanes, in the results above,
// or among the loved ones.
import { type RecKey, type RecTitle, type SparkTitle, recKey } from "~/prototype/start/kit"

/** The lanes of the panel. */
export const LANES = 3
/** A lane's places. A wide screen shows the first five to seven; a phone swipes through all of them. */
export const SLOTS = 8
/** A loved title's picks are read twice: the few best known (they lead), and enough to fill a lane whatever is taken. */
export const CORE = 10
export const READ = 28

// ---------------------------------------------------------------------------------------------------------
// The loved titles, each in its lane

/** A loved title in its lane. `at` counts the loves: the smallest is the one loved longest ago. */
export type Loved = { title: SparkTitle; at: number }
export type Lanes = readonly (Loved | null)[]

export const NO_LANES: Lanes = Array.from({ length: LANES }, () => null)

/** A fourth loved title took a lane: which, whose it was, and who has it now. */
export type Handover = { lane: number; gone: Loved; came: SparkTitle }

export const lovedKeys = (lanes: Lanes): RecKey[] => lanes.flatMap((lane) => (lane ? [recKey(lane.title)] : []))

export const laneOf = (lanes: Lanes, key: RecKey): number => lanes.findIndex((lane) => lane && recKey(lane.title) === key)

const nextAt = (lanes: Lanes) => Math.max(0, ...lanes.map((lane) => lane?.at ?? 0)) + 1

/**
 * A tap on a poster: a loved title is taken back; a new one takes the first free lane, or the lane of the title loved
 * longest ago (`handover` then says so). `lane` is the lane that was filled (-1 when a title was taken back).
 */
export function tap(lanes: Lanes, title: SparkTitle): { lanes: Lanes; lane: number; handover: Handover | null } {
	const key = recKey(title)
	const had = laneOf(lanes, key)
	if (had >= 0) return { lanes: lanes.map((lane, i) => (i === had ? null : lane)), lane: -1, handover: null }
	const loved: Loved = { title, at: nextAt(lanes) }
	const free = lanes.findIndex((lane) => !lane)
	if (free >= 0) return { lanes: lanes.map((lane, i) => (i === free ? loved : lane)), lane: free, handover: null }
	let oldest = 0
	for (let i = 1; i < lanes.length; i++) if ((lanes[i]?.at ?? 0) < (lanes[oldest]?.at ?? 0)) oldest = i
	const gone = lanes[oldest] as Loved
	return {
		lanes: lanes.map((lane, i) => (i === oldest ? loved : lane)),
		lane: oldest,
		handover: { lane: oldest, gone, came: title },
	}
}

export const remove = (lanes: Lanes, at: number): Lanes => lanes.map((lane, i) => (i === at ? null : lane))

/** Takes a hand-over back: the lane is its earlier title's again (as old as it was). */
export function undo(lanes: Lanes, handover: Handover): Lanes {
	const now = lanes[handover.lane]
	if (!now || recKey(now.title) !== recKey(handover.came)) return lanes
	return lanes.map((lane, i) => (i === handover.lane ? handover.gone : lane))
}

// ---------------------------------------------------------------------------------------------------------
// Kept for the session (the browser's tab), so the loved titles outlive rolls, reloads and a look at a title page

const STORE = "gw-start-proto-w:loved"

const isTitle = (value: unknown): value is SparkTitle => {
	const title = value as Partial<SparkTitle> | null
	return (
		!!title &&
		(title.media_type === "movie" || title.media_type === "show") &&
		typeof title.tmdb_id === "number" &&
		typeof title.title === "string" &&
		typeof title.href === "string"
	)
}

export function readLanes(): Lanes | null {
	try {
		const raw = window.sessionStorage.getItem(STORE)
		if (!raw) return null
		const stored = JSON.parse(raw) as unknown
		if (!Array.isArray(stored)) return null
		const seen = new Set<RecKey>()
		const lanes = NO_LANES.map((_, i): Loved | null => {
			const lane = stored[i] as Partial<Loved> | null
			if (!lane || !isTitle(lane.title) || typeof lane.at !== "number") return null
			const key = recKey(lane.title)
			if (seen.has(key)) return null
			seen.add(key)
			return { title: lane.title, at: lane.at }
		})
		return lanes.some(Boolean) ? lanes : null
	} catch {
		return null
	}
}

export function writeLanes(lanes: Lanes): void {
	try {
		if (lanes.some(Boolean)) window.sessionStorage.setItem(STORE, JSON.stringify(lanes))
		else window.sessionStorage.removeItem(STORE)
	} catch {
		// A browser without storage keeps the lanes for the page's life.
	}
}

// ---------------------------------------------------------------------------------------------------------
// A lane's places

/** What a lane's places show: the picks of `from` (which can still be the lane's earlier title while the new one's are read). */
export type Row = { from: RecKey | null; slots: readonly (RecTitle | null)[] }

const NO_SLOTS: readonly (RecTitle | null)[] = Array.from({ length: SLOTS }, () => null)
const NO_ROW: Row = { from: null, slots: NO_SLOTS }
export const NO_ROWS: readonly Row[] = Array.from({ length: LANES }, () => NO_ROW)

const sameRow = (a: Row, b: Row) => a.from === b.from && a.slots.every((slot, i) => slot === b.slots[i])

/**
 * The places after a change of the lanes, of what has been read for them (`lists`, by loved title), or of what stands
 * elsewhere on the screen (`blocked`: the results above).
 * 1. A lane without a title is empty. A lane whose title's picks are still being read keeps what it shows.
 * 2. A lane whose picks have arrived for a new title starts over; otherwise its picks stay exactly where they are.
 * 3. A pick that is now loved, or now stands in the results above, leaves its place.
 * 4. Empty places are filled lane by lane, from the lane's own list, best first, with titles no lane shows.
 * Returns `prev` itself when nothing changed.
 */
export function arrange(
	prev: readonly Row[],
	lanes: Lanes,
	lists: ReadonlyMap<RecKey, readonly RecTitle[]>,
	blocked: ReadonlySet<RecKey>,
): readonly Row[] {
	const loved = new Set(lovedKeys(lanes))
	const out = (title: SparkTitle) => blocked.has(recKey(title)) || loved.has(recKey(title))

	const rows = lanes.map((lane, i): { from: RecKey | null; slots: (RecTitle | null)[]; fill: boolean } => {
		const was = prev[i] ?? NO_ROW
		const key = lane ? recKey(lane.title) : null
		if (!key) return { from: null, slots: [...NO_SLOTS], fill: false }
		const read = lists.has(key)
		// The earlier title's picks stay while this one's are on their way.
		if (!read) return { from: was.from, slots: was.slots.map((slot) => (slot && !out(slot) ? slot : null)), fill: false }
		if (was.from !== key) return { from: key, slots: [...NO_SLOTS], fill: true }
		return { from: key, slots: was.slots.map((slot) => (slot && !out(slot) ? slot : null)), fill: true }
	})

	const used = new Set<RecKey>()
	for (const row of rows) for (const slot of row.slots) if (slot) used.add(recKey(slot))
	for (const row of rows) {
		if (!row.fill || !row.from) continue
		const list = lists.get(row.from) ?? []
		let next = 0
		for (let i = 0; i < SLOTS; i++) {
			if (row.slots[i]) continue
			while (next < list.length && (used.has(recKey(list[next])) || out(list[next]))) next++
			if (next >= list.length) break
			row.slots[i] = list[next]
			used.add(recKey(list[next]))
			next++
		}
	}

	const result = rows.map(({ from, slots }, i): Row => {
		const row = { from, slots }
		return prev[i] && sameRow(prev[i], row) ? prev[i] : row
	})
	return result.every((row, i) => row === prev[i]) ? prev : result
}

// ---------------------------------------------------------------------------------------------------------
// Words

/**
 * A title where room is short (the hand-over line, a lane's words): a long one without its subtitle ("Dr.
 * Strangelove"). A lane says more of a title than the line does (`most` 44): "Transformers: Dark of the Moon" is not
 * "Transformers".
 */
export function shortTitle(title: string, most = 28): string {
	if (title.length <= most) return title
	const cut = title.split(/: | - | or: /)[0]
	return cut.length >= 4 ? cut : title
}
