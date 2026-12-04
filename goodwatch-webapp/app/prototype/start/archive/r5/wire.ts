// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r5, "Point and see": the lines' geometry. Pure.
// Every line is orthogonal with rounded corners, in px of the section's own box (Panel.tsx measures, this draws).
// - The short lines at rest (a wide screen): from behind the loved posters, one lane per trait, each turning down
//   into the head of its trait's column. The farthest column takes the top lane, so no two ever cross.
// - The live line (one trait at a time): from under the trait's words straight down, along one track under the
//   recommendations' row, and up as short stems into the cards that have the trait. A stem ends at the foot of the
//   card's bar, at the card's middle. Nothing crosses a poster or a word: the track runs under everything.
//   For a pointed-at card with two traits the two lines nest: the left trait takes the lower lane and the card's
//   right half, so they never cross either.
// - A phone's rail: a thin line over the cards, short stems down onto the cards that have the trait.
// Each stroke says how long it takes to draw and when it starts, so the stems rise as the line passes under them.

/** A card's bar: its left and right edge and its top, in the section's px. */
export type Bar = { left: number; right: number; top: number }
/** A trait's column: its middle, and the foot of its words. */
export type Col = { x: number; foot: number }

/** One trait's line to the cards (`slots`) that have it. */
export type LineSpec = {
	trait: string
	ink: string
	/** The trait's column (its place in the sentence). */
	col: number
	slots: readonly number[]
	/** 0: the track; 1: the lane under it (the outer of two nested lines). */
	lane: number
	/** Where on the card its stem ends: the middle, or the middle of the bar's left or right half. */
	at: "center" | "left" | "right"
}

export type Stroke = { key: string; d: string; ink: string; dur: number; delay: number }
export type Plan = {
	strokes: Stroke[]
	/** ms after which a card's stem has landed (its poster lifts, its bar thickens), by slot. */
	lands: Map<number, number>
}

export const NO_PLAN: Plan = { strokes: [], lands: new Map() }

/** A corner's radius, and about how long its curve is. */
const R = 8
const TURN = R * 1.62
/** A lit bar is this tall (r5.css scales it): a stem ends at its foot. */
export const BAR_LIT = 5
/** The track runs this far under a bar's top edge; a second lane this far under the track. */
const TRACK = 19
const LANE = 6
/** ms a stem takes to rise. */
const STEM = 130

const half = (n: number) => Math.round(n * 2) / 2

const stemX = (bar: Bar, at: LineSpec["at"]) => {
	const quarter = (bar.right - bar.left - 3) / 4
	return half(at === "center" ? (bar.left + bar.right) / 2 : at === "left" ? bar.left + quarter : bar.right - quarter)
}

/** The live lines on a wide screen. `dur`: ms the line takes from the words to its last card. */
export function rowPlan(cols: readonly Col[], bars: readonly Bar[], lines: readonly LineSpec[], dur: number): Plan {
	const strokes: Stroke[] = []
	const lands = new Map<number, number>()
	if (!bars.length) return NO_PLAN
	const floor = Math.max(...bars.map((bar) => bar.top))
	for (const line of lines) {
		const col = cols[line.col]
		const targets = line.slots
			.flatMap((slot) => (bars[slot] ? [{ slot, x: stemX(bars[slot], line.at), end: bars[slot].top + BAR_LIT }] : []))
			.sort((a, b) => a.x - b.x)
		const last = targets[targets.length - 1]
		if (!col || !last) continue
		const track = floor + TRACK + line.lane * LANE
		const from = Math.min(col.foot + 1, track - R - 2)
		// A card that stands left of its trait's words (it never does in this layout): no line rather than a knot.
		if (last.x - R < col.x + R) continue
		const down = track - R - from
		const length = down + TURN + (last.x - col.x - 2 * R) + TURN + (track - R - last.end)
		strokes.push({
			key: `${line.trait}:line`,
			d: `M${col.x} ${from}V${track - R}Q${col.x} ${track} ${col.x + R} ${track}H${last.x - R}Q${last.x} ${track} ${last.x} ${track - R}V${last.end}`,
			ink: line.ink,
			dur,
			delay: 0,
		})
		lands.set(last.slot, Math.max(lands.get(last.slot) ?? 0, dur - 60))
		for (const target of targets.slice(0, -1)) {
			const delay = Math.round((dur * (down + TURN + (target.x - col.x - R))) / length)
			strokes.push({
				key: `${line.trait}:${target.slot}`,
				d: `M${target.x} ${track}V${target.end}`,
				ink: line.ink,
				dur: STEM,
				delay,
			})
			lands.set(target.slot, Math.max(lands.get(target.slot) ?? 0, delay + STEM - 50))
		}
	}
	return { strokes, lands }
}

/** The short lines at rest: from behind the loved posters (`fromX`) into each column's head. */
export function fanLines(
	rowTop: number,
	fromX: number,
	cols: readonly Col[],
	inks: readonly string[],
): { key: number; d: string; ink: string; dot: { x: number; y: number } }[] {
	const n = cols.length
	const head = rowTop + FAN_HEAD
	return cols.map((col, i) => {
		const lane = rowTop + 10 + (n - 1 - i) * 6
		const turn = 10
		return {
			key: i,
			d: `M${fromX} ${lane}H${col.x - turn}Q${col.x} ${lane} ${col.x} ${lane + turn}V${head - 3}`,
			ink: inks[i] ?? "#e5e7eb",
			dot: { x: col.x, y: head },
		}
	})
}
/** Where a column's dot stands under the row's top edge (r5.css starts the columns' words 8 px under it). */
export const FAN_HEAD = 40

/** A phone's rail: where the thin line runs over the cards, and where a stem ends (the cards' top edge is at 24). */
const RAIL_LINE = 12
const RAIL_END = 22.5

/** The live line over a phone's rail, in the rail's own px (it scrolls with the cards). */
export function railPlan(bars: readonly Bar[], line: LineSpec | null, dur: number): Plan {
	if (!line || !bars.length) return NO_PLAN
	const targets = line.slots
		.flatMap((slot) => (bars[slot] ? [{ slot, x: stemX(bars[slot], "center") }] : []))
		.sort((a, b) => a.x - b.x)
	const last = targets[targets.length - 1]
	if (!last) return NO_PLAN
	const from = bars[0].left
	if (last.x - R <= from) return NO_PLAN
	const along = last.x - R - from
	const length = along + TURN + (RAIL_END - RAIL_LINE - R)
	const strokes: Stroke[] = [
		{
			key: `${line.trait}:line`,
			d: `M${from} ${RAIL_LINE}H${last.x - R}Q${last.x} ${RAIL_LINE} ${last.x} ${RAIL_LINE + R}V${RAIL_END}`,
			ink: line.ink,
			dur,
			delay: 0,
		},
	]
	const lands = new Map<number, number>([[last.slot, dur - 60]])
	for (const target of targets.slice(0, -1)) {
		const delay = Math.round((dur * (target.x - from)) / length)
		strokes.push({
			key: `${line.trait}:${target.slot}`,
			d: `M${target.x} ${RAIL_LINE}V${RAIL_END}`,
			ink: line.ink,
			dur: STEM,
			delay,
		})
		lands.set(target.slot, delay + STEM - 50)
	}
	return { strokes, lands }
}
