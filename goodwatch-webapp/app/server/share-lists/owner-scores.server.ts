// The list owner's scores for the titles of their share list, for the filled score square at the end of each row. Scores
// show wherever the profile does (Q97).
import type { ListEntry } from "~/server/share-lists/titles.server"
import { query } from "~/utils/crate"
import { titleKey } from "~/ui/share-card/model"

/** By the list's title key ("movie:603"). */
export async function getOwnerScores(
	ownerId: string,
	entries: readonly ListEntry[],
): Promise<Record<string, number>> {
	if (!entries.length) return {}
	const ids = (kind: ListEntry["media_type"]) =>
		entries.filter((entry) => entry.media_type === kind).map((entry) => entry.tmdb_id)
	const rows = await query<{ media_type: ListEntry["media_type"]; tmdb_id: number; score: number }>(
		`SELECT media_type, tmdb_id, score FROM user_score
		 WHERE user_id = ? AND ((media_type = 'movie' AND tmdb_id = ANY(?))
		 OR (media_type = 'show' AND tmdb_id = ANY(?)))`,
		// node-crate serializes these array parameters as JSON; its TypeScript declarations list scalars only.
		[ownerId, ids("movie") as never, ids("show") as never],
	)
	return Object.fromEntries(
		rows
			.filter((row) => row.score)
			.map((row) => [titleKey(row.media_type, row.tmdb_id), row.score]),
	)
}
