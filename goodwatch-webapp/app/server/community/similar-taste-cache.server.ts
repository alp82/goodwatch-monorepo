import { declareResettableCache, resetCache } from "~/utils/cache"

export const SIMILAR_TASTE_CACHE = {
	name: "community-similar-taste-v1",
	ttlMinutes: 360,
	staleMinutes: 0,
}
declareResettableCache(SIMILAR_TASTE_CACHE)
export function resetSimilarTaste(userId: string) {
	return resetCache({ name: SIMILAR_TASTE_CACHE.name, params: { userId } })
}
