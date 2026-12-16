// What the taste invitation needs, read fresh on every press: the share audience (link, handle, who sees which part,
// blocks in this server), whether the invitation deck can be played, the contrasting pairs of the member's taste
// groups as everyone sees them, and their top genres. A refused audience skips the taste reads.
import { canSee } from "../../domain/profile.ts"
import { contrastPairs, inviteVisible, pairCode } from "../../domain/taste-invite.ts"
import { shareAudience } from "./badge-cards.server.ts"
import type { InviteData } from "./invite-cards.ts"

export async function inviteData(discord: string, guild?: string): Promise<InviteData | null> {
	const audience = await shareAudience(discord, guild)
	if (!audience) return null
	const empty = { ...audience, playable: false, variants: [], genres: [] }
	if (
		!audience.handle ||
		!canSee(audience.visibility, "taste", "guest") ||
		!inviteVisible(audience.visibility, audience.blocked)
	)
		return empty
	const [{ inviteTitles }, { getProfilePortrait }, { getTasteStats }] = await Promise.all([
		import("../profile/taste-invite.server"),
		import("../profile/portrait.server"),
		import("../profile/taste-stats.server"),
	])
	const [deck, sides, stats] = await Promise.all([
		// The deck read refuses with a 404 response below five titles.
		inviteTitles(audience.user).catch(() => []),
		getProfilePortrait(audience.user, "sides").catch(() => null),
		getTasteStats(audience.user).catch(() => null),
	])
	const pairs = sides?.status === "ready" ? contrastPairs(sides.sides, sides.headline) : []
	return {
		...audience,
		playable: deck.length >= 5,
		variants: pairs.map(([a, b]) => ({ code: pairCode(a, b), names: [a.name, b.name] })),
		// Genre names and counts are on Taste for everyone; averages are not used.
		genres: (stats?.genres ?? [])
			.slice()
			.sort((a, b) => b.count - a.count)
			.slice(0, 3)
			.map((g) => g.name),
	}
}
