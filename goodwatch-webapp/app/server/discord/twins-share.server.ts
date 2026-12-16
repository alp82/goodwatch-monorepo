import { canSee, isOptedOut } from "../../domain/profile.ts"
import { memberAudience, type ShareAudience } from "./badge-cards.server.ts"
import type { Draw, Shown } from "./twins-cards.ts"

type TwinAudience = ShareAudience & { score: number }

/** Ranking candidates include mutual 8s and 9s and can be stale. Only publish current mutual 10s. */
export async function mutualTens(sender: string, twin: string, titles: Draw["twin"]["both"]) {
	if (!titles.length || sender === twin) return []
	const { query } = await import("../../utils/crate")
	const ids = titles.map((t) => Number(t.id.split(":")[1]))
	const rows = await query<{ media_type: string; tmdb_id: number }>(
		`SELECT media_type,tmdb_id FROM doc.user_score
		 WHERE user_id IN (?,?) AND tmdb_id IN (${ids.map(() => "?").join(",")}) AND score=10
		 GROUP BY media_type,tmdb_id HAVING COUNT(DISTINCT user_id)=2`,
		[sender, twin, ...ids],
	)
	const current = new Set(rows.map((row) => row.media_type + ":" + row.tmdb_id))
	return titles.filter((title) => current.has(title.id))
}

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

/**
 * The presser's handle when the shared post may name them: a handle, a profile that isn't opted out, and Taste
 * shown to everyone. Naming them also shows the titles both loved, so this is the sharer's half of that rule (the
 * twin's half is canShareTwin). Null keeps the post to the twin's pick.
 */
export function publicSharer(sender: ShareAudience) {
	return sender.handle &&
		!sender.blocked &&
		!isOptedOut(sender.visibility) &&
		canSee(sender.visibility, "taste", "guest")
		? sender.handle
		: null
}
