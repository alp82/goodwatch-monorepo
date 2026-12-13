// The community activity backfill (community-page spec, section 2, Backfill): records the last 30 days of Rated,
// Finished, Share list and live Badge step events in doc.member_event, once, at launch. Reviews start with Talk.
// Writes are idempotent (ON CONFLICT DO NOTHING on user_id, id), so running it again inserts only what is missing and
// never moves an event's time.
//
// Without --yes it only reads and counts; it has no write path. Nothing runs it on startup or from a local dev server.
//
//   Count (any read-only Crate endpoint):
//     CRATE_HOSTS=… CRATE_PORT=… node scripts/member-event-backfill.ts
//   Write, once doc.member_event exists, with the webapp's production CRATE_* variables:
//     CRATE_HOSTS=… CRATE_USER=… CRATE_PASS=… node scripts/member-event-backfill.ts --yes
//
// Every read is bounded by a time window or keyed by member or show; nothing joins user_score.
import {
	type Backfilled,
	backfillBadges,
	backfillFinished,
	backfillLists,
	backfillRated,
	bulkOutcome,
} from "../app/server/community/activity-events.ts"
import { ACTIVITY_DAYS } from "../app/domain/activity.ts"

const yes = process.argv.includes("--yes")
const host = (process.env.CRATE_HOSTS ?? "").split(",")[0]?.trim()
if (!host) {
	console.error("CRATE_HOSTS is required")
	process.exit(2)
}
const endpoint = `http://${host}:${process.env.CRATE_PORT || "4200"}/_sql`
const headers: Record<string, string> = { "Content-Type": "application/json" }
if (process.env.CRATE_USER || process.env.CRATE_PASS)
	headers.Authorization = `Basic ${Buffer.from(`${process.env.CRATE_USER || "crate"}:${process.env.CRATE_PASS || ""}`).toString("base64")}`

type Body = {
	cols?: string[]
	rows?: unknown[][]
	rowcount?: number
	results?: { rowcount: number }[]
}
async function sql(stmt: string, args: unknown[] = [], bulk?: unknown[][]): Promise<Body> {
	const response = await fetch(endpoint, {
		method: "POST",
		headers,
		body: JSON.stringify(bulk ? { stmt, bulk_args: bulk } : { stmt, args }),
	})
	const body = (await response.json()) as Body & { error?: { message: string } }
	if (!response.ok || body.error)
		throw new Error(body.error?.message ?? `Crate answered ${response.status}`)
	return body
}
async function rows<T>(stmt: string, args: unknown[] = []): Promise<T[]> {
	const { cols = [], rows = [] } = await sql(stmt, args)
	return rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])) as T)
}

const since = new Date(Date.now() - ACTIVITY_DAYS * 86_400_000)

// Rated: first scores of whole titles in the window, without imported titles and bulk minutes.
const scores = await rows<{
	user_id: string
	media_type: string
	tmdb_id: number
	created_at: number
}>(
	"SELECT user_id, media_type, tmdb_id, created_at FROM doc.user_score WHERE created_at >= ? AND score IS NOT NULL AND media_type IN ('movie', 'show') LIMIT 500000",
	[since],
)
const imported = new Set<string>()
for (const user of new Set(scores.map((s) => s.user_id)))
	for (const r of await rows<{ media_type: string; tmdb_id: number }>(
		"SELECT media_type, tmdb_id FROM doc.user_import_item WHERE user_id = ? AND apply_state = 'added' AND tmdb_id IS NOT NULL LIMIT 200000",
		[user],
	))
		imported.add(`${user}:${r.media_type}:${r.tmdb_id}`)
const rated = backfillRated(scores, imported)

// Finished: show watches in the window through a finishing origin, checked against the episodes aired by then.
const watches = await rows<Parameters<typeof backfillFinished>[0][number]>(
	"SELECT user_id, tmdb_id, season_number, episode_number, origin, pass, import_id, created_at FROM doc.user_watch_log WHERE media_type = 'show' AND created_at >= ? AND origin IN ('single', 'upto', 'season', 'score') AND import_id IS NULL LIMIT 1000000",
	[since],
)
const episodes = new Map<
	number,
	{ season_number: number; episode_number: number; air_date: number }[]
>()
const shows = [...new Set(watches.map((w) => w.tmdb_id))]
for (let i = 0; i < shows.length; i += 400) {
	const batch = shows.slice(i, i + 400)
	for (const e of await rows<{
		show_id: number
		season_number: number
		episode_number: number
		air_date: number
	}>(
		`SELECT show_id, season_number, episode_number, air_date FROM doc.episode WHERE show_id IN (${batch.map(() => "?").join(",")}) AND season_number > 0 AND removed_at IS NULL AND air_date IS NOT NULL LIMIT 1000000`,
		batch,
	))
		episodes.set(e.show_id, [...(episodes.get(e.show_id) ?? []), e])
}
const finished = backfillFinished(watches, episodes)

// Share lists: public share cards created in the window.
const listSql = (collection: string) =>
	`SELECT id, user_id, created_at, visibility, ${collection} AS collection_metadata FROM doc.user_list WHERE created_at >= ? AND deleted_at IS NULL AND visibility = 'public' LIMIT 100000`
const lists = backfillLists(
	await rows<Parameters<typeof backfillLists>[0][number]>(listSql("collection_metadata"), [
		since,
	]).catch((error: Error) => {
		if (!error.message.includes("collection_metadata")) throw error
		return rows<Parameters<typeof backfillLists>[0][number]>(listSql("NULL"), [since])
	}),
)

// Badge steps: live steps only.
const badges = backfillBadges(
	await rows<Parameters<typeof backfillBadges>[0][number]>(
		"SELECT user_id, badge, step, reached_at, seen_at, by_import FROM doc.user_badge_step WHERE reached_at >= ? AND by_import = false LIMIT 100000",
		[since],
	),
)

const all: Backfilled[] = [...rated, ...finished, ...lists, ...badges]
console.log(`Since ${since.toISOString()} (${ACTIVITY_DAYS} days):`)
for (const [kind, list] of Object.entries({ rated, finished, list: lists, badge: badges }))
	console.log(
		`  ${kind.padEnd(9)} ${String(list.length).padStart(6)} events from ${new Set(list.map((r) => r.userId)).size} members`,
	)
console.log(
	`  ${"total".padEnd(9)} ${String(all.length).padStart(6)} events from ${new Set(all.map((r) => r.userId)).size} members`,
)

if (!yes) {
	console.log(
		"Dry run: nothing written. Add --yes, with write credentials, once doc.member_event exists.",
	)
	process.exit(0)
}
await sql("SELECT count(*) FROM doc.member_event")
let inserted = 0
let failed = 0
for (let i = 0; i < all.length; i += 200) {
	const batch = all
		.slice(i, i + 200)
		.map(({ userId, event: e }) => [
			userId,
			e.id,
			e.kind,
			e.mediaType,
			e.tmdbId,
			e.subject,
			e.occurredAt,
		])
	const result = await sql(
		"INSERT INTO doc.member_event (user_id, id, kind, media_type, tmdb_id, subject, occurred_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, id) DO NOTHING",
		[],
		batch,
	)
	const outcome = bulkOutcome(result.results)
	inserted += outcome.inserted
	failed += outcome.failed
}
console.log(
	`Inserted ${inserted} of ${all.length} events; ${all.length - inserted - failed} were stored already.`,
)
if (failed) {
	console.error(
		`${failed} events failed to insert. Rerun once the cause is fixed; stored events are kept.`,
	)
	process.exit(1)
}
