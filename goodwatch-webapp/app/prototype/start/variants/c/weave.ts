// PROTOTYPE (start page, round 1) - throwaway, never merge. Variant c, "Pull a thread".
// The wall's layout, pure: a deal's sparks (and a member's own lists) become threads, and their posters are woven
// into blocks of twelve cells, so a thread's posters sit apart but close enough to answer together on one screen.
import type { Spark, SparkPartKind, SparkTitle } from "~/prototype/start/kit"
import type { TitleCard } from "~/server/title-cards.server"
import type { Door, DoorKey } from "~/ui/start/member/doors"

/** Something the wall's posters hang on: a spark of the deal, or one of a member's own lists. */
export type Thread = {
	id: string
	label: string
	/** One human sentence: the spark's line, a personal spark's "because", a list's note. */
	line: string | null
	/** The small label over the name: "Trope", "Mood + genre", "Your taste", "Yours". */
	eyebrow: string
	/** The thread's color for stitches, lines and its name. */
	hue: string
	/** The real page with the same titles. */
	href: string
	spark: Spark | null
	door: Door | null
	personal: boolean
	/** A member's list that is still on its way. */
	pending: boolean
}

/** The line that belongs to one poster of a member's list: its next episode, or its place and why it's hot. */
export type CellNote = { text: string; rank?: number }

export type WallItem = {
	/** `<media>-<tmdb id>`: unique on the wall. */
	id: string
	name: string
	title: SparkTitle | null
	card: TitleCard | null
	note: CellNote | null
}

export type WallCell = WallItem & { thread: Thread; blank: boolean }

export type Block = { id: string; threads: Thread[]; cells: WallCell[] }

/** Threads without a color of their own (genres, eras, places). */
export const PLAIN_HUE = "#e5e7eb"
/** A member's own lists: the lamp's amber. */
export const OWN_HUE = "#fbbf24"

const KIND_WORD: Record<SparkPartKind, string> = {
	mood: "mood",
	theme: "theme",
	style: "style",
	trope: "trope",
	genre: "genre",
	era: "era",
	place: "place",
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "Trope", "Mood + genre", "Mood + genre + place". */
export function eyebrowOf(kinds: readonly SparkPartKind[]): string {
	const words = [...new Set(kinds.map((kind) => KIND_WORD[kind]))]
	return words.length ? capital(words.join(" + ")) : "Mix"
}

export function sparkThread(spark: Spark): Thread {
	return {
		id: spark.id,
		label: spark.label,
		line: spark.line ?? spark.because ?? null,
		eyebrow: spark.personal ? "Your taste" : eyebrowOf(spark.parts.map((part) => part.kind)),
		hue: spark.hue ?? PLAIN_HUE,
		href: spark.href,
		spark,
		door: null,
		personal: Boolean(spark.personal),
		pending: false,
	}
}

const OWN_LABEL: Record<DoorKey, string> = {
	continue: "Your next episodes",
	wishlist: "Your wishlist",
	forYou: "Picked for you",
	hot: "Hot right now",
}

export function doorThread(door: Door): Thread {
	return {
		id: `own.${door.key}`,
		label: OWN_LABEL[door.key],
		line: door.note,
		eyebrow: "Yours",
		hue: OWN_HUE,
		href: door.href,
		spark: null,
		door,
		personal: false,
		pending: door.pending,
	}
}

export const itemOfTitle = (title: SparkTitle): WallItem => ({
	id: `${title.media_type}-${title.tmdb_id}`,
	name: title.title,
	title,
	card: null,
	note: null,
})

export const itemOfCard = (card: TitleCard, note: CellNote | null = null): WallItem => ({
	id: `${card.media_type}-${card.tmdb_id}`,
	name: card.title,
	title: null,
	card,
	note,
})

/**
 * Where each thread's posters go in a block of twelve (letters are the block's threads). No thread has two posters
 * side by side or above one another at six, four and three columns (the three-thread weave: at six and three).
 */
const WEAVE: Record<number, string> = {
	4: "ADCBCBDADABC",
	3: "ACBCBABACACB",
	2: "ABABAB",
	1: "AAAAAA",
}

/** The row every width fills whole: six cells (one row of six, two of three). */
const ROW = 6

/**
 * One block: the threads' items laid along the weave. A thread on its way gets blank cells; a thread that runs
 * short borrows from the others; what still can't be filled is cut back to whole rows.
 */
export function weave(
	id: string,
	threads: readonly Thread[],
	supply: ReadonlyMap<string, readonly WallItem[]>,
	turn = 0,
): Block | null {
	const pattern = WEAVE[threads.length]
	if (!pattern) return null
	const taken = new Map<string, number>()
	const take = (thread: Thread, slot: number): WallCell | null => {
		if (thread.pending)
			return {
				id: `blank-${id}-${slot}`,
				name: "",
				title: null,
				card: null,
				note: null,
				thread,
				blank: true,
			}
		const list = supply.get(thread.id) ?? []
		const at = taken.get(thread.id) ?? 0
		if (at >= list.length) return null
		taken.set(thread.id, at + 1)
		return { ...list[at], thread, blank: false }
	}
	const letters = [...pattern].map((letter) => (letter.charCodeAt(0) - 65 + turn) % threads.length)
	const first = letters.map((index, slot) => take(threads[index], slot))
	const cells: WallCell[] = []
	for (const [slot, cell] of first.entries()) {
		const filled =
			cell ??
			threads
				.filter((thread) => !thread.pending)
				.map((thread) => take(thread, slot))
				.find((lent) => lent !== null) ??
			null
		if (filled) cells.push(filled)
	}
	const whole = cells.length - (cells.length % ROW)
	if (whole < ROW) return null
	const kept = cells.slice(0, whole)
	return { id, threads: threads.filter((thread) => kept.some((cell) => cell.thread === thread)), cells: kept }
}

const chunks = <T>(list: readonly T[], size: number): T[][] => {
	const out: T[][] = []
	for (let i = 0; i + size <= list.length; i += size) out.push(list.slice(i, i + size))
	return out
}

/**
 * The whole wall: a member's own lists first (one block), then their personal sparks (a block of their own when
 * there are three), then the deal in blocks of four sparks. No title hangs twice.
 */
export function buildWall(sparks: readonly Spark[], doors: readonly Door[] | null): Block[] {
	const used = new Set<string>()
	const fresh = (items: readonly WallItem[], count: number): WallItem[] => {
		const out: WallItem[] = []
		for (const item of items) {
			if (out.length >= count) break
			if (used.has(item.id)) continue
			used.add(item.id)
			out.push(item)
		}
		return out
	}
	const blocks: Block[] = []

	if (doors) {
		const shown = doors.filter((door) => door.pending || door.titles.length > 0).slice(0, 4)
		const threads = shown.map(doorThread)
		const each = threads.length ? Math.ceil((WEAVE[threads.length] ?? "").length / threads.length) : 0
		const supply = new Map<string, WallItem[]>()
		for (const thread of threads) {
			const titles = thread.door?.titles ?? []
			supply.set(
				thread.id,
				fresh(
					titles.filter((title) => title.card.poster_path).map((title) => itemOfCard(title.card, title.line ?? null)),
					each + 1,
				),
			)
		}
		const block = weave("own", threads, supply)
		if (block) blocks.push(block)
	}

	const personal = sparks.filter((spark) => spark.personal)
	const rest = sparks.filter((spark) => !spark.personal)
	const groups: Spark[][] =
		personal.length === 3 ? [personal, ...chunks(rest, 4)] : chunks([...personal, ...rest], 4)
	for (const [index, group] of groups.entries()) {
		const threads = group.map(sparkThread)
		const each = 12 / group.length
		const supply = new Map<string, WallItem[]>()
		for (const spark of group) supply.set(spark.id, fresh(spark.titles.map(itemOfTitle), each + 1))
		const block = weave(`deal-${group[0].id}`, threads, supply, index)
		if (block) blocks.push(block)
	}
	return blocks
}
