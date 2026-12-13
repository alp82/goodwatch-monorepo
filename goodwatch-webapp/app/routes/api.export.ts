import type { ActionFunctionArgs } from "@remix-run/node"
import { getUserIdFromRequest } from "~/utils/auth"
import { query } from "~/utils/crate"
import { record } from "~/server/badges/record.server"
import { classify, type Change } from "~/server/badges/activity"
import { completeExport, exportKey, refuseExport, type ExportTitle } from "~/server/badges/export"
import { rateLimiter } from "~/server/rate-limit.server"

export async function action({ request }: ActionFunctionArgs) {
	if (request.method !== "POST" || request.headers.get("X-GoodWatch-Action") !== "1")
		return new Response(null, { status: 400 })
	const user = await getUserIdFromRequest({ request, fresh: true })
	if (!user) return new Response(null, { status: 401 })
	const refused = await refuseExport(rateLimiter, user)
	if (refused) return refused
	const read = <T extends {}>(sql: string) => query<T>(sql + " LIMIT 1000000", [user])
	const [events, imports] = await Promise.all([
		read<{ payload: string }>(
			"SELECT payload FROM doc.user_badge_activity WHERE user_id=? AND kind IN ('score','watch','part')",
		),
		read<ExportTitle>(
			"SELECT media_type,tmdb_id FROM doc.user_import_item WHERE user_id=? AND apply_state IN ('added','updated') AND tmdb_id IS NOT NULL AND kind IN ('rating','watch','episode','episode_rating','watched')",
		),
	])
	const excluded = new Set(imports.map(exportKey))
	const activity = classify(events.map((e) => JSON.parse(e.payload) as Change))
	for (const r of activity) if (r.quiet) excluded.add(r.type + ":" + r.id)
	for (const r of activity)
		if (!r.quiet && (r.watch || r.score)) excluded.delete(r.type + ":" + r.id)
	return completeExport(
		async () => {
			const [scores, watches, parts, states, wishlist, lists] = await Promise.all([
				read<ExportTitle & { score: number | null }>(
					"SELECT media_type,tmdb_id,score,review,created_at,updated_at FROM doc.user_score WHERE user_id=?",
				),
				read<ExportTitle & { origin: string }>(
					"SELECT media_type,tmdb_id,season_number,episode_number,watched_at,watched_at_precision,origin,pass,created_at FROM doc.user_watch_log WHERE user_id=?",
				),
				read<{ tmdb_id: number }>(
					"SELECT tmdb_id,scope,season_number,episode_number,ranges,label,score,created_at,updated_at FROM doc.user_episode_score WHERE user_id=?",
				),
				read(
					"SELECT media_type,tmdb_id,state,state_changed_at,pass FROM doc.user_watch_state WHERE user_id=?",
				),
				read("SELECT media_type,tmdb_id,created_at FROM doc.user_wishlist WHERE user_id=?"),
				read(
					"SELECT title,items,visibility,created_at,updated_at FROM doc.user_list WHERE user_id=? AND deleted_at IS NULL",
				),
			])
			return { scores, watches, parts, states, wishlist, lists }
		},
		(row) => record(user, [row]),
		excluded,
	)
}
