// The same owner facts serve every viewer. Visibility, custom covers, lists and identity remain request-specific.
import { declareResettableCache, resetCache } from "~/utils/cache"

export const HEADER_LIBRARY_CACHE = {
	name: "profile-header-library-v1",
	ttlMinutes: 5,
	staleMinutes: 0,
} as const

declareResettableCache(HEADER_LIBRARY_CACHE)

export function resetHeaderLibrary(userId: string) {
	return resetCache({ name: HEADER_LIBRARY_CACHE.name, params: { user_id: userId } })
}
