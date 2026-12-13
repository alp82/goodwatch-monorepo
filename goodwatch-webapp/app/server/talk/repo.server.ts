// Talk's reads and writes, and nothing else: every rule is in domain/talk.ts and store.server.ts. Each function is
// one statement or a small fixed group, so the store can be tested against an in-memory copy of this interface.
import type { Audience, MediaType, PostState, ReviewState, Spoiler } from "~/domain/talk"
import { execute, query } from "~/utils/crate"

export interface PostRow {
	id: string
	user_id: string
	media_type: MediaType | null
	tmdb_id: number | null
	episode_tmdb_id: number | null
	season_number: number | null
	episode_number: number | null
	list_id: string | null
	parent: string | null
	source: string
	body: string
	spoiler: Spoiler
	state: PostState
	check_result: Record<string, unknown> | null
	written_at: number | null
	created_at: number
	edited_at: number | null
	deleted_at: number | null
	hidden_at: number | null
	hidden_by: string | null
}

export interface ReviewRow {
	user_id: string
	media_type: MediaType
	tmdb_id: number
	published_at: number | null
	spoiler: Spoiler
	state: ReviewState
	source: string
	check_result: Record<string, unknown> | null
	written_at: number | null
	created_at: number
	edited_at: number | null
	deleted_at: number | null
	hidden_at: number | null
	hidden_by: string | null
}

/** A review row with the words and score it publishes, from user_score. */
export type ReviewWithText = ReviewRow & { review: string | null; score: number | null }

export interface ReactionRow {
	target: string
	user_id: string
	reaction: string
	target_user_id: string
	created_at: number
}

export interface ListRow {
	id: string
	user_id: string
	title: string
	visibility: string
	comments: Audience | null
}

const POST_COLUMNS =
	"id, user_id, media_type, tmdb_id, episode_tmdb_id, season_number, episode_number, list_id, parent, source, body, spoiler, state, check_result, written_at, created_at, edited_at, deleted_at, hidden_at, hidden_by"
const REVIEW_COLUMNS =
	"r.user_id, r.media_type, r.tmdb_id, r.published_at, r.spoiler, r.state, r.source, r.check_result, r.written_at, r.created_at, r.edited_at, r.deleted_at, r.hidden_at, r.hidden_by"

type Value = string | number | Date
const args = (values: unknown[]) => values as Value[]
const ts = (value: number | null) => (value == null ? null : new Date(value))

export const repo = {
	async getPost(id: string): Promise<PostRow | null> {
		const [row] = await query<PostRow>(`SELECT ${POST_COLUMNS} FROM doc.talk_post WHERE id = ?`, [
			id,
		])
		return row ?? null
	},

	async insertPost(row: PostRow) {
		await execute(
			`INSERT INTO doc.talk_post (${POST_COLUMNS}) VALUES (${POST_COLUMNS.split(",")
				.map(() => "?")
				.join(", ")})`,
			args([
				row.id,
				row.user_id,
				row.media_type,
				row.tmdb_id,
				row.episode_tmdb_id,
				row.season_number,
				row.episode_number,
				row.list_id,
				row.parent,
				row.source,
				row.body,
				row.spoiler,
				row.state,
				row.check_result,
				ts(row.written_at),
				ts(row.created_at),
				ts(row.edited_at),
				ts(row.deleted_at),
				ts(row.hidden_at),
				row.hidden_by,
			]),
		)
		await execute("REFRESH TABLE doc.talk_post", [])
	},

	async updatePost(id: string, fields: Partial<PostRow>) {
		const entries = Object.entries(fields).filter(([key]) => key !== "id")
		if (!entries.length) return
		await execute(
			`UPDATE doc.talk_post SET ${entries.map(([key]) => `"${key}" = ?`).join(", ")} WHERE id = ?`,
			args([
				...entries.map(([key, value]) =>
					key.endsWith("_at") ? ts(value as number | null) : value,
				),
				id,
			]),
		)
		await execute("REFRESH TABLE doc.talk_post", [])
	},

	/** Live replies under any of these targets. */
	async replyCounts(targets: string[]) {
		if (!targets.length) return new Map<string, number>()
		const rows = await query<{ parent: string; n: number }>(
			`SELECT parent, count(*) AS n FROM doc.talk_post WHERE parent = ANY(?) AND deleted_at IS NULL AND state = 'live' GROUP BY parent`,
			args([targets]),
		)
		return new Map(rows.map((row) => [row.parent, Number(row.n)]))
	},

	async getReview(
		userId: string,
		mediaType: MediaType,
		tmdbId: number,
	): Promise<ReviewWithText | null> {
		const [row] = await query<ReviewWithText>(
			`SELECT ${REVIEW_COLUMNS}, s.review, s.score FROM doc.talk_review r LEFT JOIN doc.user_score s ON s.user_id = r.user_id AND s.media_type = r.media_type AND s.tmdb_id = r.tmdb_id WHERE r.user_id = ? AND r.media_type = ? AND r.tmdb_id = ?`,
			[userId, mediaType, tmdbId],
		)
		return row ?? null
	},

	async getScore(
		userId: string,
		mediaType: MediaType,
		tmdbId: number,
	): Promise<{ score: number | null; review: string | null } | null> {
		const [row] = await query<{ score: number | null; review: string | null }>(
			"SELECT score, review FROM doc.user_score WHERE user_id = ? AND media_type = ? AND tmdb_id = ?",
			[userId, mediaType, tmdbId],
		)
		return row ?? null
	},

	async putReview(row: ReviewRow) {
		const columns = REVIEW_COLUMNS.replace(/r\./g, "")
		const names = columns.split(", ")
		await execute(
			`INSERT INTO doc.talk_review (${columns}) VALUES (${names.map(() => "?").join(", ")}) ON CONFLICT (user_id, media_type, tmdb_id) DO UPDATE SET ${names
				.filter((name) => !["user_id", "media_type", "tmdb_id", "created_at"].includes(name))
				.map((name) => `${name} = excluded.${name}`)
				.join(", ")}`,
			args(
				names.map((name) => {
					const value = row[name as keyof ReviewRow]
					return name.endsWith("_at") ? ts(value as number | null) : value
				}),
			),
		)
		await execute("REFRESH TABLE doc.talk_review", [])
	},

	/** The words on a member's score. Only Talk's review writes call this; scores never touch it (#843). */
	async writeReviewText(userId: string, mediaType: MediaType, tmdbId: number, text: string | null) {
		await execute(
			"UPDATE doc.user_score SET review = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND media_type = ? AND tmdb_id = ?",
			args([text, userId, mediaType, tmdbId]),
		)
		await execute("REFRESH TABLE doc.user_score", [])
		const { resetUserDataCache } = await import("~/server/userData.server")
		await resetUserDataCache({ user_id: userId }).catch(() => {})
	},

	/** The member's own words in the last 24 hours, for the repeats rule. Imported comments count once published. */
	async recentTexts(userId: string, since: number) {
		const [posts, reviews] = await Promise.all([
			query<{ id: string; body: string }>(
				"SELECT id, body FROM doc.talk_post WHERE user_id = ? AND created_at >= ? AND deleted_at IS NULL AND state NOT IN ('pending', 'private') LIMIT 200",
				args([userId, new Date(since)]),
			),
			query<{ media_type: MediaType; tmdb_id: number; body: string }>(
				"SELECT r.media_type, r.tmdb_id, s.review AS body FROM doc.talk_review r JOIN doc.user_score s ON s.user_id = r.user_id AND s.media_type = r.media_type AND s.tmdb_id = r.tmdb_id WHERE r.user_id = ? AND coalesce(r.edited_at, r.published_at, r.created_at) >= ? AND r.deleted_at IS NULL LIMIT 200",
				args([userId, new Date(since)]),
			),
		])
		return [
			...posts.map((row) => ({ key: `post:${row.id}`, body: row.body })),
			...reviews
				.filter((row) => row.body)
				.map((row) => ({
					key: `review:${userId}:${row.media_type}:${row.tmdb_id}`,
					body: row.body,
				})),
		]
	},

	async getReaction(target: string, userId: string): Promise<ReactionRow | null> {
		const [row] = await query<ReactionRow>(
			"SELECT target, user_id, reaction, target_user_id, created_at FROM doc.talk_reaction WHERE target = ? AND user_id = ?",
			[target, userId],
		)
		return row ?? null
	},

	async putReaction(row: ReactionRow) {
		await execute(
			"INSERT INTO doc.talk_reaction (target, user_id, reaction, target_user_id, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (target, user_id) DO UPDATE SET reaction = excluded.reaction, created_at = excluded.created_at",
			args([row.target, row.user_id, row.reaction, row.target_user_id, new Date(row.created_at)]),
		)
		await execute("REFRESH TABLE doc.talk_reaction", [])
	},

	async deleteReaction(target: string, userId: string) {
		await execute("DELETE FROM doc.talk_reaction WHERE target = ? AND user_id = ?", [
			target,
			userId,
		])
		await execute("REFRESH TABLE doc.talk_reaction", [])
	},

	async reactionsOn(targets: string[]) {
		if (!targets.length) return [] as ReactionRow[]
		return query<ReactionRow>(
			"SELECT target, user_id, reaction, target_user_id, created_at FROM doc.talk_reaction WHERE target = ANY(?) LIMIT 100000",
			args([targets]),
		)
	},

	async setHidden(userId: string, target: string, on: boolean) {
		await execute(
			on
				? "INSERT INTO doc.talk_hidden (user_id, target, created_at) VALUES (?, ?, CURRENT_TIMESTAMP) ON CONFLICT (user_id, target) DO NOTHING"
				: "DELETE FROM doc.talk_hidden WHERE user_id = ? AND target = ?",
			[userId, target],
		)
		await execute("REFRESH TABLE doc.talk_hidden", [])
	},

	async hiddenFor(userId: string) {
		const rows = await query<{ target: string }>(
			"SELECT target FROM doc.talk_hidden WHERE user_id = ? LIMIT 100000",
			[userId],
		)
		return new Set(rows.map((row) => row.target))
	},

	async setting(userId: string, key: string): Promise<string | null> {
		const [row] = await query<{ value: string }>(
			"SELECT value FROM doc.user_setting WHERE user_id = ? AND key = ?",
			[userId, key],
		)
		return row?.value ?? null
	},

	async settings(userIds: string[], key: string) {
		if (!userIds.length) return new Map<string, string>()
		const rows = await query<{ user_id: string; value: string }>(
			"SELECT user_id, value FROM doc.user_setting WHERE user_id = ANY(?) AND key = ? LIMIT 100000",
			args([userIds, key]),
		)
		return new Map(rows.map((row) => [row.user_id, row.value]))
	},

	async setSetting(userId: string, key: string, value: string | null) {
		await execute(
			value === null
				? "DELETE FROM doc.user_setting WHERE user_id = ? AND key = ?"
				: "INSERT INTO doc.user_setting (user_id, key, value, created_at, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
			value === null ? [userId, key] : [userId, key, value],
		)
		await execute("REFRESH TABLE doc.user_setting", [])
	},

	async getList(id: string): Promise<ListRow | null> {
		const [row] = await query<ListRow>(
			"SELECT id, user_id, title, visibility, comments FROM doc.user_list WHERE id = ? AND deleted_at IS NULL",
			[id],
		)
		return row ?? null
	},

	/** Who can comment on a share list; NULL reads as everyone. */
	async setListComments(listId: string, value: Audience | null) {
		await execute("UPDATE doc.user_list SET comments = ? WHERE id = ?", args([value, listId]))
		await execute("REFRESH TABLE doc.user_list", [])
	},

	async follows(follower: string, followee: string) {
		const rows = await query<{ n: number }>(
			"SELECT count(*) AS n FROM doc.user_follow WHERE follower_id = ? AND followee_id = ?",
			[follower, followee],
		)
		return Number(rows[0]?.n ?? 0) > 0
	},

	async titleName(mediaType: MediaType, tmdbId: number) {
		const [row] = await query<{ title: string }>(
			`SELECT title FROM doc.${mediaType === "movie" ? "movie" : "show"} WHERE tmdb_id = ? LIMIT 1`,
			[tmdbId],
		)
		return row?.title ?? null
	},

	/** Posts and reviews waiting on the check, or on the end of a shouting hold. */
	async held() {
		const [posts, reviews] = await Promise.all([
			query<PostRow>(
				`SELECT ${POST_COLUMNS} FROM doc.talk_post WHERE state = 'held' AND hidden_by IN ('check', 'shout') AND deleted_at IS NULL LIMIT 200`,
			),
			query<ReviewWithText>(
				`SELECT ${REVIEW_COLUMNS}, s.review, s.score FROM doc.talk_review r JOIN doc.user_score s ON s.user_id = r.user_id AND s.media_type = r.media_type AND s.tmdb_id = r.tmdb_id WHERE r.state = 'held' AND r.hidden_by = 'check' AND r.deleted_at IS NULL LIMIT 200`,
			),
		])
		return { posts, reviews }
	},

	/** Reviews on scores that have no Talk row yet: the four web reviews at launch, and imports since. */
	async reviewsWithoutRow(userId?: string) {
		return query<{
			user_id: string
			media_type: MediaType
			tmdb_id: number
			review: string
			updated_at: number | null
		}>(
			`SELECT s.user_id, s.media_type, s.tmdb_id, s.review, s.updated_at FROM doc.user_score s WHERE ${userId ? "s.user_id = ? AND " : ""}s.review IS NOT NULL AND s.review <> '' AND NOT EXISTS (SELECT 1 FROM doc.talk_review r WHERE r.user_id = s.user_id AND r.media_type = s.media_type AND r.tmdb_id = s.tmdb_id) LIMIT 5000`,
			userId ? [userId] : [],
		)
	},

	/** Which of these members ever had a review row in an import (Letterboxd, CSV, Watcharr): their reviews wait. */
	async reviewImporters(userIds: string[]) {
		if (!userIds.length) return new Set<string>()
		const rows = await query<{ user_id: string }>(
			"SELECT DISTINCT user_id FROM doc.user_import_item WHERE kind = 'review' AND user_id = ANY(?) LIMIT 10000",
			args([userIds]),
		)
		return new Set(rows.map((row) => row.user_id))
	},

	/** A member's reviews for their profile: live ones for everyone, every state for the member themself. */
	async memberReviews(userId: string, own: boolean, limit: number) {
		return query<ReviewWithText>(
			`SELECT ${REVIEW_COLUMNS}, s.review, s.score FROM doc.talk_review r JOIN doc.user_score s ON s.user_id = r.user_id AND s.media_type = r.media_type AND s.tmdb_id = r.tmdb_id WHERE r.user_id = ? AND r.deleted_at IS NULL AND s.review IS NOT NULL AND ${own ? "r.state IN ('live', 'held', 'hidden', 'pending', 'private')" : "r.state = 'live'"} ORDER BY coalesce(r.published_at, r.created_at) DESC LIMIT ?`,
			[userId, limit],
		)
	},

	async titleCards(keys: { mediaType: MediaType; tmdbId: number }[]) {
		const out = new Map<string, { title: string; poster: string | null; year: number | null }>()
		for (const type of ["movie", "show"] as const) {
			const ids = keys.filter((k) => k.mediaType === type).map((k) => k.tmdbId)
			if (!ids.length) continue
			const rows = await query<{
				tmdb_id: number
				title: string
				poster_path: string | null
				release_year: number | null
			}>(
				`SELECT tmdb_id, title, poster_path, release_year FROM doc.${type} WHERE tmdb_id = ANY(?) LIMIT 1000`,
				args([ids]),
			)
			for (const row of rows)
				out.set(`${type}:${row.tmdb_id}`, {
					title: row.title,
					poster: row.poster_path,
					year: row.release_year,
				})
		}
		return out
	},

	async pendingReviews(userId: string) {
		return query<ReviewWithText>(
			`SELECT ${REVIEW_COLUMNS}, s.review, s.score FROM doc.talk_review r JOIN doc.user_score s ON s.user_id = r.user_id AND s.media_type = r.media_type AND s.tmdb_id = r.tmdb_id WHERE r.user_id = ? AND r.state = 'pending' AND r.deleted_at IS NULL LIMIT 5000`,
			[userId],
		)
	},

	/** The member's imported comments still waiting for Publish or Keep private (Q96). */
	async pendingPosts(userId: string) {
		return query<PostRow>(
			`SELECT ${POST_COLUMNS} FROM doc.talk_post WHERE user_id = ? AND state = 'pending' AND deleted_at IS NULL LIMIT 5000`,
			[userId],
		)
	},

	/** Whether an import already brought these words to this place, deleted or not: a second import doesn't double them. */
	async importedPostExists(row: PostRow) {
		const episode = row.episode_tmdb_id == null ? "IS NULL" : "= ?"
		const rows = await query<{ n: number }>(
			`SELECT count(*) AS n FROM doc.talk_post WHERE user_id = ? AND source = ? AND media_type = ? AND tmdb_id = ? AND episode_tmdb_id ${episode} AND parent IS NULL AND body = ?`,
			args([
				row.user_id,
				row.source,
				row.media_type,
				row.tmdb_id,
				...(row.episode_tmdb_id == null ? [] : [row.episode_tmdb_id]),
				row.body,
			]),
		)
		return Number(rows[0]?.n ?? 0) > 0
	},

	/** Account deletion (spec, section 2). */
	async deleteMember(userId: string) {
		await execute("DELETE FROM doc.talk_reaction WHERE user_id = ?", [userId])
		await execute("DELETE FROM doc.talk_hidden WHERE user_id = ?", [userId])
		await execute(
			"UPDATE doc.talk_post SET body = '', deleted_at = coalesce(deleted_at, CURRENT_TIMESTAMP) WHERE user_id = ?",
			[userId],
		)
		await execute(
			"UPDATE doc.talk_review SET deleted_at = coalesce(deleted_at, CURRENT_TIMESTAMP) WHERE user_id = ?",
			[userId],
		)
		await execute(
			"UPDATE doc.user_score SET review = NULL WHERE user_id = ? AND review IS NOT NULL",
			[userId],
		)
		await Promise.all(
			["talk_reaction", "talk_hidden", "talk_post", "talk_review", "user_score"].map((table) =>
				execute(`REFRESH TABLE doc.${table}`, []),
			),
		)
	},
}

export type TalkRepo = typeof repo
