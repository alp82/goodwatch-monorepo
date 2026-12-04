// PROTOTYPE (start page, round 1, variant a "The wall") - throwaway, never merge.
// The wall's layout, pure: which tile gets which size, which posters it shows (none twice on the wall), and where a
// visitor can hop from an open tile. The sizes are in poster units: a desktop row is eight posters wide, a tile
// takes 2 to 5 of them, a lead takes 5 and two rows. CSS turns the units into widths (a.css), so the server's HTML
// is the same at every width.
import type { Spark, SparkTitle } from "~/prototype/start/kit"
import type { Door, DoorTitle } from "~/ui/start/member/doors"

/** A tile's subject: a spark of the deal, or one of a member's own lists. */
export type WallItem =
	| { type: "spark"; id: string; spark: Spark }
	| { type: "list"; id: string; door: Door }

export type TilePoster =
	| { type: "spark"; id: string; title: SparkTitle }
	| { type: "card"; id: string; entry: DoorTitle }

export type Placed = {
	item: WallItem
	/** Poster units across (2 to 8). */
	n: number
	/** A lead: two rows of posters and a big header. */
	lead: boolean
	/** Its place on the wall, stable through a re-deal: names its view transition. */
	slot: number
	/** Its step in a re-deal's wave (row plus place in the row). */
	wave: number
}

export type WallRow = {
	key: string
	/** A member's own lists: a row on the desktop, a rail on the phone. */
	band: boolean
	/** A lead beside a stack of two: `tiles[0]` is the lead. */
	block: "left" | "right" | null
	tiles: Placed[]
}

/** How many sparks the wall shows. */
export const WALL_SPARKS = 11

/** The posters a tile carries in the HTML: the widest row any width shows (CSS hides the rest). */
export const TILE_POSTERS = 8
export const LEAD_POSTERS = 12

type Spec = "left" | "right" | number[]

/** The wall's ways to lay eleven tiles: a lead block, two rows, a second block. The seed picks one. */
const PATTERNS: Spec[][] = [
	["left", [3, 2, 3], [4, 4], "right"],
	["left", [4, 4], [2, 3, 3], "right"],
	["left", [2, 4, 2], [3, 5], "right"],
]

/** A row for however many tiles are left. */
const ROW_OF: Record<number, number[]> = { 1: [8], 2: [4, 4], 3: [3, 2, 3], 4: [2, 2, 2, 2] }

const hash = (text: string) => {
	let h = 0
	for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0
	return h
}

const words = (item: WallItem) =>
	item.type === "spark"
		? item.spark.label.length + (item.spark.line?.length ?? item.spark.parts.length * 12) * 0.6
		: item.door.label.length + item.door.note.length * 0.6

/**
 * A block's lead: a member's own spark first; else a mix (two ingredients and a pitch: the most to say on the big
 * tile); else a mood, theme or style; else simply the first.
 */
function leadOf(items: WallItem[]): WallItem {
	const sparks = items.flatMap((item) => (item.type === "spark" ? [item] : []))
	return (
		sparks.find((item) => item.spark.personal) ??
		sparks.find((item) => item.spark.kind === "mix") ??
		sparks.find((item) => ["mood", "theme", "style"].includes(item.spark.kind)) ??
		items[0]
	)
}

/** The row's widest tile goes to the item with the most to say, the narrowest to the shortest; ties keep the order. */
function fit(items: WallItem[], sizes: number[]): { item: WallItem; n: number }[] {
	const bySize = sizes.map((n, at) => ({ n, at })).sort((a, b) => b.n - a.n || a.at - b.at)
	const byWords = items
		.map((item, at) => ({ item, at }))
		.sort((a, b) => words(b.item) - words(a.item) || a.at - b.at)
	const out: { item: WallItem; n: number }[] = []
	bySize.forEach((size, i) => {
		out[size.at] = { item: byWords[i].item, n: size.n }
	})
	return out
}

/**
 * The wall's rows: a member's lists as one band first, then the sparks in the seed's pattern. Whatever is left after
 * the pattern's rows fills one last row.
 */
export function buildWall(band: WallItem[], sparks: WallItem[], seed: string): WallRow[] {
	const rows: WallRow[] = []
	let slot = 0
	const place = (item: WallItem, n: number, lead: boolean, wave: number): Placed => ({
		item,
		n,
		lead,
		slot: slot++,
		wave,
	})
	if (band.length) {
		const sizes = ROW_OF[Math.min(band.length, 4)]
		rows.push({
			key: "band",
			band: true,
			block: null,
			tiles: band.slice(0, 4).map((item, i) => place(item, sizes[i], false, i)),
		})
	}
	const pattern = PATTERNS[hash(seed) % PATTERNS.length]
	let rest = sparks
	let step = 0
	while (rest.length) {
		const spec = pattern[step % pattern.length]
		const need = typeof spec === "string" ? 3 : spec.length
		const at = rows.length
		if (rest.length < need) {
			const sizes = ROW_OF[rest.length]
			rows.push({
				key: `row${at}`,
				band: false,
				block: null,
				tiles: fit(rest, sizes).map(({ item, n }, i) => place(item, n, false, step + i)),
			})
			break
		}
		const items = rest.slice(0, need)
		rest = rest.slice(need)
		if (typeof spec === "string") {
			const lead = leadOf(items)
			const stack = items.filter((item) => item !== lead)
			rows.push({
				key: `row${at}`,
				band: false,
				block: spec,
				tiles: [
					place(lead, 5, true, step + (spec === "left" ? 0 : 1)),
					place(stack[0], 3, false, step + (spec === "left" ? 1 : 0)),
					place(stack[1], 3, false, step + (spec === "left" ? 2 : 1)),
				],
			})
		} else {
			rows.push({
				key: `row${at}`,
				band: false,
				block: null,
				tiles: fit(items, spec).map(({ item, n }, i) => place(item, n, false, step + i)),
			})
		}
		step++
	}
	return rows
}

/** A row without its open tile: the tiles left share the row again, in the same order and slots. */
export function withoutTile(row: WallRow, id: string): WallRow | null {
	const left = row.tiles.filter((tile) => tile.item.id !== id)
	if (!left.length) return null
	const sizes = ROW_OF[left.length] ?? ROW_OF[4]
	return {
		...row,
		block: null,
		tiles: left.map((tile, i) => ({ ...tile, lead: false, n: sizes[i] })),
	}
}

const entryId = (entry: DoorTitle) => `${entry.card.media_type}-${entry.card.tmdb_id}`
const titleId = (title: SparkTitle) => `${title.media_type}-${title.tmdb_id}`

/**
 * Every tile's posters, in wall order, with no title twice on the wall: a title an earlier tile shows is skipped
 * for the tile's next one. A member's lists come first, so they keep their own first titles.
 */
export function pickPosters(rows: readonly WallRow[]): Map<string, TilePoster[]> {
	const used = new Set<string>()
	const out = new Map<string, TilePoster[]>()
	for (const row of rows) {
		for (const tile of row.tiles) {
			const count = tile.lead ? LEAD_POSTERS : TILE_POSTERS
			const picked: TilePoster[] = []
			const all: TilePoster[] =
				tile.item.type === "spark"
					? tile.item.spark.titles.map((title) => ({ type: "spark", id: titleId(title), title }))
					: tile.item.door.titles.map((entry) => ({ type: "card", id: entryId(entry), entry }))
			for (const poster of all) {
				if (picked.length >= count) break
				if (used.has(poster.id)) continue
				used.add(poster.id)
				picked.push(poster)
			}
			out.set(tile.item.id, picked)
		}
	}
	return out
}

const partKeys = (item: WallItem) =>
	item.type === "spark" ? item.spark.parts.map((part) => `${part.kind}:${part.key}`) : []

/**
 * Where to hop from an open tile without going back: first the tiles that share an ingredient with it (for a
 * member's list, their other lists), then simply the next ones on the wall.
 */
export function neighborsOf(open: WallItem, all: readonly WallItem[], count = 3): WallItem[] {
	const at = all.findIndex((item) => item.id === open.id)
	const others = all.filter((item) => item.id !== open.id)
	const keys = new Set(partKeys(open))
	const kin = others.filter((item) =>
		open.type === "list" ? item.type === "list" : partKeys(item).some((key) => keys.has(key)),
	)
	const next = [...all.slice(at + 1), ...all.slice(0, Math.max(at, 0))].filter(
		(item) => item.id !== open.id && !kin.includes(item) && item.type === "spark",
	)
	return [...kin, ...next].slice(0, count)
}

/** "#open=<id>" in the address means that tile is open (the browser's Back closes it). */
export const WALL_HASH = "#wall"
export const openHash = (id: string) => `#open=${id}`
export const openIdOf = (hash: string) => (hash.startsWith("#open=") ? decodeURIComponent(hash.slice(6)) : null)
