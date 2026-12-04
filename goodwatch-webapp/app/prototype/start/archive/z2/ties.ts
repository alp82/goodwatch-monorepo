// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z2 (from y1): which of the taste's traits a
// recommendation is tied to. Pure.
// A recommendation is tied to a trait only when it has it itself (the kit's `traitsOf`, at the trait's own bar).
// The threads are few: every card gets ONE, to the trait it stands out for the most (`strengthOf`). A trait that
// would be left without a card then takes a second place on a card that has it (the one with the fewest threads),
// so every trait leads somewhere whenever a recommendation has it. A card never has more than two.
import { type RecKey, type TasteFacts, type TasteRead, recKey, strengthOf, traitsOf } from "~/prototype/start/kit"
import type { Ranked } from "./ranked"

/** The traits a recommendation is tied to at first, and the most it can end up with. */
const TIES = 1
const MOST = 2

/** Each recommendation's traits (their keys), in the read's order. Empty: it comes straight from a loved title. */
export function tiesOf(ranked: Ranked, read: Pick<TasteRead, "traits">, facts: TasteFacts): Map<RecKey, string[]> {
	const words = read.traits.map((trait) => trait.key)
	const rows = ranked.map((pick) => {
		const key = recKey(pick.title)
		const has = traitsOf(read, facts, key)
		const strongest = [...has].sort((a, b) => strengthOf(facts, key, b) - strengthOf(facts, key, a))
		return { key, has, tied: strongest.slice(0, TIES) }
	})
	for (const word of words) {
		if (rows.some((row) => row.tied.includes(word))) continue
		const able = rows.filter((row) => row.has.includes(word))
		const roomy = able.filter((row) => row.tied.length < MOST).sort((a, b) => a.tied.length - b.tied.length)[0]
		if (roomy) {
			roomy.tied.push(word)
			continue
		}
		for (const row of able) {
			const weakest = row.tied[row.tied.length - 1]
			if (rows.some((other) => other !== row && other.tied.includes(weakest))) {
				row.tied[row.tied.length - 1] = word
				break
			}
		}
	}
	return new Map(rows.map((row) => [row.key, words.filter((word) => row.tied.includes(word))]))
}
