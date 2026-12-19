// Talk's reads and writes, and nothing else: every rule is in domain/talk.ts and store.server.ts. Each function is
// one statement or a small fixed group, so the store can be tested against an in-memory copy of this interface.
import { countWords, MIN_WORDS } from "~/domain/talk"
import type {
	Audience,
	FirstClaim,
	MediaType,
	PostState,
	ReviewState,
	Spoiler,
} from "~/domain/talk"
import { missingActivityClaims } from "../badges/activity-claims"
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

/** A talk_first_review row as written. */
export type FirstRow = FirstClaim & { scored: boolean; claimed_at: number }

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
	"user_id, media_type, tmdb_id, published_at, spoiler, state, source, check_result, written_at, created_at, edited_at, deleted_at, hidden_at, hidden_by"

type Value = string | number | Date
const args = (values: unknown[]) => values as Value[]
const ts = (value: number | null) => (value == null ? null : new Date(value))
const scoreKey = (userId: string, mediaType: string, tmdbId: number) =>
	`${userId}|${mediaType}|${tmdbId}`

/**
 * The words and score on each review's user_score row, read by key. Never a join: Crate hash-joins the whole of
 * user_score for one (docs/benchmarks/social-api-2026-10.md). `scored` keeps only reviews whose score row exists.
 */
export async function withScores(rows: ReviewRow[], scored = false): Promise<ReviewWithText[]> {
	if (!rows.length) return []
	const scores = await query<{
		user_id: string
		media_type: MediaType
		tmdb_id: number
		score: number | null
		review: string | null
	}>(
		"SELECT user_id, media_type, tmdb_id, score, review FROM doc.user_score WHERE user_id = ANY(?) AND tmdb_id = ANY(?) LIMIT 100000",
		args([[...new Set(rows.map((r) => r.user_id))], [...new Set(rows.map((r) => r.tmdb_id))]]),
	)
	const byKey = new Map(scores.map((s) => [scoreKey(s.user_id, s.media_type, s.tmdb_id), s]))
	const out: ReviewWithText[] = []
	for (const row of rows) {
		const score = byKey.get(scoreKey(row.user_id, row.media_type, row.tmdb_id))
		if (scored && !score) continue
		// A live row can predate a concurrent edit to a private note. Never pair it with the new short text.
		const text = score?.review ?? null
		const review = row.state === "live" && text && countWords(text) < MIN_WORDS ? null : text
		out.push({ ...row, review, score: score?.score ?? null })
	}
	return out
}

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
		const rows = await query<ReviewRow>(
			`SELECT ${REVIEW_COLUMNS} FROM doc.talk_review WHERE user_id = ? AND media_type = ? AND tmdb_id = ?`,
			[userId, mediaType, tmdbId],
		)
		const [row] = await withScores(rows)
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
		const columns = REVIEW_COLUMNS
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

	/** Whether another member's review on this title went live before `at` (any state since, deleted too). */
	async publishedBefore(mediaType: MediaType, tmdbId: number, at: number, exceptUser: string) {
		const [row] = await query<{ n: number }>(
			"SELECT count(*) AS n FROM doc.talk_review WHERE media_type = ? AND tmdb_id = ? AND user_id <> ? AND published_at < ?",
			args([mediaType, tmdbId, exceptUser, new Date(at)]),
		)
		return Number(row?.n ?? 0) > 0
	},

	/** Whether this member had another review go live before `at` (any state since, deleted too). */
	async memberPublishedBefore(userId: string, at: number, mediaType: MediaType, tmdbId: number) {
		const [row] = await query<{ n: number }>(
			"SELECT count(*) AS n FROM doc.talk_review WHERE user_id = ? AND published_at < ? AND NOT (media_type = ? AND tmdb_id = ?)",
			args([userId, new Date(at), mediaType, tmdbId]),
		)
		return Number(row?.n ?? 0) > 0
	},

	/** One claim per (scope, subject), settled by the primary key: true when this insert won it. */
	async claimFirst(row: FirstRow) {
		const result = await execute(
			"INSERT INTO doc.talk_first_review (scope, subject, user_id, media_type, tmdb_id, published_at, scored, claimed_at, ended_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL) ON CONFLICT (scope, subject) DO NOTHING",
			args([
				row.scope,
				row.subject,
				row.user_id,
				row.media_type,
				row.tmdb_id,
				new Date(row.published_at),
				row.scored,
				new Date(row.claimed_at),
			]),
		)
		return Number(result?.rowcount ?? 0) > 0
	},

	/**
	 * A review was deleted: the chips it held end with it. Nobody inherits them. An UPDATE by query sees refreshed
	 * rows only, so a claim made a moment ago is refreshed first (deleting a review is rare).
	 */
	async endFirsts(userId: string, mediaType: MediaType, tmdbId: number, at: number) {
		await execute("REFRESH TABLE doc.talk_first_review", [])
		await execute(
			"UPDATE doc.talk_first_review SET ended_at = ? WHERE ((scope = 'title' AND subject = ?) OR (scope = 'member' AND subject = ?)) AND user_id = ? AND media_type = ? AND tmdb_id = ? AND ended_at IS NULL",
			args([new Date(at), `${mediaType}:${tmdbId}`, userId, userId, mediaType, tmdbId]),
		)
	},

	/**
	 * The claims a title's stream can show: the title's own and its reviewers' New here, by key. Chips are decoration:
	 * when the table can't be read (not created yet, a Crate hiccup) the stream shows none rather than failing.
	 */
	async firstsFor(mediaType: MediaType, tmdbId: number, userIds: string[]): Promise<FirstClaim[]> {
		const rows = await query<FirstClaim>(
			"SELECT scope, subject, user_id, media_type, tmdb_id, published_at, ended_at FROM doc.talk_first_review WHERE (scope = 'title' AND subject = ?) OR (scope = 'member' AND subject = ANY(?)) LIMIT 20001",
			args([`${mediaType}:${tmdbId}`, userIds]),
		).catch((error) => {
			console.warn("First review chips not read:", (error as Error)?.message)
			return [] as FirstClaim[]
		})
		return rows.map((r) => ({
			...r,
			published_at: Number(r.published_at),
			ended_at: r.ended_at == null ? null : Number(r.ended_at),
		}))
	},

	/** A review may be the first write for this title. Never change a rating, even on a concurrent score write. */
	async writeReviewText(
		userId: string,
		mediaType: MediaType,
		tmdbId: number,
		text: string | null,
		createOnly = false,
	) {
		if (createOnly) {
			// A different tab can post a review or remove the score while moderation runs.
			const changed = await execute(
				"UPDATE doc.user_score SET review = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND media_type = ? AND tmdb_id = ? AND score IS NOT NULL AND (review IS NULL OR trim(review) = '')",
				args([text, userId, mediaType, tmdbId]),
			)
			if (changed.rowcount !== 1) return false
		} else if (text === null) {
			await execute(
				"UPDATE doc.user_score SET review = NULL, updated_at = CURRENT_TIMESTAMP WHERE user_id = ? AND media_type = ? AND tmdb_id = ?",
				args([userId, mediaType, tmdbId]),
			)
		} else {
			await execute(
				`INSERT INTO doc.user_score (user_id, media_type, tmdb_id, review, created_at, updated_at)
				 VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
				 ON CONFLICT (user_id, tmdb_id, media_type) DO UPDATE SET review = excluded.review, updated_at = excluded.updated_at`,
				args([userId, mediaType, tmdbId, text]),
			)
		}
		await execute("REFRESH TABLE doc.user_score", [])
		const { resetUserDataCache } = await import("~/server/userData.server")
		await resetUserDataCache({ user_id: userId }).catch(() => {})
		return true
	},

	/** The member's own words in the last 24 hours, for the repeats rule. Imported reviews and comments count once published. */
	async recentTexts(userId: string, since: number) {
		const [posts, reviews] = await Promise.all([
			query<{ id: string; body: string }>(
				"SELECT id, body FROM doc.talk_post WHERE user_id = ? AND created_at >= ? AND deleted_at IS NULL AND state NOT IN ('pending', 'private') LIMIT 200",
				args([userId, new Date(since)]),
			),
			query<ReviewRow>(
				`SELECT ${REVIEW_COLUMNS} FROM doc.talk_review WHERE user_id = ? AND coalesce(edited_at, published_at, created_at) >= ? AND deleted_at IS NULL AND state NOT IN ('pending', 'private') LIMIT 200`,
				args([userId, new Date(since)]),
			).then((rows) => withScores(rows, true)),
		])
		return [
			...posts.map((row) => ({ key: `post:${row.id}`, body: row.body })),
			...reviews
				.filter((row) => row.review)
				.map((row) => ({
					key: `review:${userId}:${row.media_type}:${row.tmdb_id}`,
					body: row.review!,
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

	/** The targets the reader hid or reported; with `among`, only those of them, read by key. */
	async hiddenFor(userId: string, among?: string[]) {
		if (among && !among.length) return new Set<string>()
		const rows = among
			? await query<{ target: string }>(
					"SELECT target FROM doc.talk_hidden WHERE user_id = ? AND target = ANY(?) LIMIT 1000",
					[userId, among as never],
				)
			: await query<{ target: string }>(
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
			query<ReviewRow>(
				`SELECT ${REVIEW_COLUMNS} FROM doc.talk_review WHERE state = 'held' AND hidden_by = 'check' AND deleted_at IS NULL LIMIT 200`,
			).then((rows) => withScores(rows, true)),
		])
		return { posts, reviews }
	},

	/** Reviews on scores that have no Talk row yet: the four web reviews at launch, and imports since. */
	async reviewsWithoutRow(userId?: string) {
		const words = await query<{
			user_id: string
			media_type: MediaType
			tmdb_id: number
			review: string
			updated_at: number | null
		}>(
			`SELECT user_id, media_type, tmdb_id, review, updated_at FROM doc.user_score WHERE ${userId ? "user_id = ? AND " : ""}review IS NOT NULL AND review <> '' LIMIT 20000`,
			userId ? [userId] : [],
		)
		if (!words.length) return words
		const rows = await query<{ user_id: string; media_type: MediaType; tmdb_id: number }>(
			"SELECT user_id, media_type, tmdb_id FROM doc.talk_review WHERE user_id = ANY(?) LIMIT 100000",
			args([[...new Set(words.map((w) => w.user_id))]]),
		)
		const claimed = new Set(rows.map((r) => scoreKey(r.user_id, r.media_type, r.tmdb_id)))
		return words
			.filter((w) => !claimed.has(scoreKey(w.user_id, w.media_type, w.tmdb_id)))
			.slice(0, 5000)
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
	async memberReviews(userId: string, own: boolean, limit: number, offset: number) {
		return query<ReviewRow>(
			`SELECT ${REVIEW_COLUMNS} FROM doc.talk_review WHERE user_id = ? AND deleted_at IS NULL AND ${own ? "state IN ('live', 'held', 'hidden', 'pending', 'private')" : "state = 'live'"} ORDER BY coalesce(published_at,written_at,created_at) DESC, media_type,tmdb_id LIMIT ? OFFSET ?`,
			[userId, limit, offset],
		)
	},

	// Keep the text out of the index. Only read the current page's words, even for large imports.
	async memberReviewScores(userId: string, ids: number[]) {
		const rows = await query<{ media_type: MediaType; tmdb_id: number; score: number | null }>(
			"SELECT media_type, tmdb_id, score FROM doc.user_score WHERE user_id = ? AND tmdb_id = ANY(?) AND review IS NOT NULL AND review <> '' LIMIT 1000",
			args([userId, ids]),
		)
		return new Map(rows.map((row) => [`${row.media_type}:${row.tmdb_id}`, row.score]))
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
		const rows = await query<ReviewRow>(
			`SELECT ${REVIEW_COLUMNS} FROM doc.talk_review WHERE user_id = ? AND state = 'pending' AND deleted_at IS NULL LIMIT 5000`,
			[userId],
		)
		return withScores(rows, true)
	},

	/** The member's imported comments still waiting for Publish or Keep private (Q96). */
	async pendingPosts(userId: string) {
		return query<PostRow>(
			`SELECT ${POST_COLUMNS} FROM doc.talk_post WHERE user_id = ? AND episode_tmdb_id IS NOT NULL AND state = 'pending' AND deleted_at IS NULL LIMIT 5000`,
			[userId],
		)
	},

	/** Whether an import already brought these words to this place, deleted or not: a second import doesn't double them. */
	async importedPostExists(row: PostRow) {
		const rows = await query<{ n: number }>(
			`SELECT count(*) AS n FROM doc.talk_post WHERE user_id = ? AND source = ? AND media_type = ? AND tmdb_id = ? AND episode_tmdb_id = ? AND parent IS NULL AND body = ?`,
			args([row.user_id, row.source, row.media_type, row.tmdb_id, row.episode_tmdb_id, row.body]),
		)
		return Number(rows[0]?.n ?? 0) > 0
	},

	/** The titles and share lists where a member's live words show to guests, for clearing their cached copies. */
	async memberPlaces(userId: string) {
		const [posts, reviews] = await Promise.all([
			query<{ media_type: MediaType | null; tmdb_id: number | null; list_id: string | null }>(
				"SELECT DISTINCT media_type, tmdb_id, list_id FROM doc.talk_post WHERE user_id = ? AND state = 'live' AND deleted_at IS NULL AND episode_tmdb_id IS NULL LIMIT 2000",
				[userId],
			),
			query<{ media_type: MediaType; tmdb_id: number }>(
				"SELECT media_type, tmdb_id FROM doc.talk_review WHERE user_id = ? AND state = 'live' AND deleted_at IS NULL LIMIT 2000",
				[userId],
			),
		])
		const places = new Map<string, { listId: string } | { mediaType: MediaType; tmdbId: number }>()
		for (const row of posts)
			if (row.list_id) places.set(`list:${row.list_id}`, { listId: row.list_id })
			else if (row.media_type && row.tmdb_id)
				places.set(`${row.media_type}:${row.tmdb_id}`, {
					mediaType: row.media_type,
					tmdbId: row.tmdb_id,
				})
		for (const row of reviews)
			places.set(`${row.media_type}:${row.tmdb_id}`, {
				mediaType: row.media_type,
				tmdbId: row.tmdb_id,
			})
		return [...places.values()]
	},

	/** Account deletion (spec, section 2). */
	async deleteMember(userId: string) {
		try {
			await execute("REFRESH TABLE doc.badge_activity_reaction", [])
			await execute("DELETE FROM doc.badge_activity_reaction WHERE user_id=? OR reactor=?", [
				userId,
				userId,
			])
		} catch (error) {
			if (!missingActivityClaims(error)) throw error
		}
		await execute("REFRESH TABLE doc.talk_reaction", [])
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
		// Their New here goes; a title's First review stays claimed by nobody, so no later review inherits it.
		await execute("DELETE FROM doc.talk_first_review WHERE scope = 'member' AND subject = ?", [
			userId,
		])
		await execute(
			"UPDATE doc.talk_first_review SET user_id = '', ended_at = coalesce(ended_at, CURRENT_TIMESTAMP) WHERE scope = 'title' AND user_id = ?",
			[userId],
		)
		await Promise.all(
			[
				"talk_reaction",
				"talk_hidden",
				"talk_post",
				"talk_review",
				"user_score",
				"talk_first_review",
			].map((table) => execute(`REFRESH TABLE doc.${table}`, [])),
		)
	},
}

export type TalkRepo = typeof repo
