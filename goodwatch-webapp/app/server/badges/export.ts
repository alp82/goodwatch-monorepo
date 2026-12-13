import type { Change } from "./activity.ts"
import { canonicalTitleId } from "../../utils/title-identity.ts"

export type ExportTitle = { media_type: string; tmdb_id: number }
type ExportData = {
	scores: (ExportTitle & { score: number | null })[]
	watches: (ExportTitle & { origin: string })[]
	parts: { tmdb_id: number }[]
	states: unknown[]
	wishlist: unknown[]
	lists: unknown[]
}
export const exportKey = (t: ExportTitle) =>
	t.media_type + ":" + canonicalTitleId(t.media_type, t.tmdb_id)

// Completion is the successful construction of the attachment, after every member-scoped read and serialization.
export async function completeExport(
	load: () => Promise<ExportData>,
	save: (row: Change) => Promise<void>,
	excluded = new Set<string>(),
) {
	const data = await load()
	const response = new Response(JSON.stringify(data, null, 2), {
		headers: {
			"Content-Disposition": 'attachment; filename="goodwatch.json"',
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "private, no-store",
			"X-Content-Type-Options": "nosniff",
		},
	})
	const titles = new Set(
		[
			...data.scores.filter((r) => r.score != null),
			...data.watches.filter((r) => r.origin !== "import"),
			...data.parts.map((p) => ({ media_type: "show", tmdb_id: p.tmdb_id })),
		]
			.map(exportKey)
			.filter((k) => !excluded.has(k)),
	)
	if (titles.size >= 10)
		await save({
			type: "member",
			id: 0,
			at: Date.now(),
			kind: "feature",
			source: "export",
			token: "mine-to-keep",
		})
	return response
}
