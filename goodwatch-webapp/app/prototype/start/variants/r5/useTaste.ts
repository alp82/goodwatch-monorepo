// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant r5: the taste so far.
// The kit's round 7 read (`useTasteRead`: always two or three diverse traits from the first loved title on, and one
// sentence; the facts behind it are the kit's shared store). This file only shapes it for the page: the read as one
// stable object (it changes exactly when what it says changes), and its traits as the words the page shows.
import { useMemo } from "react"
import { type SparkTitle, type TasteRead, useTasteRead } from "~/prototype/start/kit"

export interface Taste {
	read: TasteRead
	/** A loved title's facts are still on their way (the read before it stays meanwhile). */
	reading: boolean
}

/** A trait as the page shows it: its key, its color, its words as the sentence says them, and its short name. */
export type Word = { key: string; ink: string; words: string; label: string; titles: readonly string[] }

/** The read's traits in the sentence's order, each with the words the sentence uses for it ("politics"). */
export function wordsOf(read: TasteRead): Word[] {
	return read.traits.map((trait) => ({
		key: trait.key,
		ink: trait.hue,
		words: read.sentence.parts.find((part) => part.trait === trait.key)?.text ?? trait.label.toLowerCase(),
		label: trait.label,
		titles: trait.titles,
	}))
}

export function useTaste(/** Oldest first. */ loved: readonly SparkTitle[]): Taste {
	const { traits, sentence, state, reading } = useTasteRead(loved)
	// The kit's hook answers a new object whenever any title's facts arrive; the read inside it only changes with
	// the loved titles. So: by its parts.
	return useMemo(() => ({ read: { traits, sentence, state }, reading }), [traits, sentence, state, reading])
}
