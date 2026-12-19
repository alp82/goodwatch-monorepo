// The GoodWatch Discord server's member and online counts, from its public invite (no token needed), for the
// Community Overview. Kept ten minutes in the shared cache; a failed read is kept one minute, so Discord being slow
// never costs more than one look a minute. A page never waits for it longer than DISCORD_WAIT_MS.
import { nativeFetch } from "~/server/native-fetch.server"
import { DISCORD_URL } from "~/ui/footer/links"
import { cached } from "~/utils/cache"

export type DiscordCounts = { members: number | null; online: number | null }

const NONE: DiscordCounts = { members: null, online: null }
/** How long a page waits for the counts before it renders without them. */
export const DISCORD_WAIT_MS = 150

async function readCounts(): Promise<DiscordCounts> {
	const code = DISCORD_URL.split("/").pop()
	try {
		const res = await nativeFetch(`https://discord.com/api/v10/invites/${code}?with_counts=true`, {
			signal: AbortSignal.timeout(3000),
		})
		const body = (await res.json()) as {
			approximate_member_count?: unknown
			approximate_presence_count?: unknown
		}
		const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
		return res.ok
			? {
					members: count(body.approximate_member_count),
					online: count(body.approximate_presence_count),
				}
			: NONE
	} catch {
		return NONE
	}
}

/** The counts, or nulls when Discord didn't answer in time. Never throws. */
export async function discordCounts(): Promise<DiscordCounts> {
	const counts = cached({
		name: "community-discord-counts-v1",
		params: {},
		ttlMinutes: 10,
		staleMinutes: 60,
		freshMinutes: (c) => (c.members === null ? 1 : undefined),
		target: readCounts,
	}).catch(() => NONE)
	return Promise.race([
		counts,
		new Promise<DiscordCounts>((r) => setTimeout(() => r(NONE), DISCORD_WAIT_MS)),
	])
}
