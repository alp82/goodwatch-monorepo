import { declareResettableCache, resetCache } from "~/utils/cache"
export const ACTIVITY_CACHE = {
	name: "community-activity-v1",
	ttlMinutes: 2,
	staleMinutes: 0,
	params: {},
}
declareResettableCache(ACTIVITY_CACHE)
export const resetActivity = () =>
	resetCache(ACTIVITY_CACHE).catch((error) => console.warn("Activity cache reset failed", error))
