// The score writes on their way for a title, as the query client's mutation cache holds them (useScoreMutation in
// useUserDataMutations.ts carries SCORE_MUTATION_KEY). A write that must land after them (Watch next taking a score
// back) waits for them to settle, so an older write can't arrive last and win.
import type { QueryClient } from "@tanstack/react-query"

export const SCORE_MUTATION_KEY = ["score"] as const

/** Settles once no score write for the title is on its way, saved or not (at once when none is). */
export function scoreWritesSettled(
	client: QueryClient,
	mediaType: string,
	tmdbId: number,
): Promise<void> {
	const cache = client.getMutationCache()
	const pending = () =>
		cache.findAll({
			mutationKey: SCORE_MUTATION_KEY,
			status: "pending",
			predicate: (m) => {
				const v = m.state.variables as { mediaType?: string; tmdbId?: number } | undefined
				return v?.mediaType === mediaType && v?.tmdbId === tmdbId
			},
		}).length > 0
	if (!pending()) return Promise.resolve()
	return new Promise((resolve) => {
		const stop = cache.subscribe(() => {
			if (pending()) return
			stop()
			resolve()
		})
	})
}
