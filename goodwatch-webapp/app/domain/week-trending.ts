// The week's trending titles, Popular now's fill on a member's start page (docs/implementation/start-page-redesign.md,
// "Member lists"). The source is TMDB's daily trending as the buzz flow keeps it (`doc.buzz_trending`: one capture a
// day of up to TRENDING_DEPTH movies and as many shows, each ranked within its kind), over the last TRENDING_DAYS days.
import { type TitleKey, titleKey } from "~/utils/title-key"

/** How many days the week's trending sums. */
export const TRENDING_DAYS = 7
/** The deepest rank a day's capture holds per kind. */
export const TRENDING_DEPTH = 100

/** One title on one day's capture. TMDB names a show's kind "tv". */
export type TrendingRow = { kind: string; tmdb_id: number; rank: number }

/** The first UTC day of the week that ends on `now`'s day, "YYYY-MM-DD". */
export function trendingSince(now: number): string {
	return new Date(now - (TRENDING_DAYS - 1) * 86_400_000).toISOString().slice(0, 10)
}

/**
 * The week's trending titles, best first: on each day a title trended it earns TRENDING_DEPTH + 1 − its rank, so a
 * title high on the list all week leads one that was there a day. Equal points: the lower key first, so the order
 * never flickers.
 */
export function weekTrending(rows: readonly TrendingRow[]): TitleKey[] {
	const points = new Map<TitleKey, number>()
	for (const row of rows) {
		if (!Number.isInteger(row.tmdb_id) || !Number.isFinite(row.rank)) continue
		const key = titleKey(row.kind === "tv" || row.kind === "show" ? "show" : "movie", row.tmdb_id)
		points.set(key, (points.get(key) ?? 0) + Math.max(1, TRENDING_DEPTH + 1 - row.rank))
	}
	return [...points].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([key]) => key)
}
