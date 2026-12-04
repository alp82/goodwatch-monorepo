// The week's trending titles (domain/week-trending.ts), the same for everyone: one read of the week's daily captures
// of `doc.buzz_trending` (about 200 rows a day), kept an hour in the shared cache. The captures come once a day.
import { type TrendingRow, trendingSince, weekTrending } from "~/domain/week-trending"
import { cached } from "~/utils/cache"
import { query } from "~/utils/crate"
import type { TitleKey } from "~/utils/title-key"

export const WEEK_TRENDING_QUERY =
	"SELECT kind, tmdb_id, rank FROM doc.buzz_trending WHERE snapshot_day >= ? LIMIT 5000"

/** The week's trending titles, best first. */
export async function getWeekTrending(now = Date.now()): Promise<TitleKey[]> {
	const { keys } = await cached({
		name: "start-week-trending-v1",
		params: { since: trendingSince(now) },
		ttlMinutes: 60,
		target: async ({ since }) => ({
			keys: weekTrending(await query<TrendingRow>(WEEK_TRENDING_QUERY, [since])),
		}),
	})
	return keys
}
