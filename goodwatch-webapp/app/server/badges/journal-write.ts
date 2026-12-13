import { type Change, receipt } from "./activity.ts"

export const JOURNAL_TABLE = "user_badge_activity"
export const JOURNAL_COLUMNS = ["user_id", "event_id", "kind", "logged_at", "by_import", "payload"]
export const journalKind = (r: Change) => r.kind ?? (r.watch ? "watch" : r.part ? "part" : "score")

/**
 * The badge journal for a process that only records events (the YepWatch api): rows go straight to the table
 * through `insert`, which returns how many were new. Score and watch rows need the facts snapshot only the page
 * role reads, so only event rows (with a kind) are stored. The page role's queue counts them; a failed write never
 * fails the caller.
 */
export function directJournal(
	insert: (rows: unknown[][]) => Promise<number>,
	recount: (user: string) => void,
) {
	return async (user: string, rows: Change[]) => {
		const events = rows.filter((r) => r.kind)
		if (!events.length) return
		try {
			const stored = await insert(
				events.map((r) => [
					user,
					receipt(r),
					journalKind(r),
					r.at,
					!!r.imported,
					JSON.stringify(r),
				]),
			)
			if (stored) recount(user)
		} catch {
			console.warn("Badge activity unavailable during write")
		}
	}
}
/** An insert for `directJournal` over a plain SQL client (the YepWatch api's room connection). */
export function sqlJournalInsert(
	sql: (stmt: string, args?: unknown[]) => Promise<{ rowcount: number }>,
) {
	return async (rows: unknown[][]) => {
		const tuple = `(${JOURNAL_COLUMNS.map(() => "?").join(",")})`
		const result = await sql(
			// The table is spelled out so the grant tests see the write.
			`INSERT INTO doc.user_badge_activity (${JOURNAL_COLUMNS.join(",")}) VALUES ${rows.map(() => tuple).join(",")} ON CONFLICT (user_id,event_id) DO NOTHING`,
			rows.flat(),
		)
		return result.rowcount
	}
}
