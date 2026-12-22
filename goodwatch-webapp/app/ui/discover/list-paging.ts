// Paging through one of the member's own lists, which can change while it is on screen.
import type { DiscoverResults } from "~/server/discover-results.server"
import type { TitleKey } from "~/utils/title-key"

/**
 * Where the list's next page starts: behind the loaded titles that are still on it, or undefined at the end. The server
 * cuts a page from the list as it is at that moment, so counting a title taken off meanwhile would skip another.
 */
export function nextListStart(
	pages: readonly Pick<DiscoverResults, "keys" | "total">[],
	lastStart: number,
	onList: (key: TitleKey) => boolean,
): number | undefined {
	const last = pages[pages.length - 1]
	const end = lastStart + (last?.keys.length ?? 0)
	if (!last?.keys.length || end >= last.total) return undefined
	const loaded = new Set(pages.slice(0, -1).flatMap((page) => page.keys))
	const before = loaded.size
	for (const key of last.keys) loaded.add(key)
	// Nothing new on the last page (this tab knows an older list than the server): go on behind it.
	if (loaded.size === before) return end
	return [...loaded].filter(onList).length
}
