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
/** Each export reads the member's whole library; a few a minute and a few dozen a day cover every real use. */
export const EXPORT_WINDOWS = [
	{ limit: 3, seconds: 60 },
	{ limit: 30, seconds: 86400 },
]
type ExportLimiter = {
	take: (
		name: string,
		member: string,
		windows: typeof EXPORT_WINDOWS,
	) => Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }>
}
export async function refuseExport(limiter: ExportLimiter, member: string) {
	const verdict = await limiter.take("export", member, EXPORT_WINDOWS)
	if (verdict.allowed) return null
	return new Response(null, {
		status: 429,
		headers: {
			"Retry-After": String(verdict.retryAfterSeconds),
			"Cache-Control": "private, no-store",
		},
	})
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
