// What the admin pages read. Member saves come from Crate with the webapp's own user; sign-up days and last visits
// come from the sign-in tables, which only the auth user may read. The two fail apart: without the second the pages
// still show everything else. Kept in this process for five minutes, since only the owner asks.
import { query } from "../../utils/crate.ts"
import { type AuthSql, crateAuthTransport } from "../auth/crate-adapter.server.ts"
import { type MemberDays, type SaveKind, type SaveRow, memberDays } from "./member-days.ts"
import { withoutAddresses } from "./privacy.ts"

const DAY_MS = 86_400_000
const FRESH_MS = 5 * 60_000
/** Every auth session lasts 90 days from the last visit, moved at most once a day (auth.server.ts). */
const SESSION_DAYS = 90
/** Scores from one member within one minute that mark a bulk write, as /stats counts them. */
const BULK_PER_MINUTE = 60
/** Rows of ids that aren't account ids are fixtures and never count. */
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const berlinDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin" })
/** The Berlin calendar day of an instant, as a day number since 1970. */
export const dayOf = (ms: number) => Date.parse(berlinDay.format(ms)) / DAY_MS

/** A timestamp column as its Berlin day, in ms. */
export const day = (column: string) => `date_trunc('day', 'Europe/Berlin', ${column})::bigint`
const since = (column: string) => `${column} > '2024-05-01'`

async function saveRows(): Promise<SaveRow[]> {
	type Row = { u: string; d: number; n: number }
	const rows = async (kind: SaveRow["kind"], sql: string): Promise<SaveRow[]> =>
		(await query<Row>(sql))
			.filter((r) => ACCOUNT_ID.test(r.u))
			.map((r) => ({ user: r.u, day: dayOf(Number(r.d)), kind, n: Number(r.n) }))
	const plain = (kind: SaveKind, table: string) =>
		rows(
			kind,
			`SELECT user_id AS u, ${day("created_at")} AS d, count(*) AS n FROM doc.${table} WHERE ${since("created_at")} GROUP BY 1, 2`,
		)
	// An import writes its own confirmed_at as each score's created_at.
	const scores = query<Row & { imported: boolean }>(
		`SELECT u, ${day("t")} AS d, (from_import OR n >= ${BULK_PER_MINUTE}) AS imported, sum(n) AS n FROM (
			SELECT s.user_id AS u, date_trunc('minute', s.created_at) AS t, i.id IS NOT NULL AS from_import, count(*) AS n
			FROM doc.user_score s LEFT JOIN doc.user_import i ON i.user_id = s.user_id AND i.confirmed_at = s.created_at
			WHERE ${since("s.created_at")} GROUP BY 1, 2, 3
		) m GROUP BY 1, 2, 3`,
	).then((all) =>
		all
			.filter((r) => ACCOUNT_ID.test(r.u))
			.map((r): SaveRow => ({
				user: r.u,
				day: dayOf(Number(r.d)),
				kind: r.imported ? "ratings_import" : "ratings",
				n: Number(r.n),
			})),
	)
	const watches = (kind: "watches" | "watches_import", where: string) =>
		rows(
			kind,
			`SELECT user_id AS u, ${day("created_at")} AS d, count(*) AS n FROM doc.user_watch_log WHERE ${where} GROUP BY 1, 2`,
		)
	return (
		await Promise.all([
			scores,
			plain("ratings", "user_episode_score"),
			// Rating a movie records a watch of its own (origin 'score'); the rating already counts.
			watches("watches", "origin NOT IN ('import', 'score')"),
			watches("watches_import", "origin = 'import'"),
			plain("want", "user_wishlist"),
			plain("favorites", "user_favorite"),
			plain("skips", "user_skipped"),
		])
	).flat()
}

let authSql: AuthSql | undefined
export function readAuth(): AuthSql {
	if (authSql) return authSql
	const { AUTH_CRATEDB_ORIGINS, AUTH_CRATEDB_USERNAME, AUTH_CRATEDB_PASSWORD } = process.env
	if (!AUTH_CRATEDB_ORIGINS || !AUTH_CRATEDB_USERNAME || !AUTH_CRATEDB_PASSWORD)
		throw new Error("The sign-in tables aren't configured on this server")
	authSql = crateAuthTransport(
		AUTH_CRATEDB_ORIGINS.split(",").map((url) => url.trim()),
		10_000,
		{ username: AUTH_CRATEDB_USERNAME, password: AUTH_CRATEDB_PASSWORD },
	)
	return authSql
}

export interface Account {
	joined: number
	/** The last day they opened the site signed in; null once every session ended. */
	visited: number | null
}
/** Only dates and ids: names and addresses in these tables are encrypted, and the pages don't need them. */
async function accounts(): Promise<Map<string, Account>> {
	const sql = readAuth()
	const [users, sessions] = await Promise.all([
		sql(
			"SELECT id, created_at FROM doc.auth_user WHERE deleted = false AND created_at IS NOT NULL",
		),
		sql(
			"SELECT lookup['userId'], max(expires_at) FROM doc.auth_session WHERE deleted = false AND expires_at IS NOT NULL GROUP BY 1",
		),
	])
	const visits = new Map(
		sessions.rows.map((r) => [String(r[0]), dayOf(Number(r[1]) - SESSION_DAYS * DAY_MS)]),
	)
	return new Map(
		users.rows.map((r) => [
			String(r[0]),
			{ joined: dayOf(Number(r[1])), visited: visits.get(String(r[0])) ?? null },
		]),
	)
}

export interface Profile {
	handle: string | null
	country: string | null
}
async function profiles(): Promise<Map<string, Profile>> {
	const [handles, countries] = await Promise.all([
		query<{ user_id: string; handle: string }>(
			"SELECT user_id, handle FROM doc.user_profile WHERE deleted_at IS NULL",
		),
		query<{ user_id: string; value: string }>(
			"SELECT user_id, value FROM doc.user_setting WHERE key = 'country_default'",
		),
	])
	const all = new Map<string, Profile>()
	for (const { user_id, handle } of handles) all.set(user_id, { handle, country: null })
	for (const { user_id, value } of countries)
		if (ACCOUNT_ID.test(user_id) && /^[A-Z]{2}$/.test(value))
			all.set(user_id, { handle: all.get(user_id)?.handle ?? null, country: value })
	return all
}

async function recordedVisits(): Promise<Map<string, number>> {
	const rows = await query<{ user_id: string; last_visit_at: number | null }>(
		"SELECT user_id, last_visit_at::bigint AS last_visit_at FROM doc.user_visit",
	)
	const visits = new Map<string, number>()
	for (const { user_id, last_visit_at } of rows) {
		if (ACCOUNT_ID.test(user_id) && last_visit_at != null)
			visits.set(user_id, dayOf(Number(last_visit_at)))
	}
	return visits
}

export interface AdminData extends MemberDays {
	/** Null when the sign-in tables couldn't be read. */
	accounts: Map<string, Account> | null
	profiles: Map<string, Profile>
	/** Last known visit day from doc.user_visit (recorded visits and backfilled sign-ins). */
	visits: Map<string, number>
}

let kept: { at: number; data: Promise<AdminData> } | undefined
export function adminData(now = Date.now()): Promise<AdminData> {
	if (kept && now - kept.at < FRESH_MS) return kept.data
	const data = (async () => {
		const [rows, known, people, visits] = await Promise.all([
			saveRows(),
			accounts().catch((error) => {
				console.error("Admin: the sign-in tables couldn't be read:", error)
				return null
			}),
			profiles(),
			recordedVisits().catch((error) => {
				console.error("Admin: recorded member visits couldn't be read:", error)
				return new Map<string, number>()
			}),
		])
		const signups = known && [...known.values()].map((a) => a.joined)
		return {
			...memberDays(rows, signups, dayOf(now)),
			accounts: known,
			profiles: people,
			visits,
		}
	})()
	const entry = { at: now, data }
	kept = entry
	data.catch(() => {
		if (kept === entry) kept = undefined
	})
	return data
}

export interface MemberRow {
	id: string
	handle: string | null
	country: string | null
	joined: number | null
	/** The latest of their recorded visit, backfilled sign-in, active session, or last save. */
	seen: number | null
	ratings: number
	watches: number
	/** Saves a day over the last four weeks. */
	recent: number[]
}
const total = (saved: Partial<Record<SaveKind, number>> | undefined) =>
	Object.values(saved ?? {}).reduce((sum, n) => sum + n, 0)

export function memberVisited(data: AdminData, id: string): number | null {
	const visited = Math.max(data.visits.get(id) ?? 0, data.accounts?.get(id)?.visited ?? 0)
	return visited || null
}

export function memberRow(data: AdminData, id: string): MemberRow {
	const saves = data.saves.get(id)
	const account = data.accounts?.get(id)
	const seen = Math.max(memberVisited(data, id) ?? 0, saves?.last ?? 0)
	return {
		id,
		handle: data.profiles.get(id)?.handle ?? null,
		country: data.profiles.get(id)?.country ?? null,
		joined: account?.joined ?? null,
		seen: seen || null,
		ratings: saves?.totals.ratings ?? 0,
		watches: saves?.totals.watches ?? 0,
		recent: Array.from({ length: 28 }, (_, i) => total(saves?.byDay.get(data.today - 27 + i))),
	}
}
/** Everyone with an account. Without the sign-in tables: everyone with a profile, a country, a visit or a save. */
export const memberIds = (data: AdminData) =>
	data.accounts
		? [...data.accounts.keys()]
		: [...new Set([...data.profiles.keys(), ...data.visits.keys(), ...data.saves.keys()])]

export interface FeedbackRow {
	id: string
	kind: string
	message: string
	at: number
	member: { id: string; handle: string | null } | null
	/** The page it was sent from, or where the reported post is. */
	page: string | null
	screenshot: boolean
	/** Whether there is an address to answer. */
	canReply: boolean
	/** A post the spam check is holding back. */
	held: boolean
}
/** Feedback that nobody finished, newest first. Addresses a member wrote into it are blanked. */
export async function openFeedback(people: AdminData["profiles"]): Promise<FeedbackRow[]> {
	const rows = await query<{
		id: string
		kind: string
		message: string
		at: number
		member_id: string | null
		metadata: { url?: unknown; held?: unknown } | null
		has_screenshot: boolean
		has_address: boolean
	}>(
		`SELECT id, kind, message, created_at::bigint AS at, member_id, metadata, has_screenshot,
			sender_email IS NOT NULL AS has_address
		FROM doc.feedback_report WHERE status IN ('new', 'in_progress') ORDER BY created_at DESC LIMIT 50`,
	)
	return withoutAddresses(
		rows.map((r) => {
			const url = r.metadata?.url
			return {
				id: r.id,
				kind: r.kind,
				message: r.message,
				at: dayOf(Number(r.at)),
				member: r.member_id
					? { id: r.member_id, handle: people.get(r.member_id)?.handle ?? null }
					: null,
				page: typeof url === "string" && /^\/(?!\/)/.test(url) ? url : null,
				screenshot: r.has_screenshot,
				canReply: r.kind !== "talk" && (r.has_address || r.member_id !== null),
				held: r.metadata?.held === true,
			}
		}),
	)
}

export interface MemberImport {
	id: string
	source: string
	status: string
	at: number
	total: number
}
export async function memberImports(id: string): Promise<MemberImport[]> {
	const rows = await query<MemberImport>(
		"SELECT id, source, status, created_at::bigint AS at, total FROM doc.user_import WHERE user_id = ? ORDER BY created_at DESC LIMIT 10",
		[id],
	)
	return rows.map((r) => ({ ...r, at: dayOf(Number(r.at)) }))
}
/** When members rate by hand: how many, by Berlin weekday (1 is Monday) and hour, over the last 120 days. */
export async function ratingHours(): Promise<Record<string, number>> {
	const rows = await query<{ h: number; n: number }>(
		`SELECT date_trunc('hour', t)::bigint AS h, sum(n) AS n FROM (
			SELECT user_id, date_trunc('minute', created_at) AS t, count(*) AS n FROM doc.user_score
			WHERE created_at > CURRENT_TIMESTAMP - INTERVAL '120' DAY GROUP BY 1, 2
		) m WHERE n < ${BULK_PER_MINUTE} GROUP BY 1`,
	)
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Europe/Berlin",
		weekday: "short",
		hour: "2-digit",
		hourCycle: "h23",
	})
	const hours: Record<string, number> = {}
	for (const { h, n } of rows) {
		const at = parts.formatToParts(Number(h))
		const get = (type: string) => at.find((p) => p.type === type)?.value ?? ""
		const key = `${get("weekday")}-${Number(get("hour"))}`
		hours[key] = (hours[key] ?? 0) + Number(n)
	}
	return hours
}
