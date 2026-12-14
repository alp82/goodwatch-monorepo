import { installVisits, visitStore } from "./visits"
import { RARITIES, badges, ladder, measuredTier } from "~/domain/badges"
import { badgeObject } from "~/domain/inbox"
import { addLine } from "~/server/inbox/lines.server"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { getRedisCluster } from "~/utils/cache"
import { execute, query, insertRows } from "~/utils/crate"
import { cohortCutoff, inCohort } from "./activity"
import { history } from "./history.server"
import { DAY } from "./rules"
import { badgeEvent } from "~/domain/activity"
import { purgeEvents, recordEvent } from "~/server/community/activity-store.server"

const visitWrite = (sql: string, args: unknown[]) =>
	execute(sql, args as (string | number | Date)[])

type Account = { id: string; createdAt: Date; emailVerified?: boolean }
async function accountById(id: string) {
	const { getBetterAuth } = await import("~/server/auth/runtime.server")
	const { adapter } = await (await getBetterAuth()).$context
	return adapter.findOne<Account>({
		model: "user",
		where: [{ field: "id", value: id }],
		select: ["id", "createdAt", "emailVerified"],
	})
}
type Generation = { cohort: string; launched_at: Date }
/** The launch row's cohort: `{"through": <ISO time>}`, the creation cutoff of the first 1,000 accounts. */
const through = (launch: Generation) => Date.parse(JSON.parse(launch.cohort).through)
const generation = async () =>
	(
		await query<Generation>(
			"SELECT cohort,launched_at FROM doc.badge_generation WHERE name='launch'",
		)
	)[0]

/** Step keys are immutable. Reaching the same step from the queue and reconciliation has one winner. */
export async function evaluateBadges(
	user: string,
	account?: Account,
	early = false,
	verified?: Map<string, number>,
) {
	const redis = getRedisCluster()
	if (!redis) return []
	const lock = "badges:user:" + user
	const token = crypto.randomUUID()
	if (!(await redis.set(lock, token, "EX", 300, "NX"))) return []
	try {
		const [state] = await query<{ created_at: Date; inbox_line: string | null }>(
			"SELECT created_at,inbox_line FROM doc.user_badge_launch WHERE user_id=?",
			[user],
		)
		const launch = state ? null : await generation()
		if (!state && !account) {
			if (!launch) return []
			const current = await accountById(user)
			if (!current) return []
			account = current
			early = inCohort(+new Date(current.createdAt), through(launch))
		}
		const created = state?.created_at ?? account!.createdAt
		const historical = !state && (!launch || +new Date(created) <= +new Date(launch.launched_at))
		const start = new Date()
		const counted = await history(user, +new Date(created), early, async (id) => {
			if (verified) return verified.get(id) ?? null
			const invitee = await accountById(id)
			return invitee?.emailVerified ? +new Date(invitee.createdAt) : null
		})
		// Pending writes in the open minute may still become a bulk run. The queue counts them once it closes.
		if (!counted) return []
		const { counts, quiet, active, bulk, events } = counted
		for (const minute of bulk) {
			const bounds = [user, new Date(minute * 60000), new Date((minute + 1) * 60000)]
			await execute(
				"UPDATE doc.user_badge_step SET by_import=true,seen_at=reached_at WHERE user_id=? AND reached_at>=? AND reached_at<? AND by_import=false",
				bounds,
			)
			await execute(
				"UPDATE doc.user_badge_activity SET by_import=true WHERE user_id=? AND logged_at>=? AND logged_at<? AND by_import=false",
				bounds,
			)
		}
		const existing = await query<{ badge: string; step: number; have: number }>(
			"SELECT badge,step,have FROM doc.user_badge WHERE user_id=? LIMIT 500",
			[user],
		)
		const old = new Map(existing.map((b) => [b.badge, b]))
		const reached = []
		let earned = false
		for (const b of badges) {
			const prior = old.get(b.id)
			const count = counts[b.id]
			if (!count?.have || (historical && b.backfill === "none")) continue
			const steps = ladder(b, count.have).filter((s) => s.goal <= count.have)
			const from = prior?.step ?? 0
			earned ||= steps.length > 0
			if (count.have <= (prior?.have ?? 0) && steps.length <= from) continue
			const byImport =
				quiet ||
				(b.family === "apps" && b.id.endsWith("-memories")) ||
				["apps-home-library", "apps-all-together"].includes(b.id)
			for (let i = from; i < steps.length; i++) {
				const step = i + 1
				const backfilled = historical || steps[i].goal <= (count.historicalHave ?? 0)
				const result = await insertRows(
					"user_badge_step",
					["user_id", "badge", "step", "reached_at", "seen_at", "by_import"],
					[[user, b.id, step, start, backfilled || byImport ? start : null, byImport]],
					{ conflict: ["user_id", "badge", "step"] },
				)
				if (!result.rowcount || backfilled) continue
				const entry = {
					badge: b.id,
					step,
					rarity: steps[i].rarity,
					family: b.family,
					by_import: byImport,
				}
				if (!byImport) {
					reached.push(entry)
					events.push(badgeEvent(b.id, step, +start))
					// A live step reaches the Inbox; addLine never throws, so the Inbox can't fail the count.
					await addLine(user, { kind: "badge", object: badgeObject(b.id, step) })
				}
				// PostHog sees members as they are, like every other event (owner, Q81).
				captureProductEvent(user, "badge step reached", entry)
			}
			const titles = steps.length > from ? count.titles : []
			await execute(
				`INSERT INTO doc.user_badge (user_id,badge,have,step,titles,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id,badge) DO UPDATE SET have=excluded.have,step=excluded.step,${steps.length > from ? "titles=excluded.titles," : ""}updated_at=excluded.updated_at`,
				[user, b.id, count.have, Math.max(steps.length, from), titles as unknown as string, start],
			)
		}
		await execute(
			"INSERT INTO doc.user_badge_launch (user_id,created_at,active,inbox_line) VALUES (?,?,?=1,NULLIF(?,'')) ON CONFLICT (user_id) DO UPDATE SET active=excluded.active",
			[user, new Date(created), Number(active), historical && earned ? "Your badges are here" : ""],
		)
		// Leave writes in the current minute pending until bulk classification is final.
		const before = new Date(Math.floor(+start / 60000) * 60000)
		await execute(
			"UPDATE doc.user_badge_activity SET processed_at=? WHERE user_id=? AND processed_at IS NULL AND logged_at<?",
			[start, user, before],
		)
		recordEvent(user, ...events)
		return reached
	} finally {
		await redis.eval(
			"if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
			1,
			lock,
			token,
		)
	}
}
async function rarity(now: Date, launch: Date) {
	await execute("REFRESH TABLE doc.user_badge_launch,doc.user_badge_step")
	const [members] = await query<{ n: number }>(
		"SELECT count(*) AS n FROM doc.user_badge_launch WHERE active=true",
	)
	const active = Number(members.n)
	const rows = await query<{ badge: string; step: number; n: number }>(
		"SELECT s.badge,s.step,count(*) AS n FROM doc.user_badge_step s JOIN doc.user_badge_launch m ON m.user_id=s.user_id WHERE m.active=true GROUP BY s.badge,s.step LIMIT 5000",
	)
	const counts = new Map(rows.map((r) => [r.badge + ":" + r.step, Number(r.n)]))
	const review = new Date(launch)
	review.setUTCMonth(review.getUTCMonth() + 3)
	for (const b of badges) {
		const years = Math.max(0, ...rows.filter((r) => r.badge === b.id).map((r) => r.step))
		for (const [i, s] of ladder(b, years).entries()) {
			const n = counts.get(b.id + ":" + (i + 1)) ?? 0
			const pct = active && n >= 10 ? (100 * n) / active : null
			const flag =
				pct !== null &&
				now >= review &&
				Math.abs(measuredTier(pct) - RARITIES.indexOf(s.rarity)) >= 2
			await execute(
				"INSERT INTO doc.badge_rarity (badge,step,earners,active,percent,measured_at,needs_review) VALUES (?,?,?,?,?,?,?=1) ON CONFLICT (badge,step) DO UPDATE SET earners=excluded.earners,active=excluded.active,percent=excluded.percent,measured_at=excluded.measured_at,needs_review=excluded.needs_review",
				[b.id, i + 1, n, active, pct ?? 0, now, Number(flag)],
			)
		}
	}
}
/**
 * Every member with something to count, from the tables the webapp may read. The auth store can't be listed: its
 * adapter allows reading a user by id only (call-shapes.server.ts), so each account is read by id.
 */
const MEMBER_SOURCES = [
	"SELECT DISTINCT owner_id AS id FROM doc.user_share_visit",
	"SELECT DISTINCT invitee_id AS id FROM doc.user_share_visit WHERE invitee_id IS NOT NULL",
	"SELECT DISTINCT user_id AS id FROM doc.user_badge_activity",
	"SELECT DISTINCT member_id AS id FROM doc.catalog_correction WHERE status='live'",
	"SELECT DISTINCT user_id AS id FROM doc.user_score",
	"SELECT DISTINCT user_id AS id FROM doc.user_watch_log",
	"SELECT DISTINCT user_id AS id FROM doc.user_wishlist",
	"SELECT DISTINCT user_id AS id FROM doc.user_list",
	"SELECT DISTINCT user_id AS id FROM doc.user_profile",
	"SELECT DISTINCT user_id AS id FROM doc.user_setting",
	"SELECT DISTINCT user_id AS id FROM doc.user_import",
	"SELECT DISTINCT follower_id AS id FROM doc.user_follow",
	"SELECT DISTINCT followee_id AS id FROM doc.user_follow",
]
async function members() {
	const ids = new Set<string>()
	for (const sql of MEMBER_SOURCES)
		for (const row of await query<{ id: string }>(sql + " LIMIT 100000"))
			if (row.id) ids.add(row.id)
	const accounts: Account[] = []
	for (const id of ids) {
		const account = await accountById(id)
		if (account) accounts.push(account)
	}
	return accounts.sort(
		(a, b) => +new Date(a.createdAt) - +new Date(b.createdAt) || a.id.localeCompare(b.id),
	)
}
async function nightly() {
	await visitStore(visitWrite).purge(Date.now())
	await execute("DELETE FROM doc.user_badge_activity WHERE kind='open' AND logged_at<?", [
		new Date(Date.now() - 90 * DAY),
	])
	await purgeEvents(Date.now()).catch(() => console.warn("Activity purge deferred"))
	const users = await members()
	const now = new Date()
	if (!(await generation()))
		await insertRows(
			"badge_generation",
			["name", "cohort", "launched_at"],
			[
				[
					"launch",
					JSON.stringify({ through: new Date(cohortCutoff(users, +now)).toISOString() }),
					now,
				],
			],
			{ conflict: ["name"] },
		)
	const launch = await generation()
	const cutoff = through(launch)
	const verified = new Map(
		users.filter((u) => u.emailVerified).map((u) => [u.id, +new Date(u.createdAt)]),
	)
	let failures = 0
	for (const u of users) {
		try {
			const early = inCohort(+new Date(u.createdAt), cutoff)
			await evaluateBadges(u.id, u, early, verified)
		} catch (error) {
			failures++
			console.warn("Badge recount skipped a member:", (error as Error)?.message)
		}
	}
	// A member who failed is counted by the queue on their next write and by tomorrow's recount; the run doesn't repeat.
	if (failures)
		console.warn(`Badge recount finished with ${failures} of ${users.length} members deferred`)
	await rarity(now, launch.launched_at)
}
let talkStamped = false
async function drain() {
	const redis = getRedisCluster()
	if (!redis || !(await redis.set("badges:worker", "1", "EX", 20, "NX"))) return
	// The conversation badges count replies and reactions from the first deployed run on (#827); the first stamp wins.
	if (!talkStamped) {
		await insertRows(
			"badge_generation",
			["name", "cohort", "launched_at"],
			[["talk", "{}", new Date()]],
			{
				conflict: ["name"],
			},
		)
		talkStamped = true
	}
	const waiting = await query<{ user_id: string }>(
		"SELECT DISTINCT user_id FROM doc.user_badge_activity WHERE processed_at IS NULL AND logged_at<? LIMIT 200",
		[new Date(Date.now() - 60000)],
	)
	for (const row of waiting)
		await evaluateBadges(row.user_id).catch(() =>
			console.warn("Could not reconcile badge activity"),
		)
	const key = "badges:nightly:" + Math.floor(Date.now() / DAY)
	if (!(await redis.get(key)) && (await redis.set(key + ":lock", "1", "EX", 14400, "NX"))) {
		try {
			await nightly()
			await redis.setex(key, 172800, "1")
		} catch (error) {
			await redis.expire(key + ":lock", 300)
			throw new Error("Badge recount deferred: " + (error as Error)?.message)
		}
	}
}
import { installBadges } from "./record.server"
import { record } from "./journal.server"
/**
 * The search roles serve /mcp writes but don't count badges: they journal the writes, and the
 * page role's queue counts them after the minute closes.
 */
export function installBadgeJournal() {
	installBadges({ write: record, evaluate: async () => [] })
}
export function startBadgeRefresh() {
	installBadges({ write: record, evaluate: evaluateBadges })
	if (
		process.env.NODE_ENV !== "production" ||
		!/^[a-f0-9]{40}$/.test(process.env.SOURCE_COMMIT ?? "")
	)
		return
	installVisits(visitWrite)
	setInterval(
		() => drain().catch(() => console.warn("Badge refresh failed, will retry")),
		30000,
	).unref()
}
