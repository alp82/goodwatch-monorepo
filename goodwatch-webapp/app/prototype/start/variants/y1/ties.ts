// PROTOTYPE (start page, round 6) - throwaway, never merge. Variant y1: which of the taste's words a recommendation
// is tied to. Pure.
// A recommendation is tied to a word only when it has that quality itself (taste.ts `hasQuality`, already in
// `pick.shared`). It gets two words at most: the two it stands out for the most, by its own scores. So with one
// loved title, where every recommendation has most of the qualities, the ties still differ from card to card, and
// each says what that card is strongest in. A word that would be left without a card takes a place on one that has
// the quality, where that leaves no other word bare.
import { type RecKey, recKey } from "~/prototype/start/kit"
import type { Ranked } from "./ranked"
import { type Facts, scoreOf } from "./taste"

/** The most words a recommendation is tied to. */
const TIES = 2

/** Each recommendation's words (their quality keys), in the read's order. Empty: it comes straight from a loved title. */
export function tiesOf(ranked: Ranked, words: readonly string[], facts: Facts): Map<RecKey, string[]> {
	const rows = ranked.map((pick) => {
		const key = recKey(pick.title)
		const fact = facts.titles[key]
		const has = pick.shared.filter((quality) => words.includes(quality))
		const strongest = fact
			? [...has].sort((a, b) => scoreOf(facts, fact, b).z - scoreOf(facts, fact, a).z)
			: has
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
