import { badgeSurface, schedule } from "./record.server"
import { type Change, receipt, votes } from "./activity.ts"
import { journalKind } from "./journal-write.ts"

export const voteColumns = [
	"tmdb_user_score_rating_count",
	"imdb_user_score_rating_count",
	"metacritic_user_score_rating_count",
	"metacritic_meta_score_review_count",
	"rotten_tomatoes_audience_score_rating_count",
	"rotten_tomatoes_tomato_score_review_count",
]
export const point = (type: string, id: number) => (type === "movie" ? 1 : 2) * 1e12 + id

/** Capture before the writer changes watch state or invalidates taste. */
export async function snapshots(userId: string, rows: Change[]) {
	const [{ query }, { loadTaste }] = await Promise.all([
		import("../../utils/crate"),
		import("../taste/index.server"),
	])
	const taste = await loadTaste({ kind: "member", userId })
	const facts = new Map<string, Record<string, number | null>>()
	const seen = new Set<string>()
	for (const type of ["movie", "show"]) {
		const ids = [...new Set(rows.filter((r) => r.type === type).map((r) => r.id))]
		for (let offset = 0; offset < ids.length; offset += 500) {
			const batch = ids.slice(offset, offset + 500)
			const marks = batch.map(() => "?").join(",")
			const [titles, states] = await Promise.all([
				query<Record<string, number | null>>(
					`SELECT tmdb_id,goodwatch_overall_score_normalized_percent AS gw,${voteColumns.join(",")}${type === "movie" ? ",letterboxd_user_score_rating_count" : ""} FROM doc."${type}" WHERE tmdb_id IN (${marks}) LIMIT 500`,
					batch,
				),
				query<{ tmdb_id: number }>(
					`SELECT tmdb_id FROM doc.user_watch_state WHERE user_id=? AND media_type=? AND state='seen' AND tmdb_id IN (${marks}) LIMIT 500`,
					[userId, type, ...batch],
				),
			])
			for (const row of titles) facts.set(type + row.tmdb_id, row)
			for (const row of states) seen.add(type + row.tmdb_id)
		}
	}
	return rows.map((r) => {
		const f = facts.get(r.type + r.id)
		return {
			...r,
			match: taste.match([point(r.type, r.id)])[0],
			gw: f?.gw ?? null,
			seen: seen.has(r.type + r.id),
			...votes([...voteColumns, "letterboxd_user_score_rating_count"].map((c) => f?.[c] ?? null)),
		}
	})
}
export async function record(userId: string, rows: Change[]) {
	if (!rows.length) return
	try {
		const { insertRows } = await import("../../utils/crate")
		const surface = badgeSurface.getStore()
		if (surface)
			rows = rows.map((r) => ({
				...r,
				surface,
				source: r.kind || r.watch || r.source === "undo" ? r.source : surface,
			}))
		const data = rows[0].kind || rows[0].watch ? rows : await snapshots(userId, rows)
		const first = data[0]
		if (first.kind === "open" && first.selection) {
			const { query } = await import("../../utils/crate")
			if (first.source === "newly") {
				const [wish] = await query<{ tmdb_id: number }>(
					"SELECT tmdb_id FROM doc.user_wishlist WHERE user_id=? AND tmdb_id=? AND media_type=?",
					[userId, first.id, first.type],
				)
				if (!wish) first.source = first.selection.source = "landed"
			}
			if (first.source === "list") {
				const [list] = await query<{ id: string }>(
					"SELECT id FROM doc.user_list WHERE id=? AND user_id<>? AND visibility<>'private' AND deleted_at IS NULL",
					[first.selection.entity ?? "", userId],
				)
				if (!list) first.source = first.selection.source = "other"
			}
		}
		if (first.transition && first.transition.to === "seen") {
			const { query } = await import("../../utils/crate")
			const [show] = await query<{ status: string }>(
				'SELECT status FROM doc."show" WHERE tmdb_id=?',
				[first.id],
			)
			first.transition.waiting =
				!!show?.status &&
				!["ended", "canceled"].includes(show.status.toLowerCase()) &&
				first.transition.aired > 0
		}
		if (first.kind === "mark" && first.source === "wishlist" && first.added) {
			const { query } = await import("../../utils/crate")
			const [prior] = await query<{ watch_id: string }>(
				"SELECT watch_id FROM doc.user_watch_log WHERE user_id=? AND media_type=? AND tmdb_id=? LIMIT 1",
				[userId, first.type, first.id],
			)
			if (prior) first.source = "rewatch"
		}
		const inserted = await insertRows(
			"user_badge_activity",
			["user_id", "event_id", "kind", "logged_at", "by_import", "payload"],
			data.map((r) => [
				userId,
				receipt(r),
				journalKind(r),
				new Date(r.at),
				!!r.imported,
				JSON.stringify(r),
			]),
			{ conflict: ["user_id", "event_id"] },
		)
		// A repeat (a YepWatch phone re-reading a decided room, say) inserts nothing and needs no recount.
		if (inserted.rowcount) schedule(userId)
	} catch {
		// A badge failure must never turn a committed score into a failed rating. Reconciliation reads surviving rows.
		console.warn("Badge activity unavailable during write")
	}
}
