// What the recap and the leaderboards count: a member's own, careful actions. Imports and bulk writes never count
// (docs/implementation/community-badges/README.md, Counting rules), and a show counts as finished only by the tracking
// machine's rule 2, the last aired episode watched, never by a one-press Seen.
import { BULK_SCORES_PER_MINUTE } from "../server/stats/members.ts"

/** The score rows a member wrote by hand: no import (`imported` holds "user|key"), no minute of 60 or more scores. */
export function byHand<T extends { user: string; key: string; at: number }>(
	rows: T[],
	imported: ReadonlySet<string>,
): T[] {
	const perMinute = new Map<string, number>()
	const minute = (r: T) => r.user + "|" + Math.floor(r.at / 60_000)
	for (const r of rows) perMinute.set(minute(r), (perMinute.get(minute(r)) ?? 0) + 1)
	return rows.filter(
		(r) =>
			!imported.has(r.user + "|" + r.key) &&
			(perMinute.get(minute(r)) ?? 0) < BULK_SCORES_PER_MINUTE,
	)
}

/** Watches the member logged one by one, up to an episode, by season or with a score: what rule 2 counts. */
export const FINISHING_ORIGINS = ["single", "upto", "season", "score"]

export type ShowWatch = { show: number; s: number; e: number; at: number; origin: string }
export type AiredEpisode = { s: number; e: number; air: number }

/**
 * Every moment a show reached Seen by rule 2: a watch of the regular episode that was the last aired one when it was
 * logged. A show can finish more than once (another pass); callers count each show once per period.
 */
export function finishes(
	watches: ShowWatch[],
	episodes: ReadonlyMap<number, AiredEpisode[]>,
): { show: number; at: number }[] {
	const out: { show: number; at: number }[] = []
	for (const w of watches) {
		if (w.s <= 0 || !FINISHING_ORIGINS.includes(w.origin)) continue
		let last: AiredEpisode | null = null
		for (const ep of episodes.get(w.show) ?? [])
			if (
				ep.s > 0 &&
				ep.air <= w.at &&
				(!last || ep.s > last.s || (ep.s === last.s && ep.e > last.e))
			)
				last = ep
		if (last && last.s === w.s && last.e === w.e) out.push({ show: w.show, at: w.at })
	}
	return out.sort((a, b) => a.at - b.at)
}
