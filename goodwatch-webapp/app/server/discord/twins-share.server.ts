import { canSee, isOptedOut } from "../../domain/profile.ts"
import { memberAudience, type ShareAudience } from "./badge-cards.server.ts"
import type { Draw, Shown } from "./twins-cards.ts"

type TwinAudience = ShareAudience & { score: number }

/** Verify the current score too, since the ranking can contain a cached favorite. */
export async function twinAudience(shown: Shown, guild?: string): Promise<TwinAudience | null> {
	const { query } = await import("../../utils/crate")
	const [profile] = await query<{ user_id: string }>(
		"SELECT user_id FROM doc.user_profile WHERE handle=? AND deleted_at IS NULL LIMIT 1",
		[shown.handle],
	)
	if (!profile) return null
	const [kind, id] = shown.titleId.split(":")
	const [audience, [row]] = await Promise.all([
		memberAudience(profile.user_id, guild),
		query<{ score: number }>(
			"SELECT score FROM doc.user_score WHERE user_id=? AND media_type=? AND tmdb_id=?",
			[profile.user_id, kind, Number(id)],
		),
	])
	return row ? { ...audience, score: Number(row.score) } : null
}

export function canShareTwin(audience: TwinAudience | null, draw: Draw) {
	// Scores follow the public profile. Identifying a Taste twin also requires public Taste.
	return (
		!!audience &&
		audience.handle === draw.twin.handle &&
		!audience.blocked &&
		!isOptedOut(audience.visibility) &&
		canSee(audience.visibility, "taste", "guest") &&
		audience.score === draw.title.score &&
		[9, 10].includes(audience.score)
	)
}
