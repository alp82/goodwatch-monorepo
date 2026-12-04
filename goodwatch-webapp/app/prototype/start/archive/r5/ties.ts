// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r5 (from y1): which of the taste's traits a
// recommendation is tied to. Pure.
// A recommendation is tied to a trait only when it has that trait itself (the kit's `traitsOf`, already in
// `pick.shared`). It gets two at most: the two it stands out for the most, by its own scores (the kit's
// `strengthOf`). So with one loved title, where every recommendation has most of the traits, the ties still differ
// from card to card, and each says what that card is strongest in. A trait that would be left without a card takes a
// place on one that has it, where that leaves no other trait bare.
import { type RecKey, type TasteFacts, recKey, strengthOf } from "~/prototype/start/kit"
import type { Ranked } from "./ranked"

/** The most traits a recommendation is tied to. */
const TIES = 2

/** Each recommendation's traits (their keys), in the read's order. Empty: it comes straight from a loved title. */
export function tiesOf(ranked: Ranked, words: readonly string[], facts: TasteFacts): Map<RecKey, string[]> {
	const rows = ranked.map((pick) => {
		const key = recKey(pick.title)
		const has = pick.shared.filter((trait) => words.includes(trait))
		const strongest = [...has].sort((a, b) => strengthOf(facts, key, b) - strengthOf(facts, key, a))
		return { key, has, tied: strongest.slice(0, TIES) }
	})
	for (const word of words) {
		if (rows.some((row) => row.tied.includes(word))) continue
		const able = rows.filter((row) => row.has.includes(word))
		const roomy = able.find((row) => row.tied.length < TIES)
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
