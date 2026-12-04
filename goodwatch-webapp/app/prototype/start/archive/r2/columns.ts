// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r2, "Three columns": which recommendation
// stands under which trait. Pure.
// Every trait of the read is a column with `per` places. A recommendation stands in one column only: under the trait
// it fits best (the one it stands out for the most by its own scores, the kit's `strengthOf`), and it keeps, as
// `also`, the other trait of the read it has itself (the next one it stands out for: shown as one small dot in that
// trait's color). One without any of the read's traits stands nowhere.
// The ranked list (ranked.ts) is gone through best first, twice: first every recommendation goes under its best
// trait while that column has room; then the columns that still have room take, in the same order, recommendations
// that have their trait but fit another one better. So the columns fill evenly and the first of the ranking (what
// the dock's tray shows) are in.
import { type RecKey, type TasteFacts, recKey, strengthOf } from "~/prototype/start/kit"
import type { Ranked, Rec } from "./ranked"

export type Placed = { pick: Rec; key: RecKey; also: string[] }
export type Columns = ReadonlyMap<string, readonly Placed[]>

export function columnsOf(ranked: Ranked, traits: readonly string[], per: number, facts: TasteFacts): Columns {
	const columns = new Map<string, Placed[]>(traits.map((trait) => [trait, []]))
	const rows = ranked.flatMap((pick) => {
		const key = recKey(pick.title)
		const has = traits.filter((trait) => pick.shared.includes(trait))
		if (!has.length) return []
		const best = [...has].sort((a, b) => strengthOf(facts, key, b) - strengthOf(facts, key, a))
		return [{ pick, key, best }]
	})
	const placed = new Set<RecKey>()
	const put = (row: (typeof rows)[number], trait: string) => {
		const column = columns.get(trait)
		if (!column || column.length >= per) return false
		column.push({ pick: row.pick, key: row.key, also: row.best.filter((other) => other !== trait).slice(0, 1) })
		placed.add(row.key)
		return true
	}
	for (const row of rows) put(row, row.best[0])
	for (const row of rows) {
		if (placed.has(row.key)) continue
		for (const trait of row.best.slice(1)) if (put(row, trait)) break
	}
	return columns
}
