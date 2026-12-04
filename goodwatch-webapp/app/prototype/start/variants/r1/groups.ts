// PROTOTYPE (start page, round 8) - throwaway, never merge. Variant r1, "Taste row": which recommendation stands
// under which trait. Pure.
// The taste row's trait columns stand over the recommendations: under "witty" stand the witty ones. Each trait gets
// the same number of places (two of three traits, three of two). A place goes to the best recommendation that is
// tied to that trait alone, then to one tied to it and another; a place no such card is left for takes the next
// best one (its own underline says what it has). What is left over stands after the groups, best first.
import { type RecKey, recKey } from "~/prototype/start/kit"
import type { Ranked, Rec } from "./ranked"

export type Grouped = {
	/** The cards under the trait columns, group after group (a group's places that found no card are left out). */
	groups: { trait: string; picks: Rec[] }[]
	/** The ones after the groups. */
	tail: Rec[]
}

export function groupRecs(
	/** Best first. */
	ranked: Ranked,
	/** Each recommendation's traits (ties.ts), two at most. */
	ties: ReadonlyMap<RecKey, readonly string[]>,
	/** The read's traits, in the sentence's order. */
	traits: readonly string[],
	/** How many places stand under the trait columns together, and after them. */
	grouped: number,
	tail: number,
): Grouped {
	if (!traits.length) return { groups: [], tail: ranked.slice(0, grouped + tail) }
	const per = Math.max(1, Math.floor(grouped / traits.length))
	const left = [...ranked]
	const take = (fits: (tied: readonly string[]) => boolean): Rec | null => {
		const at = left.findIndex((pick) => fits(ties.get(recKey(pick.title)) ?? []))
		return at < 0 ? null : left.splice(at, 1)[0]
	}
	const groups = traits.map((trait) => ({ trait, picks: [] as Rec[] }))
	// A round at a time, so no trait takes what another needs more: first the cards that have one trait only.
	for (const fits of [
		(trait: string) => (tied: readonly string[]) => tied.length === 1 && tied[0] === trait,
		(trait: string) => (tied: readonly string[]) => tied.includes(trait),
	])
		for (let place = 0; place < per; place++)
			for (const group of groups) {
				if (group.picks.length >= per) continue
				const pick = take(fits(group.trait))
				if (pick) group.picks.push(pick)
			}
	// The cards that have none of the traits never stand under one: they go last.
	for (const group of groups)
		while (group.picks.length < per) {
			const pick = take((tied) => tied.length > 0)
			if (!pick) break
			group.picks.push(pick)
		}
	return { groups, tail: left.slice(0, tail) }
}
