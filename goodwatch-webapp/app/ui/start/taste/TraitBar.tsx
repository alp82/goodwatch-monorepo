// What a recommendation has of the taste: a thin bar under its card with one place per trait, in the trait's color
// where the card has it. Along a row the bars read as one table. Also here: which traits each recommendation has.
import { useMemo } from "react"
import { type TitleRef, titleRef } from "~/domain/start-roll/roll"
import { type TasteRead, traitsOf } from "~/domain/taste-read"
import type { Ranked } from "./ranked"
import { TASTE_FACTS } from "./taste-facts"
import { useTasteFactsVersion } from "./useTaste"

/** A trait as a bar shows it. */
export type BarTrait = { key: string; ink: string }

export function TraitBar({
	className,
	traits,
	own,
	active,
	empty = false,
}: {
	/** The place's own bar (taste.css). */
	className: string
	/** The taste's traits, in the sentence's order. */
	traits: readonly BarTrait[]
	/** The traits the card has itself. */
	own: ReadonlySet<string> | undefined
	/** The trait that is pointed at. */
	active: string | null
	/** A place without its card yet: the bar keeps its room, without marks. */
	empty?: boolean
}) {
	return (
		<span className={className} aria-hidden>
			{empty
				? null
				: traits.map((trait) => (
						<i
							key={trait.key}
							style={own?.has(trait.key) ? { background: trait.ink } : undefined}
							{...(own?.has(trait.key) ? { "data-start-has": "" } : {})}
							{...(trait.key === active ? { "data-start-on": "" } : {})}
						/>
					))}
		</span>
	)
}

/** Which of the taste's traits each recommendation has itself, by title. Read again when facts arrive. */
export function useTraitsHad(
	ranked: Ranked,
	read: TasteRead,
): ReadonlyMap<TitleRef, ReadonlySet<string>> {
	const version = useTasteFactsVersion()
	return useMemo(
		() =>
			new Map(
				// `version` moves when the facts store, which is changed in place, has more to say.
				(version >= 0 ? ranked : []).map((rec) => {
					const ref = titleRef(rec.title)
					return [ref, new Set(traitsOf(read, TASTE_FACTS, ref))]
				}),
			),
		[ranked, read, version],
	)
}
