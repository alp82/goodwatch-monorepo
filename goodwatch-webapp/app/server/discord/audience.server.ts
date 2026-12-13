import { AUDIENCES, PROFILE_PARTS, parseVisibility } from "../../domain/profile.ts"
import { DiscordRestError, type discordRest } from "./rest.server.ts"

// An absent setting has public defaults. Corrupt settings must never silently become public.
export function publicVisibility(raw: string | null) {
	const value = JSON.parse(raw ?? "{}")
	if (
		!value ||
		typeof value !== "object" ||
		Array.isArray(value) ||
		PROFILE_PARTS.some((key) => key in value && !AUDIENCES.includes(value[key]))
	)
		throw new Error("Unreadable profile visibility")
	return parseVisibility(value)
}

type Rest = ReturnType<typeof discordRest>
const ABSENT = new Set([10007, 10013]) // Unknown Member, Unknown User

/**
 * Which of these Discord users are in the server, asked one member at a time. Get Guild Member needs no privileged
 * intent, unlike listing the server's members. Only Unknown Member counts as absent; any other refusal (an unknown
 * server, missing access) throws, so callers fail closed.
 */
export async function inGuild(
	guild: string,
	users: Iterable<string>,
	rest: Rest,
	signal?: AbortSignal,
) {
	const found = new Set<string>()
	const ids = [...new Set(users)]
	for (let i = 0; i < ids.length; i += 5)
		await Promise.all(
			ids.slice(i, i + 5).map(async (id) => {
				if (!/^\d+$/.test(id)) throw new Error("Invalid Discord user")
				try {
					const member = await rest.request(
						"GET",
						`/guilds/${encodeURIComponent(guild)}/members/${id}`,
						undefined,
						true,
						true,
						signal,
					)
					if (member?.user?.id !== id) throw new Error("Invalid Discord member")
					found.add(id)
				} catch (error) {
					if (
						!(error instanceof DiscordRestError && error.status === 404 && ABSENT.has(error.code!))
					)
						throw error
				}
			}),
		)
	return found
}

/** Too many to check within an interaction's time. */
const MAX_BADGE_COUNTERPARTS = 10

/**
 * Whether a badge share would reach someone on the other end of one of the member's blocks. A DM has no server to
 * check, and too many counterparts can't be checked in time: both fail closed.
 */
export async function blockedIn(
	guild: string | undefined,
	counterparts: string[],
	rest: Rest,
	signal?: AbortSignal,
) {
	const ids = [...new Set(counterparts)]
	if (!ids.length) return false
	if (!guild || ids.length > MAX_BADGE_COUNTERPARTS) return true
	return (await inGuild(guild, ids, rest, signal)).size > 0
}
