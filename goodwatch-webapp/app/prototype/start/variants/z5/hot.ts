// PROTOTYPE (start page, round 7) - throwaway, never merge. Variant z5, "Your taste card": what a pointer or the
// focus is on. The taste card (right) and the recommendations (left, under the results) are two things on the page,
// tied by color only: pointing at a trait on the card lights the recommendations and the loved posters that have
// it; pointing at a recommendation lights the traits it has. The page holds this, both read it.

export type Hot = {
	/** A trait of the taste (its key). */
	word: string | null
	/** A recommendation (its title key, "movie:603"). */
	rec: string | null
}

export const NO_HOT: Hot = { word: null, rec: null }

export const NO_WORDS: readonly string[] = []
