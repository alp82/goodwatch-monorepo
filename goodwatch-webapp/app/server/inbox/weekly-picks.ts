import { weekKey, weekWindow } from "../../domain/weekly-email.ts"
import type { Taste } from "../taste/index.server.ts"
import type { ExplorerPool } from "../explorer/pool.server.ts"
import { titleKey } from "../../utils/title-key.ts"
import { QUALITY_FLOOR } from "../for-you-page/pool.server.ts"

export interface WeeklyPick {
	key: number
	href: string
	title: string
	poster: string
	backdrop: string | null
	match: number
	service: string | null
	detail: string
}

const WEEKS = 8
const SLOTS = 4

export function pickHistory(
	select: (sql: string, args: string[]) => Promise<({ title_key: number } | { week: string })[]>,
	execute: (sql: string, args: (string | number)[]) => Promise<unknown>,
) {
	return {
		async recent(userId: string, week: string) {
			const wednesday = weekWindow(week)!.end
			const weeks = Array.from({ length: WEEKS }, (_, i) =>
				weekKey(wednesday - (i + 1) * 7 * 86400000),
			)
			// A crash can leave a claim after SMTP acceptance. With no reliable list of
			// delivered titles, keep the news but skip picks until that week ages out.
			const where = `user_id = ? AND week IN (${weeks.map(() => "?").join(", ")})`
			const args = [userId, ...weeks]
			const [rows, uncertain] = await Promise.all([
				select(
					`SELECT title_key FROM doc.user_weekly_pick WHERE ${where} LIMIT ${SLOTS * WEEKS}`,
					args,
				),
				select(
					`SELECT week FROM doc.user_weekly_email WHERE ${where} AND state IN ('claimed', 'sent-untracked') LIMIT 1`,
					args,
				),
			])
			if (uncertain.length) return null
			return new Set(
				rows.map((r) => {
					if (!("title_key" in r)) throw new Error("Missing weekly title key")
					return Number(r.title_key)
				}),
			)
		},
		async record(userId: string, week: string, keys: number[]) {
			if (!keys.length) return
			await execute(
				`INSERT INTO doc.user_weekly_pick (user_id, week, slot, title_key) VALUES ${keys.map(() => "(?, ?, ?, ?)").join(", ")} ON CONFLICT (user_id, week, slot) DO NOTHING`,
				keys.flatMap((key, slot) => [userId, week, slot, key]),
			)
			await execute("REFRESH TABLE doc.user_weekly_pick", [])
		},
	}
}

// The Weekly job needs keys, not reviews, watch dates or per-episode aggregates.
// Never recommend from a truncated exclusion list.
const MAX_MARKS = 20_000
export async function weeklyExclusions(
	userId: string,
	select: (
		sql: string,
		args: string[],
	) => Promise<{ media_type: "movie" | "show"; tmdb_id: number }[]>,
) {
	const rows = await select(
		`SELECT media_type, tmdb_id FROM user_score WHERE user_id = ? AND score IS NOT NULL
		UNION ALL SELECT media_type, tmdb_id FROM user_watch_state WHERE user_id = ? AND state <> 'not_started'
		UNION ALL SELECT media_type, tmdb_id FROM user_wishlist WHERE user_id = ?
		UNION ALL SELECT media_type, tmdb_id FROM user_favorite WHERE user_id = ?
		UNION ALL SELECT media_type, tmdb_id FROM user_skipped WHERE user_id = ?
		UNION ALL SELECT media_type, tmdb_id FROM user_not_interested WHERE user_id = ?
		LIMIT ${MAX_MARKS + 1}`,
		[userId, userId, userId, userId, userId, userId],
	)
	if (rows.length > MAX_MARKS) return null
	return new Set(rows.map((r) => titleKey(r.media_type, Number(r.tmdb_id))))
}

interface Selection {
	pool: Pick<ExplorerPool, "display" | "keys" | "rows" | "snapshot" | "n">
	excluded: ReadonlySet<number>
	taste: Pick<Taste, "vector" | "percentile">
	recent: ReadonlySet<number>
	service: ((key: number) => number | null) | null
}

// For you normally broadens small service pools. For a short email keep the service
// restriction even if only one title fits, and never fall back to sample taste.
export function selectWeekly(input: Selection) {
	const { pool, taste, recent, service } = input
	if (!taste.vector) return []
	const candidates: number[] = []
	for (let i = 0; i < pool.n; i++) {
		const key = pool.keys[i]
		const score = pool.snapshot.columns.scores[pool.rows[i]]
		if (
			score === 255 ||
			score < QUALITY_FLOOR ||
			input.excluded.has(key) ||
			recent.has(key) ||
			!pool.display[i].poster ||
			(service && service(key) === null)
		)
			continue
		candidates.push(i)
	}
	const ranks = taste.percentile(candidates.map((i) => pool.keys[i]))
	const ordered = candidates
		.flatMap((i, n) => {
			const rank = ranks[n]
			return rank === null ? [] : [{ i, rank }]
		})
		.sort((a, b) => b.rank - a.rank || pool.keys[a.i] - pool.keys[b.i])
		.map((x) => x.i)
	const lead = ordered.find((i) => pool.display[i].backdrop)
	if (lead === undefined) return []
	return [lead, ...ordered.filter((i) => i !== lead).slice(0, SLOTS - 1)]
}
