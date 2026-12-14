import { randomUUID } from "node:crypto"
import { WEEKLY_SEND_HOUR, weekKey, weekWindow } from "../../domain/weekly-email.ts"
import { onShutdown, isShuttingDown } from "../lifecycle.server.ts"
import { weeklyProduction, sendWeek } from "./weekly.server.ts"

// Berlin's clocks change on Sundays, so Wednesday always has 24 hours.
export function dueWeek(now: number) {
	const week = weekKey(now)
	const midnight = weekWindow(week)!.end
	const hour = (now - midnight) / 3600000
	return hour >= WEEKLY_SEND_HOUR && hour < 24 ? week : null
}

type ReadIds = (sql: string, args: string[]) => Promise<{ user_id: string }[]>
export async function weeklyAudience(after: string, query: ReadIds) {
	const rows = await query(
		"SELECT user_id FROM doc.user_setting WHERE key = 'weekly_email' AND value = 'weekly' AND user_id > ? ORDER BY user_id LIMIT 50",
		[after],
	)
	return rows.map((row) => row.user_id)
}

interface Guard {
	get(key: string): Promise<string | null>
	set(key: string, value: string, mode: "EX", seconds: number, nx: "NX"): Promise<string | null>
	setex(key: string, seconds: number, value: string): Promise<string>
}
interface Job {
	page(after: string): Promise<string[]>
	send(id: string, week: string): Promise<unknown>
	pause(): Promise<void>
}

export async function runWeekly(now: number, redis: Guard, job: Job) {
	const week = dueWeek(now)
	if (!week) return
	const key = "inbox:weekly:" + week
	const lock = key + ":lock"
	const token = randomUUID()
	if ((await redis.get(key)) || !(await redis.set(lock, token, "EX", 900, "NX"))) return
	// A crash leaves a short lease. A replacement can walk from the start:
	// permanent per-member claims protect deliveries even after a Redis restart.
	let after = ""
	while (true) {
		const ids = await job.page(after)
		if (!ids.length) break
		for (const id of ids) {
			if ((await redis.get(lock)) !== token) return
			try {
				await job.send(id, week)
			} catch {
				console.warn("Weekly email could not finish a member")
			}
			after = id
			await job.pause()
		}
	}
	if ((await redis.get(lock)) === token) await redis.setex(key, 8 * 86400, "1")
}

export function startWeeklyEmail() {
	scheduleWeekly(process.env, async () => {
		const now = Date.now()
		if (!dueWeek(now)) return
		const { getRedisCluster } = await import("~/utils/cache")
		const redis = getRedisCluster()
		if (!redis) return
		const { query } = await import("../../utils/crate.ts")
		await runWeekly(now, redis, {
			page: (after) => weeklyAudience(after, query),
			send: sendWeek,
			pause: () => new Promise((resolve) => setTimeout(resolve, 250)),
		})
	})
}

export function scheduleWeekly(env: Record<string, string | undefined>, tick: () => Promise<void>) {
	if (!weeklyProduction(env)) return
	const quarter = 15 * 60 * 1000
	const schedule = () => setTimeout(check, quarter - (Date.now() % quarter)).unref()
	const check = () => {
		if (isShuttingDown()) return
		timer = schedule()
		void tick().catch(() => console.warn("Weekly email run deferred"))
	}
	let timer = schedule()
	onShutdown("Weekly email", () => clearTimeout(timer))
}
