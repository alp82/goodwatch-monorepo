// The bell's number is asked for on every signed-in page load, so it is kept for a minute per member and the kinds
// they have switched on (a switch change reads an entry of its own). Every Inbox write that changes it resets the
// entry: a new line, a removed actor, viewed lines and Mark all read. What lowers it from outside the Inbox (a block,
// an unfollow, a badge step seen on the Badges tab) shows within the minute.
import { type InboxKind, type InboxSettings, kindsOn } from "~/domain/inbox"
import { getUserSettings } from "~/server/user-settings.server"
import { cached, declareResettableCache, resetCache } from "~/utils/cache"

const COUNT_CACHE = { name: "inbox-count-v1", ttlMinutes: 1, staleMinutes: 0 } as const
declareResettableCache(COUNT_CACHE)

/** The kinds the member has switched on (Settings › Inbox and email). */
export async function kindsSwitchedOn(userId: string): Promise<Set<InboxKind>> {
	return kindsOn((await getUserSettings({ userId })) as InboxSettings)
}

const paramsFor = async (userId: string) => ({
	userId,
	on: [...(await kindsSwitchedOn(userId))].sort().join(","),
})

export type InboxCount = { count: number; fresh: Partial<Record<string, number>> }

export async function cachedCount(
	userId: string,
	count: (userId: string) => Promise<InboxCount>,
): Promise<InboxCount> {
	return cached({
		...COUNT_CACHE,
		target: ({ userId }) => count(userId),
		params: await paramsFor(userId),
	})
}

/** After a write that changes the member's number. Never throws: the entry runs out within the minute anyway. */
export async function resetInboxCount(userId: string) {
	try {
		await resetCache({ name: COUNT_CACHE.name, params: await paramsFor(userId) })
	} catch (error) {
		console.warn("Inbox number not reset:", (error as Error)?.message)
	}
}
