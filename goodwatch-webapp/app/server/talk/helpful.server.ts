// Helpful reactions for the Helpful board and the conversation badges (#827, Talk spec section 7, Q101): other
// members' reactions on a member's reviews that HELPFUL_REACTIONS counts. Counted by the mapping at read time, so
// the owner can add emoji to it later and every count follows.
import { isHelpful } from "~/domain/talk"
import { query } from "~/utils/crate"

export async function helpfulOnReviews(userId: string, since?: Date) {
	const rows = await query<{ target: string; user_id: string; reaction: string }>(
		`SELECT target, user_id, reaction FROM doc.talk_reaction WHERE target_user_id = ? AND user_id <> ? AND target LIKE 'review:%'${since ? " AND created_at >= ?" : ""} LIMIT 1000000`,
		since ? [userId, userId, since] : [userId, userId],
	)
	return rows.filter((row) => isHelpful(row.reaction)).length
}
