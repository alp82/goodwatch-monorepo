// Talk visibility applies before filtering, counting or paging. Never send covered words to a visitor.
import { reviewPage, type reviewFilters } from "~/domain/profile-reviews"
import { reviewTarget } from "~/domain/talk"
import { blockedEitherWay } from "~/server/community/block.server"
import { repo, withScores, type ReviewRow } from "./repo.server"

type Entry = {
	row: ReviewRow
	mediaType: ReviewRow["media_type"]
	title: string
	poster: string | null
	year: number | null
	at: number
	score: number | null
}

// Read by key in batches. A movie and a show may share an ID, so a batch of 500
// needs up to 1000 scores. The overview stops once it has enough live titles.
async function reviewIndex(ownerId: string, viewerId: string | null, own: boolean, limit?: number) {
	const entries: Entry[] = []
	if (viewerId && viewerId !== ownerId && (await blockedEitherWay(viewerId, ownerId)))
		return entries
	const batch = limit ? Math.max(limit, 12) : 500
	for (let offset = 0; ; offset += batch) {
		const rows = await repo.memberReviews(ownerId, own, batch, offset)
		if (!rows.length) break
		const [cards, scores] = await Promise.all([
			repo.titleCards(rows.map((r) => ({ mediaType: r.media_type, tmdbId: r.tmdb_id }))),
			repo.memberReviewScores(
				ownerId,
				rows.map((r) => r.tmdb_id),
			),
		])
		for (const row of rows) {
			const key = `${row.media_type}:${row.tmdb_id}`
			const card = cards.get(key)
			if (!card?.title || !scores.has(key)) continue
			entries.push({
				row,
				mediaType: row.media_type,
				...card,
				score: scores.get(key) ?? null,
				at: Number(row.published_at ?? row.written_at ?? row.created_at),
			})
			if (limit && entries.length >= limit) return entries
		}
		if (rows.length < batch) break
	}
	return entries
}

async function readWords(entries: Entry[], own: boolean) {
	const rows = await withScores(entries.map((e) => e.row))
	return entries.flatMap(({ row, ...card }, i) => {
		const words = rows[i].review
		if (!words) return []
		const covered = row.spoiler !== "none"
		return [
			{
				...card,
				target: reviewTarget(row.user_id, row.media_type, row.tmdb_id),
				tmdbId: row.tmdb_id,
				text: covered && !own ? null : words,
				covered,
				state: row.state,
				source: row.source,
				edited: row.edited_at != null,
			},
		]
	})
}

export type ProfileReview = Awaited<ReturnType<typeof readWords>>[number]

export async function profileReviews(
	ownerId: string,
	viewerId: string | null,
	limit: number,
	publicOnly = false,
) {
	const own = viewerId === ownerId && !publicOnly
	return readWords(await reviewIndex(ownerId, viewerId, own, limit), own)
}

export async function profileReviewPage(
	ownerId: string,
	viewerId: string | null,
	filters: ReturnType<typeof reviewFilters>,
) {
	const own = ownerId === viewerId
	const entries = await reviewIndex(ownerId, viewerId, own)
	const { items, ...counts } = reviewPage(entries, filters)
	return { ...counts, reviews: await readWords(items, own) }
}
