// What Community, Product and System read. Every part fails on its own, to null, so one slow or missing table never
// takes its page down.
import { discordCounts } from "~/server/community/discord-counts.server"
import { JEV_BUDGET, monthlyCapNano } from "~/server/search-runtime/store.server"
import { query } from "~/utils/crate"
import { type JobReport, jobList } from "./jobs"
import { orNull } from "./kept"
import { SERIES_DAYS } from "./member-days"
import { day, dayOf, readAuth } from "./read.server"

/** Rows of a Berlin day and a number as one value a day, the last one today. */
function daily(rows: { d: number; n: number }[], today: number): number[] {
	const values = new Array<number>(SERIES_DAYS).fill(0)
	for (const { d, n } of rows) {
		const i = SERIES_DAYS - 1 - (today - dayOf(Number(d)))
		if (i >= 0 && i < SERIES_DAYS) values[i] += Number(n)
	}
	return values
}
const perDay = (
	name: string,
	today: number,
	from: string,
	{ column = "created_at", what = "count(*)" } = {},
) =>
	orNull(`${name}:${today}`, async () =>
		daily(
			await query<{ d: number; n: number }>(
				`SELECT ${day(column)} AS d, ${what} AS n FROM ${from} GROUP BY 1`,
			),
			today,
		),
	)
const one = async (sql: string) => Number((await query<{ n: number }>(sql))[0]?.n ?? 0)

// ---------- Community

export async function community(today: number) {
	const [reviews, comments, lists, follows, badges, aiChanges, rooms, discord, apps, server] =
		await Promise.all([
			perDay(
				"reviews",
				today,
				"doc.talk_review WHERE state = 'live' AND deleted_at IS NULL AND published_at IS NOT NULL",
				{ column: "published_at" },
			),
			perDay("comments", today, "doc.talk_post WHERE deleted_at IS NULL"),
			perDay("lists", today, "doc.user_list WHERE deleted_at IS NULL"),
			perDay("follows", today, "doc.user_follow"),
			perDay("badges", today, "doc.user_badge_step WHERE by_import IS NOT TRUE", {
				column: "reached_at",
			}),
			perDay("ai changes", today, "doc.user_mcp_action"),
			// A room has no date of its own: it starts when its first person joins.
			perDay(
				"rooms",
				today,
				"(SELECT room_id, min(joined_at)::timestamp with time zone AS t FROM doc.yepwatch_participant GROUP BY 1) r WHERE t IS NOT NULL",
				{ column: "t" },
			),
			orNull("discord", async () => {
				const [linked, servers, together] = await Promise.all([
					one("SELECT count(*) AS n FROM doc.user_discord_link WHERE deleted_at IS NULL"),
					one("SELECT count(*) AS n FROM doc.discord_guild"),
					one("SELECT count(*) AS n FROM doc.discord_together"),
				])
				return { linked, servers, together }
			}),
			orNull("ai apps", async () => {
				const { rows } = await readAuth()(
					"SELECT count(DISTINCT lookup['userId']) FROM doc.auth_oauth_consent WHERE deleted = false",
				)
				return Number(rows[0]?.[0] ?? 0)
			}),
			// Keeps its own cache, and answers with nulls while Discord is slow.
			discordCounts(),
		])
	return {
		kinds: { reviews, comments, lists, follows, badges, aiChanges },
		rooms,
		discord: discord && { ...server, ...discord },
		apps,
	}
}
export type CommunityKind = keyof Awaited<ReturnType<typeof community>>["kinds"]

// ---------- Product

export interface TopTitle {
	type: "movie" | "show"
	id: number
	title: string
	poster: string | null
	members: number
}
const TOP_TABLES = {
	rated: "user_score",
	wanted: "user_wishlist",
	skipped: "user_skipped",
} as const
export type TopKind = keyof typeof TOP_TABLES

const topTitles = (kind: TopKind, days: number) =>
	orNull(`top ${kind}:${days}`, async (): Promise<TopTitle[]> => {
		const rows = await query<{ type: "movie" | "show"; id: number; n: number }>(
			`SELECT media_type AS type, tmdb_id AS id, count(DISTINCT user_id) AS n FROM doc.${TOP_TABLES[kind]}
			WHERE created_at > CURRENT_TIMESTAMP - ?::interval AND media_type IN ('movie', 'show')
			GROUP BY 1, 2 ORDER BY 3 DESC, 2 LIMIT 12`,
			[`${days} days`],
		)
		const names = new Map<string, { title: string; poster: string | null }>()
		await Promise.all(
			(["movie", "show"] as const).map(async (type) => {
				const ids = rows.filter((r) => r.type === type).map((r) => r.id)
				if (!ids.length) return
				const found = await query<{ tmdb_id: number; title: string; poster_path: string | null }>(
					`SELECT tmdb_id, title, poster_path FROM doc.${type} WHERE tmdb_id IN (${ids.map(() => "?").join(", ")})`,
					ids,
				)
				for (const t of found)
					names.set(`${type}:${t.tmdb_id}`, { title: t.title, poster: t.poster_path })
			}),
		)
		return rows.flatMap(({ type, id, n }) => {
			const name = names.get(`${type}:${id}`)
			return name ? [{ type, id, members: Number(n), ...name }] : []
		})
	})

export async function product(today: number, days: number) {
	const [rated, wanted, skipped, imports, searches] = await Promise.all([
		topTitles("rated", days),
		topTitles("wanted", days),
		topTitles("skipped", days),
		orNull("imports", async () => {
			const rows = await query<{ source: string; finished: number; stopped: number }>(
				`SELECT source, count(*) FILTER (WHERE status IN ('done', 'undone')) AS finished,
					count(*) FILTER (WHERE status NOT IN ('done', 'undone')) AS stopped
				FROM doc.user_import GROUP BY 1 ORDER BY count(*) DESC`,
			)
			return rows.map((r) => ({
				source: r.source,
				finished: Number(r.finished),
				stopped: Number(r.stopped),
			}))
		}),
		perDay("searches", today, "doc.search_history"),
	])
	return { top: { rated, wanted, skipped }, imports, searches }
}

// ---------- System

async function jobs() {
	const [row] = await query<{ payload: string; at: number }>(
		"SELECT payload, updated_at::bigint AS at FROM doc.workflow_monitoring WHERE monitor_key = 'latest-report'",
	)
	if (!row) throw new Error("The monitor has no report")
	const report = JSON.parse(row.payload) as { pipelines: JobReport[] }
	return { at: Number(row.at), list: jobList(report.pipelines) }
}

async function spending(today: number) {
	const now = new Date()
	const early = now.getUTCDate() < JEV_BUDGET.resetDay
	const start = Date.UTC(
		now.getUTCFullYear(),
		now.getUTCMonth() - (early ? 1 : 0),
		JEV_BUDGET.resetDay,
	)
	// An estimate is booked before each call and settled after it, so the sum is what it cost.
	const [rows, [cycle]] = await Promise.all([
		query<{ d: number; n: number }>(
			`SELECT ${day("budget_at")} AS d, sum(amount_nano)::double / 10000000 AS n FROM doc.search_spending GROUP BY 1`,
		),
		query<{ n: number }>(
			"SELECT sum(amount_nano)::double / 1000000000 AS n FROM doc.search_spending WHERE budget_pool = 'jev' AND budget_at >= ?",
			[start],
		),
	])
	return {
		/** US cents a day. */
		cents: daily(rows, today),
		dollars: Number(cycle?.n ?? 0),
		cap: monthlyCapNano(JEV_BUDGET, Date.now()) / 1e9,
		since: start / 86_400_000,
	}
}

async function database() {
	const [nodes, unhealthy] = await Promise.all([
		query<{ name: string; heap: number; disk: number }>(
			`SELECT name, heap['used']::double / heap['max'] AS heap,
				fs['total']['used']::double / fs['total']['size'] AS disk FROM sys.nodes ORDER BY name`,
		),
		one("SELECT count(*) AS n FROM sys.health WHERE severity > 1"),
	])
	return {
		nodes: nodes.map((n) => ({ name: n.name, heap: Number(n.heap), disk: Number(n.disk) })),
		unhealthy,
	}
}

export async function system(today: number) {
	const [scheduled, spend, crate, backup, speed] = await Promise.all([
		orNull("jobs", jobs),
		orNull(`spending:${today}`, () => spending(today)),
		orNull("database", database),
		orNull("backup", async () => {
			const [last] = await query<{ state: string; at: number }>(
				"SELECT state, finished::bigint AS at FROM sys.snapshots ORDER BY started DESC LIMIT 1",
			)
			return last ? { state: last.state, at: Number(last.at) } : null
		}),
		orNull("search speed", async () => {
			const [row] = await query<{ mid: number; slow: number }>(
				"SELECT percentile(elapsed_ms, 0.5) AS mid, percentile(elapsed_ms, 0.95) AS slow FROM doc.search_history WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '1' DAY",
			)
			return row?.mid == null ? null : { mid: Number(row.mid), slow: Number(row.slow) }
		}),
	])
	return { jobs: scheduled, spend, crate, backup, speed }
}
