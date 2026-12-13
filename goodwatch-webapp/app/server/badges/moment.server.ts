// The earned moment's stores: badge steps from Crate, tell-once keys in Valkey, the member's handle and visibility.
import { getRedisCluster } from "~/utils/cache"
import { query } from "~/utils/crate"
import { getProfileSettings } from "~/server/profile/settings.server"
import { countNow } from "./record.server"
import { type MomentDeps, deliver } from "./moment"

const TOLD_SECONDS = 30 * 24 * 60 * 60
const deps = (count: boolean): MomentDeps => ({
	reached: (user, since) =>
		query(
			"SELECT badge,step,reached_at,seen_at,by_import FROM doc.user_badge_step WHERE user_id=? AND reached_at>=? AND seen_at IS NULL AND by_import=false LIMIT 50",
			[user, since],
		),
	pending: async (user) => {
		const minute = new Date(Math.floor(Date.now() / 60000) * 60000)
		const [row] = await query<{ n: number }>(
			"SELECT count(*) AS n FROM doc.user_badge_activity WHERE user_id=? AND processed_at IS NULL AND logged_at<?",
			[user, minute],
		)
		return Number(row?.n ?? 0) > 0
	},
	evaluate: count ? countNow : undefined,
	claim: async (key) => {
		const redis = getRedisCluster()
		// Without Valkey a step may be told twice; it's never lost.
		if (!redis) return true
		return (await redis.set(key, "1", "EX", TOLD_SECONDS, "NX")) === "OK"
	},
	profile: async (user) => {
		const [[row], settings] = await Promise.all([
			query<{ handle: string | null }>(
				"SELECT handle FROM doc.user_profile WHERE user_id=? AND deleted_at IS NULL",
				[user],
			),
			getProfileSettings(user),
		])
		return { handle: row?.handle ?? null, visibility: settings.visibility }
	},
})

/** New steps from the member's write at `since`, for the banner on the page they scored on. */
export const webMoment = (user: string, since: number) =>
	deliver(deps(true), user, { channel: "web", since })

const WEEK = 7 * 24 * 60 * 60 * 1000
/**
 * Steps of the past week MCP hasn't mentioned yet. The search roles don't count, and a write's steps are counted only
 * after its minute closes, so rate_title mentions the steps its earlier writes reached.
 */
export async function mcpMoment(user: string) {
	try {
		return (await deliver(deps(false), user, { channel: "mcp", since: Date.now() - WEEK })).steps
	} catch {
		console.warn("Badge steps unavailable for rate_title")
		return []
	}
}
