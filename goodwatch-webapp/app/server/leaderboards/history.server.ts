// Leaderboard history: each member's count per category and period, saved by the hourly board job on a deployed
// server (snapshot.server.ts) into doc.leaderboard_value, and read back for the periods before the current one so a
// board can rank them by today's rules (domain/leaderboard-history.ts). A period's saved counts are its last hourly
// save, so up to an hour before it ended.
import { CATEGORIES, RANGES, type Range, type Tally } from "../../domain/leaderboards.ts"
import { previousStarts } from "../../domain/leaderboard-history.ts"

type Write = (sql: string, params?: (string | number | Date)[]) => Promise<unknown>
type SavedRow = { period_start: number | string; category: string; user_id: string; value: number }
type Read = (sql: string, params?: (string | number | Date)[]) => Promise<SavedRow[]>

/** The part of a board snapshot the save needs. */
export type SavedSnapshot = {
	builtAt: number
	ranges: Record<Range, { start: number; tally: Tally }>
}

const COLUMNS = "period,period_start,category,user_id,value,updated_at"
const BATCH = 500
const emptyTally = (): Tally =>
	Object.fromEntries(CATEGORIES.map((c) => [c.key, {}])) as unknown as Tally

/**
 * Upserts every non-zero count of the current week, month and season, then deletes that period's rows this save
 * didn't touch (a count that dropped to zero). Only past periods are ever read, so the current rows can change freely.
 */
export async function saveValues(snapshot: SavedSnapshot, run: Write) {
	const stamp = new Date(snapshot.builtAt)
	const rows: (string | number | Date)[][] = []
	for (const range of RANGES) {
		const { start, tally } = snapshot.ranges[range]
		for (const c of CATEGORIES)
			for (const [user, value] of Object.entries(tally[c.key]))
				if (value > 0) rows.push([range, new Date(start), c.key, user, value, stamp])
	}
	for (let i = 0; i < rows.length; i += BATCH) {
		const batch = rows.slice(i, i + BATCH)
		await run(
			`INSERT INTO doc.leaderboard_value (${COLUMNS}) VALUES ${batch.map(() => "(?,?,?,?,?,?)").join(",")} ON CONFLICT (period,period_start,category,user_id) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at`,
			batch.flat(),
		)
	}
	// A DELETE ... WHERE matches against the last refresh, where a row just updated still has its old stamp.
	await run("REFRESH TABLE doc.leaderboard_value")
	for (const range of RANGES)
		await run(
			"DELETE FROM doc.leaderboard_value WHERE period=? AND period_start=? AND updated_at<?",
			[range, new Date(snapshot.ranges[range].start), stamp],
		)
}

const toMs = (v: number | string | Date) =>
	typeof v === "number" ? v : v instanceof Date ? v.getTime() : Date.parse(v)

/**
 * The `n` periods before the one starting at `start`, newest first, as tallies. Null when the period just before has
 * nothing saved (the first period after launch) or the read fails: the board then shows no history.
 */
export async function pastTallies(
	range: Range,
	start: number,
	n: number,
	read: Read,
): Promise<{ start: number; tally: Tally }[] | null> {
	const starts = previousStarts(range, start, n)
	let rows: SavedRow[]
	try {
		rows = await read(
			`SELECT period_start,category,user_id,value FROM doc.leaderboard_value WHERE period=? AND period_start IN (${starts.map(() => "?")}) LIMIT 1000000`,
			[range, ...starts.map((s) => new Date(s))],
		)
	} catch (error) {
		console.error("Leaderboard history:", error)
		return null
	}
	const periods = starts.map((s) => ({ start: s, tally: emptyTally() }))
	const index = new Map(starts.map((s, i) => [s, i]))
	for (const r of rows) {
		const i = index.get(toMs(r.period_start))
		const values =
			i == null ? null : (periods[i].tally as Record<string, Record<string, number>>)[r.category]
		if (values) values[r.user_id] = Number(r.value)
	}
	const before = periods[0].tally
	if (!CATEGORIES.some((c) => Object.keys(before[c.key]).length)) return null
	return periods
}
