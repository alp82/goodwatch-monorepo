import { AUDIENCES, PROFILE_PARTS, parseVisibility } from "../../domain/profile.ts"
import type { discordRest } from "./rest.server.ts"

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

// Even members with no profile or leaderboard row can be on the other end of a block.
export async function roster(
	guild: string,
	rest: ReturnType<typeof discordRest>,
	signal?: AbortSignal,
) {
	const ids = new Set<string>()
	let after = "0"
	for (;;) {
		const page = await rest.request(
			"GET",
			`/guilds/${encodeURIComponent(guild)}/members?limit=1000&after=${after}`,
			undefined,
			true,
			true,
			signal,
		)
		if (!Array.isArray(page)) throw new Error("Missing Discord members")
		for (const row of page) {
			const id = row.user?.id
			if (typeof id !== "string" || !/^\d+$/.test(id) || ids.has(id))
				throw new Error("Invalid Discord member")
			ids.add(id)
			after = id
		}
		if (page.length < 1000) return ids
	}
}
