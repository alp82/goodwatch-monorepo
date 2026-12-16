// Read-only loader for Discord /recap: reads the member's share audience (primary keys + bounded block check) and
// their already-saved recap row (`recap:<year>`). Never computes or freezes a recap in Discord.
import { storedRecap } from "../recap/recap.server.ts"
import { shareAudience } from "./badge-cards.server.ts"
import type { RecapCommandData } from "./recap-cards.ts"

export async function recapData(
	discord: string,
	guild: string | undefined,
	year: number,
): Promise<RecapCommandData | null> {
	const audience = await shareAudience(discord, guild)
	if (!audience) return null
	const saved = audience.handle ? await storedRecap(audience.user, year) : null
	return {
		...audience,
		year,
		saved,
	}
}
