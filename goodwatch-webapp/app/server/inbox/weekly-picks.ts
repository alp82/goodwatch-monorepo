import { weekKey, weekWindow } from "../../domain/weekly-email.ts"
import type { Taste } from "../taste/index.server.ts"
import type { ExplorerPool } from "../explorer/pool.server.ts"
import { eligiblePool, type PoolInput } from "../for-you-page/pool.server.ts"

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

interface Selection {
	pool: PoolInput["pool"] & Pick<ExplorerPool, "display">
	ctx: PoolInput["ctx"]
	taste: Pick<Taste, "vector" | "percentile">
	recent: ReadonlySet<number>
	service: ((key: number) => number | null) | null
}

// For you normally broadens small service pools. For a short email keep the service
// restriction even if only one title fits, and never fall back to sample taste.
export function selectWeekly(input: Selection) {
	const { pool, taste, recent, service } = input
	if (!taste.vector) return []
	const { indices } = eligiblePool({ ...input, tasteView: null, onServices: null })
	const candidates = indices.filter(
		(i) =>
			!recent.has(pool.keys[i]) &&
			pool.display[i].poster &&
			(!service || service(pool.keys[i]) !== null),
	)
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
