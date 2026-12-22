// The browser's TanStack Query client, as the app and its error page make it.
import { MutationCache, QueryClient } from "@tanstack/react-query"
import { clearLoaderCache, onLoaderCacheCleared } from "~/navigation/instant-navigation"

/** First in the key of every query that shows one of the member's own lists with Discover's filters. */
export const MEMBER_LIST_KEY = "member-list"

export function createQueryClient(): QueryClient {
	const client = new QueryClient({
		// Every write through a mutation hook (scores, lists, settings) may change a kept page's data.
		mutationCache: new MutationCache({ onSettled: () => clearLoaderCache() }),
		defaultOptions: {
			queries: {
				// With SSR, we usually want to set some default staleTime
				// above 0 to avoid refetching immediately on the client
				staleTime: 60 * 1000,
			},
		},
	})
	// Any write, a plain `fetch` included (installWriteWatch), may change a member's list. It loads again when it is
	// next opened. On the page itself a title just taken off stays in place, so the same button puts it back.
	if (typeof document !== "undefined")
		onLoaderCacheCleared(() => {
			void client.invalidateQueries({ queryKey: [MEMBER_LIST_KEY], refetchType: "none" })
		})
	return client
}
