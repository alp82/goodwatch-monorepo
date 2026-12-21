// The Community Overview's week, built in one go and kept in the shared cache: ten minutes fresh, then served stale for
// up to an hour while one refresh runs in the background, so a request waits only when nothing is there at all. A
// deployed page server refreshes it every few minutes on its own (startOverviewRefresh), so visitors never do.
import { lastSevenDays } from "~/domain/activity"
import { isDeployed } from "~/server/deployed.server"
import { cached } from "~/utils/cache"
import { readPublicWeek } from "./activity.server"
import { memberLists } from "./member-search.server"
import { listsThisWeek, weekOverview } from "./overview"
import { weekStats } from "./week.server"

/** Share lists of the week the page shows at most. */
const LISTS = 2
const REFRESH_MS = 4 * 60 * 1000

async function buildOverview({ start }: { start: number }) {
	const now = Date.now()
	const [rows, week, lists] = await Promise.all([
		readPublicWeek(now),
		weekStats(now),
		memberLists(null).catch((error) => {
			console.warn("Community overview: share lists unavailable", error)
			return []
		}),
	])
	return {
		...weekOverview(rows, start, { members: week.members, ratings: week.ratings }),
		lists: listsThisWeek(lists, start).slice(0, LISTS),
	}
}

export function communityOverview(now = Date.now()) {
	return cached({
		name: "community-overview-v3",
		params: { start: lastSevenDays(now) },
		ttlMinutes: 10,
		staleMinutes: 60,
		target: buildOverview,
	})
}
export type CommunityOverview = Awaited<ReturnType<typeof communityOverview>>

const started = Symbol.for("goodwatch.community-overview.refresh")
const flags = globalThis as typeof globalThis & { [started]?: boolean }

/** For a page server (entry.server.tsx): on a deployed one, keeps the week warm so no visitor builds it. */
export function startOverviewRefresh(): void {
	if (flags[started] || !isDeployed()) return
	flags[started] = true
	const look = () =>
		void communityOverview().catch((error) =>
			console.warn("Community overview refresh failed", error),
		)
	setTimeout(look, 40_000).unref()
	setInterval(look, REFRESH_MS).unref()
}
