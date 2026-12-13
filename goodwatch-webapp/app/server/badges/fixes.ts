import type { Change } from "./activity.ts"
import type { Counts } from "./rules.ts"

export type CorrectionFact = {
	entity_kind: string
	tmdb_id: number
	target?: { creditTmdbId?: number; creditMediaType?: string }
	field: string
	status: string
	report_id: string
	updated_at: Date | string | number
}

/** Staff supplies a stable fix reference shared by all reports for that fix. The reporter always comes from the store. */
export async function shipFix(
	report: string,
	fix: unknown,
	deps: {
		staff: boolean
		reporter: (report: string) => Promise<string | null>
		write: (member: string, change: Change) => Promise<void>
	},
) {
	if (!deps.staff) return 403
	if (
		!/^[a-f0-9]{64}$/.test(report) ||
		typeof fix !== "string" ||
		!/^[-a-zA-Z0-9_.]{1,100}$/.test(fix)
	)
		return 400
	const member = await deps.reporter(report)
	if (!member) return 404
	await deps.write(member, {
		type: "member",
		id: 0,
		kind: "fix",
		at: Date.now(),
		source: "shipped",
		token: report,
		fix,
	})
	return 204
}
export function fixCounts(rows: CorrectionFact[], actions: Change[]) {
	const live = rows.filter((r) => r.status === "live" && r.report_id)
	const recent = new Set(actions.filter((a) => a.source === "correction").map((a) => a.token))
	const old = live.filter((r) => !recent.has(r.report_id))
	const title = (r: CorrectionFact) =>
		r.entity_kind === "person"
			? (r.target?.creditMediaType === "tv" ? "show" : "movie") + ":" + r.target?.creditTmdbId
			: r.entity_kind + ":" + r.tmdb_id
	const results: Counts = {}
	function count(id: string, fn: (rows: CorrectionFact[]) => number) {
		results[id] = { have: fn(live), historicalHave: fn(old), titles: [] }
	}
	const distinct = (items: CorrectionFact[]) => new Set(items.map(title)).size
	count("community-good-catch", distinct)
	count("community-streaming-scout", (items) => distinct(items.filter((r) => r.field === "offer")))
	count("community-episode-expert", (items) =>
		distinct(
			items.filter((r) => r.entity_kind === "show" && ["name", "air_date"].includes(r.field)),
		),
	)
	count("milestone-catalog-champion", (items) =>
		Number(
			distinct(items) >= 250 &&
				new Set(items.map((r) => new Date(r.updated_at).getUTCFullYear())).size >= 5,
		),
	)
	results["community-fixed-it-together"] = {
		have: new Set(
			actions
				.filter((a) => a.kind === "fix" && a.source === "shipped" && a.token && a.fix)
				.map((a) => a.fix),
		).size,
		titles: [],
	}
	return results
}
