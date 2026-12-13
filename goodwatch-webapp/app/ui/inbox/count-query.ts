// The bell's number in the client's query cache (key ["inbox-count", userId]). A viewed line lowers it at once (Q91)
// and the server's answer to the viewed request confirms it. A count read already on its way when a line is viewed
// was computed before that line was viewed, so it is cancelled instead of being allowed to put the old number back.
import type { QueryClient } from "@tanstack/react-query"
import type { KindGroup } from "../../domain/inbox.ts"

export type InboxCount = { count: number; fresh: Partial<Record<KindGroup, number>> }

export const countKey = (userId: string) => ["inbox-count", userId] as const

/** One counted line viewed: the number drops by one. Nothing to lower before the number has loaded. */
export async function dropViewed(client: QueryClient, userId: string, group: KindGroup) {
	await client.cancelQueries({ queryKey: countKey(userId) })
	client.setQueryData<InboxCount>(countKey(userId), (old) =>
		old
			? {
					count: Math.max(0, old.count - 1),
					fresh: { ...old.fresh, [group]: Math.max(0, (old.fresh[group] ?? 0) - 1) },
				}
			: old,
	)
}

/** Mark all read: nothing left to count. */
export async function readAllNow(client: QueryClient, userId: string) {
	await client.cancelQueries({ queryKey: countKey(userId) })
	client.setQueryData<InboxCount>(countKey(userId), { count: 0, fresh: {} })
}

/** The server's number after a viewed or read-all request. */
export function settleCount(client: QueryClient, userId: string, count: InboxCount) {
	client.setQueryData<InboxCount>(countKey(userId), count)
}

/** A viewed request that failed: read the number again rather than keep a guess. */
export function recount(client: QueryClient, userId: string) {
	void client.invalidateQueries({ queryKey: countKey(userId) })
}
