// Talk's read side (spec, sections 3, 4 and 7): the member's stream after paint, the cached guest preview in the
// title loaders, and the reveal of a covered post. Loads rows; domain/talk-stream.ts decides what each reader sees.
import {
	type Audience,
	type MediaType,
	PAGE_SIZE,
	PREVIEW_SIZE,
	type Sort,
	firstReviewChips,
	parseAudience,
	parseTarget,
	postTarget,
	reviewTarget,
} from "~/domain/talk"
import {
	type Author,
	type PendingImport,
	type RawPost,
	type Stream,
	buildStream,
	episodeGate,
	pendingHere,
	previewCards,
} from "~/domain/talk-stream"
import { hiddenFrom } from "~/server/community/block.server"
import { followerIds, followingIds } from "~/server/community/follow.server"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getMovieTracking, getShowTracking } from "~/server/tracking.server"
import { cached, declareResettableCache } from "~/utils/cache"
import { query } from "~/utils/crate"
import { REPLIES_KEY } from "./store.server"
import { type ReviewRow, type ReviewWithText, repo, withScores } from "./repo.server"

/** The guest preview's data cache (title pages and share lists), reset when words are taken down (store.server.ts). */
export const TALK_PREVIEW_CACHE = "talk-preview-v1"
declareResettableCache({ name: TALK_PREVIEW_CACHE, ttlMinutes: 5 })

export type TalkPlace =
	| { mediaType: MediaType; tmdbId: number; episodeTmdbId?: number | null }
	| { listId: string }

type PostDb = {
	id: string
	user_id: string
	parent: string | null
	body: string
	spoiler: RawPost["spoiler"]
	state: RawPost["state"]
	deleted_at: number | null
	created_at: number
	edited_at: number | null
	list_id: string | null
	episode_tmdb_id: number | null
	hidden_by: string | null
	source: string | null
	written_at: number | null
	check_result: { why?: string } | null
}

// Pending imported comments go to the publish prompt, not the stream; private ones show to their member only.
const POSTS = `SELECT id, user_id, parent, body, spoiler, state, deleted_at, created_at, edited_at, list_id, episode_tmdb_id, hidden_by, source, written_at, check_result FROM doc.talk_post`
const NOT_PENDING = "AND state <> 'pending'"

async function placeRows(place: TalkPlace) {
	const posts =
		"listId" in place
			? await query<PostDb>(`${POSTS} WHERE list_id = ? ${NOT_PENDING} LIMIT 20000`, [place.listId])
			: place.episodeTmdbId
				? await query<PostDb>(
						`${POSTS} WHERE media_type = ? AND tmdb_id = ? AND episode_tmdb_id = ? ${NOT_PENDING} LIMIT 20000`,
						[place.mediaType, place.tmdbId, place.episodeTmdbId],
					)
				: await query<PostDb>(
						`${POSTS} WHERE media_type = ? AND tmdb_id = ? AND episode_tmdb_id IS NULL AND list_id IS NULL ${NOT_PENDING} LIMIT 20000`,
						[place.mediaType, place.tmdbId],
					)
	// Reviews belong to the title as a whole. Pending and private ones go to the publish prompt, not the stream.
	const reviews =
		"listId" in place || place.episodeTmdbId
			? []
			: await withScores(
					await query<ReviewRow>(
						`SELECT user_id, media_type, tmdb_id, published_at, spoiler, state, source, check_result, written_at, created_at, edited_at, deleted_at, hidden_at, hidden_by FROM doc.talk_review WHERE media_type = ? AND tmdb_id = ? AND state IN ('live', 'held', 'hidden') LIMIT 20000`,
						[place.mediaType, place.tmdbId],
					),
					true,
				)
	// First review and New here, read by key for this title and its reviewers (#826).
	const claims =
		"listId" in place || !reviews.length
			? []
			: await repo.firstsFor(place.mediaType, place.tmdbId, [
					...new Set(reviews.map((r) => r.user_id)),
				])
	// The author's score for the title or episode on each comment ("if they have one", section 1).
	const scores =
		"listId" in place
			? new Map<string, number>()
			: await commentScores(place, [
					...new Set(posts.filter((p) => !p.parent).map((p) => p.user_id)),
				])
	const raw: RawPost[] = [
		...posts.map((p): RawPost => ({
			target: postTarget(p.id),
			kind: p.parent ? "reply" : "comment",
			userId: p.user_id,
			body: p.body,
			spoiler: p.spoiler,
			state: p.state,
			deleted: p.deleted_at != null,
			parent: p.parent,
			at: Number(p.created_at),
			edited: p.edited_at != null,
			score: p.parent ? null : (scores.get(p.user_id) ?? null),
			listId: p.list_id,
			episodeTmdbId: p.episode_tmdb_id,
			hiddenBy: p.hidden_by,
			source: p.source ?? "web",
			writtenAt: p.written_at == null ? null : Number(p.written_at),
			why: p.check_result?.why ?? null,
		})),
		...reviews
			.filter((r) => r.review)
			.map((r): RawPost => ({
				target: reviewTarget(r.user_id, r.media_type, r.tmdb_id),
				kind: "review",
				userId: r.user_id,
				body: r.review!,
				spoiler: r.spoiler,
				state: r.state,
				deleted: r.deleted_at != null,
				parent: null,
				at: Number(r.published_at ?? r.created_at),
				edited: r.edited_at != null,
				score: r.score,
				listId: null,
				episodeTmdbId: null,
				hiddenBy: r.hidden_by,
				source: r.source,
				writtenAt: r.written_at == null ? null : Number(r.written_at),
				why: (r.check_result as { why?: string } | null)?.why ?? null,
				chips: firstReviewChips(
					{
						userId: r.user_id,
						mediaType: r.media_type,
						tmdbId: r.tmdb_id,
						publishedAt: r.published_at == null ? null : Number(r.published_at),
					},
					claims,
				),
			})),
	]
	return raw
}

async function commentScores(place: Exclude<TalkPlace, { listId: string }>, userIds: string[]) {
	if (!userIds.length) return new Map<string, number>()
	const rows = place.episodeTmdbId
		? await query<{ user_id: string; score: number }>(
				"SELECT user_id, score FROM doc.user_episode_score WHERE tmdb_id = ? AND score_key = ? AND user_id = ANY(?) AND score IS NOT NULL LIMIT 10000",
				[place.tmdbId, `e${place.episodeTmdbId}`, userIds as never],
			)
		: await query<{ user_id: string; score: number }>(
				"SELECT user_id, score FROM doc.user_score WHERE media_type = ? AND tmdb_id = ? AND user_id = ANY(?) AND score IS NOT NULL LIMIT 10000",
				[place.mediaType, place.tmdbId, userIds as never],
			)
	return new Map(rows.map((r) => [r.user_id, Number(r.score)]))
}

/** Handles and faces of authors and reactors; members without a live handle don't show (Q95). */
export async function authorsOf(ids: string[]): Promise<Map<string, Author>> {
	const unique = [...new Set(ids)]
	if (!unique.length) return new Map()
	const rows = await query<{ user_id: string; handle: string }>(
		"SELECT user_id, handle FROM doc.user_profile WHERE user_id = ANY(?) AND deleted_at IS NULL LIMIT 10000",
		[unique as never],
	)
	const entries = await Promise.all(
		rows.map(async (row): Promise<[string, Author]> => {
			try {
				const settings = await getProfileSettings(row.user_id)
				const avatar = await resolveAvatar(
					row.user_id,
					row.handle,
					settings.avatar,
					settings.providerPhoto,
				)
				return [
					row.user_id,
					{ handle: row.handle, avatar: { url: avatar.url, color: avatar.color } },
				]
			} catch {
				return [row.user_id, { handle: row.handle, avatar: null }]
			}
		}),
	)
	return new Map(entries)
}

async function reactionsOf(targets: string[]) {
	return (await repo.reactionsOn(targets)).map((r) => ({
		target: r.target,
		userId: r.user_id,
		reaction: r.reaction,
	}))
}

async function replyRules(authorIds: string[]) {
	const settings = await repo.settings([...new Set(authorIds)], REPLIES_KEY)
	const audiences = new Map<string, Audience>(
		[...settings].map(([id, v]) => [id, parseAudience(v)]),
	)
	const authorFollows = new Map<string, Set<string>>()
	await Promise.all(
		[...audiences]
			.filter(([, a]) => a === "following")
			.map(async ([id]) => authorFollows.set(id, await followingIds(id))),
	)
	return { audiences, authorFollows }
}

/** Whether the reader counts as having watched (section 4): any watch of a movie; a show Seen; an episode's watch. */
export async function hasWatched(readerId: string | null, place: TalkPlace) {
	if (!readerId || "listId" in place) return false
	try {
		if (place.mediaType === "movie") {
			const { state, log } = await getMovieTracking(readerId, place.tmdbId)
			return log.length > 0 || state?.state === "seen"
		}
		const { state, log } = await getShowTracking(readerId, place.tmdbId)
		if (place.episodeTmdbId) return log.some((row) => row.episode_tmdb_id === place.episodeTmdbId)
		return state?.state === "seen"
	} catch {
		return false
	}
}

export type MemberStream = Stream & {
	/** Only the signed-in author's own title review, even when off-page or unscored. */
	myReview: { text: string; spoiler: boolean; state: ReviewRow["state"] } | null
	sort: Sort
	/**
	 * An episode discussion the reader hasn't watched, with posts in it: the whole thing waits behind the gate, shown as
	 * placeholder cards (counts only, never words).
	 */
	gate: { count: number; placeholders: number } | null
	/** The reader's imported reviews and comments here that wait for Publish or Keep private (Q96). */
	pending: PendingImport[]
	/** Shows: the seasons, and one season's episodes as chips with the count of their talk (the dots). */
	seasons: number[]
	season: number | null
	episodes: { tmdbId: number; number: number; name: string | null; count: number }[]
	canPost: boolean
	/** A share list's Who can comment, for the composer's words. */
	listAudience: Audience | null
}

export async function memberStream(input: {
	readerId: string | null
	place: TalkPlace
	sort: Sort
	offset: number
	anyway: boolean
	coverReason: string
	/** One post's thread with every reply (the "N more replies" of one post). */
	thread?: string | null
	/** Shows: the season whose episode chips to list. */
	season?: number | null
	/**
	 * Posts the reader hid during this visit. They stay in the stream for the reader's own page, which shows a
	 * "Hidden for you · Undo" line in their place; on the next visit they're gone (spec, section 3, rule 5).
	 */
	keep?: string[]
}): Promise<MemberStream> {
	const { readerId, place } = input
	const [posts, hidden, hiddenMine, following, followers, watched, mine] = await Promise.all([
		placeRows(place),
		readerId ? hiddenFrom(readerId) : Promise.resolve(new Set<string>()),
		readerId ? repo.hiddenFor(readerId) : Promise.resolve(new Set<string>()),
		readerId ? followingIds(readerId) : Promise.resolve(new Set<string>()),
		readerId ? followerIds(readerId) : Promise.resolve(new Set<string>()),
		hasWatched(readerId, place),
		readerId && !("listId" in place) && !place.episodeTmdbId
			? repo.getReview(readerId, place.mediaType, place.tmdbId)
			: null,
	])
	const scoped = input.thread
		? posts.filter((p) => p.target === input.thread || p.parent === input.thread)
		: posts
	const reactions = await reactionsOf(scoped.map((p) => p.target))
	const authors = await authorsOf([
		...scoped.map((p) => p.userId),
		...reactions.map((r) => r.userId),
	])
	const rules = await replyRules(scoped.filter((p) => !p.parent).map((p) => p.userId))
	for (const target of input.keep ?? []) hiddenMine.delete(target)
	const reader = { id: readerId, hiddenFrom: hidden, hiddenForMe: hiddenMine, following, followers }
	const list = "listId" in place ? await listRules(place.listId) : undefined
	const stream = buildStream({
		list: list ?? undefined,
		posts: list === null ? [] : scoped,
		reactions,
		reader,
		authors,
		...rules,
		watchedTitle: watched,
		coverReason: input.coverReason,
		sort: input.sort,
		offset: input.offset,
		limit: input.offset === 0 && !input.thread ? PREVIEW_SIZE : PAGE_SIZE,
		allReplies: Boolean(input.thread),
	})
	const isEpisode = !("listId" in place) && Boolean(place.episodeTmdbId)
	const gate = episodeGate({
		stream,
		posts: scoped,
		hidden,
		covered: isEpisode && !watched && !input.anyway,
	})
	const gated = gate !== null
	const own = mine && !mine.deleted_at && mine.review ? mine : null
	const pending = readerId && !("listId" in place) ? await pendingImports(readerId, place, own) : []
	const chips =
		!("listId" in place) && place.mediaType === "show"
			? await episodeChips(place.tmdbId, input.season ?? null, place.episodeTmdbId ?? null, reader)
			: { seasons: [], season: null, episodes: [] }
	return {
		...stream,
		myReview: own
			? {
					text: own.review!,
					spoiler: own.spoiler === "author",
					state: own.state,
				}
			: null,
		cards: gated ? [] : stream.cards,
		sort: input.sort,
		gate,
		pending,
		...chips,
		canPost:
			Boolean(readerId) &&
			(list === undefined ||
				(list !== null &&
					!hidden.has(list.makerId) &&
					(readerId === list.makerId ||
						(list.audience !== "off" &&
							(list.audience === "everyone" || list.makerFollows.has(readerId!)))))),
		listAudience: list?.audience ?? null,
	}
}

const time = (value: number | null) => (value == null ? null : Number(value))
const why = (result: Record<string, unknown> | null) =>
	typeof result?.why === "string" ? result.why : null

/** The reader's pending imports for this discussion; domain/talk-stream.ts picks the ones that belong here. */
async function pendingImports(
	readerId: string,
	place: Exclude<TalkPlace, { listId: string }>,
	own: ReviewWithText | null,
): Promise<PendingImport[]> {
	const reviews = own?.state === "pending" ? [own] : []
	const comments = await repo.pendingPosts(readerId)
	return pendingHere(
		place,
		reviews.map((r) => ({
			userId: r.user_id,
			mediaType: r.media_type,
			tmdbId: r.tmdb_id,
			score: r.score,
			text: r.review,
			source: r.source,
			writtenAt: time(r.written_at),
			why: why(r.check_result),
		})),
		comments
			.filter((c) => !c.parent && !c.list_id)
			.map((c) => ({
				id: c.id,
				mediaType: c.media_type,
				tmdbId: c.tmdb_id,
				episode:
					c.episode_tmdb_id == null
						? null
						: {
								tmdbId: c.episode_tmdb_id,
								season: c.season_number ?? 0,
								number: c.episode_number ?? 0,
							},
				text: c.body,
				source: c.source,
				writtenAt: time(c.written_at),
				why: why(c.check_result),
			})),
	)
}

async function episodeChips(
	showId: number,
	season: number | null,
	episodeTmdbId: number | null,
	reader: { id: string | null; hiddenFrom: Set<string> },
) {
	const [episodes, rows] = await Promise.all([
		query<{ tmdb_id: number; season_number: number; episode_number: number; name: string | null }>(
			"SELECT tmdb_id, season_number, episode_number, name FROM doc.episode WHERE show_id = ? AND season_number > 0 AND removed_at IS NULL AND air_date <= CURRENT_TIMESTAMP ORDER BY season_number, episode_number LIMIT 5000",
			[showId],
		),
		query<{ episode_tmdb_id: number; user_id: string }>(
			"SELECT episode_tmdb_id, user_id FROM doc.talk_post WHERE media_type = 'show' AND tmdb_id = ? AND episode_tmdb_id IS NOT NULL AND parent IS NULL AND state = 'live' AND deleted_at IS NULL LIMIT 20000",
			[showId],
		),
	])
	const counts = new Map<number, number>()
	for (const row of rows)
		if (!reader.hiddenFrom.has(row.user_id))
			counts.set(row.episode_tmdb_id, (counts.get(row.episode_tmdb_id) ?? 0) + 1)
	const seasons = [...new Set(episodes.map((e) => e.season_number))]
	const current = episodeTmdbId
		? episodes.find((e) => e.tmdb_id === episodeTmdbId)?.season_number
		: undefined
	const withTalk = episodes.find((e) => counts.has(e.tmdb_id))?.season_number
	const picked =
		season && seasons.includes(season) ? season : (current ?? withTalk ?? seasons[0] ?? null)
	return {
		seasons,
		season: picked,
		episodes: episodes
			.filter((e) => e.season_number === picked)
			.map((e) => ({
				tmdbId: e.tmdb_id,
				number: e.episode_number,
				name: e.name,
				count: counts.get(e.tmdb_id) ?? 0,
			})),
	}
}

export type TalkPreview = { cards: Stream["cards"]; total: number }

/** A share list's rules for its comments: none on a private or missing list, else its maker's Who can comment. */
async function listRules(listId: string) {
	const list = await repo.getList(listId)
	if (!list || list.visibility === "private") return null
	const audience = parseAudience(list.comments)
	return {
		makerId: list.user_id,
		audience,
		makerFollows: audience === "following" ? await followingIds(list.user_id) : new Set<string>(),
	}
}

async function loadPreview(
	params: { mediaType: MediaType; tmdbId: number } | { listId: string },
): Promise<TalkPreview> {
	const place: TalkPlace =
		"listId" in params
			? { listId: params.listId }
			: { mediaType: params.mediaType, tmdbId: params.tmdbId }
	const list = "listId" in place ? await listRules(place.listId) : undefined
	if (list === null) return { cards: [], total: 0 }
	const posts = await placeRows(place)
	const live = posts.filter((p) => p.state === "live" && !p.deleted)
	const reactions = await reactionsOf(live.map((p) => p.target))
	const authors = await authorsOf([...live.map((p) => p.userId), ...reactions.map((r) => r.userId)])
	const rules = await replyRules(live.filter((p) => !p.parent).map((p) => p.userId))
	const stream = previewCards({
		posts: live,
		reactions,
		authors,
		...rules,
		list,
		limit: PREVIEW_SIZE,
	})
	return { cards: stream.cards, total: stream.total }
}

/** A share list's comments in its guest HTML (section 10): the same 5-minute cache as title pages. */
export async function listTalkPreview(
	listId: string,
	budgetMs = 500,
): Promise<TalkPreview | "late" | null> {
	return within(
		cached({ name: TALK_PREVIEW_CACHE, target: loadPreview, params: { listId }, ttlMinutes: 5 }),
		budgetMs,
	)
}

/** "late" past the budget; null when the read failed (unknown, so the page never says nobody has talked). */
async function within(
	work: Promise<TalkPreview>,
	budgetMs: number,
): Promise<TalkPreview | "late" | null> {
	const safe = work.catch((error: unknown) => {
		console.warn("[talk] preview failed", error instanceof Error ? error.message : error)
		return null
	})
	let timer: NodeJS.Timeout | undefined
	const late = new Promise<"late">((resolve) => {
		timer = setTimeout(() => resolve("late"), budgetMs)
	})
	try {
		return await Promise.race([safe, late])
	} finally {
		clearTimeout(timer)
	}
}

/**
 * The guest preview in the title loaders (and in the guest HTML crawlers read): public, cached per title for 5
 * minutes, and never more than `budgetMs` of the page's time. "late" makes the page incomplete (not cached without
 * its reviews); a failed read gives null (unknown), so a Talk outage never stops title pages from caching nor says nobody talked.
 */
export async function talkPreview(
	mediaType: MediaType,
	tmdbId: number,
	budgetMs = 500,
): Promise<TalkPreview | "late" | null> {
	return within(
		cached({
			name: TALK_PREVIEW_CACHE,
			target: loadPreview,
			params: { mediaType, tmdbId },
			ttlMinutes: 5,
		}),
		budgetMs,
	)
}

/** A covered post's words, on a tap (section 4). Only what the reader may see at all. */
export async function reveal(readerId: string | null, target: string) {
	const parsed = parseTarget(target)
	if (!parsed) return null
	if (parsed.kind === "review") {
		const review = await repo.getReview(parsed.userId, parsed.mediaType, parsed.tmdbId)
		if (!review || review.deleted_at || !review.review) return null
		if (review.state !== "live" && review.user_id !== readerId) return null
		if (readerId && (await hiddenFrom(readerId)).has(review.user_id)) return null
		return review.review
	}
	const post = await repo.getPost(parsed.id)
	if (!post || post.deleted_at) return null
	if (post.state !== "live" && post.user_id !== readerId) return null
	if (readerId && (await hiddenFrom(readerId)).has(post.user_id)) return null
	if (post.list_id) {
		const list = await repo.getList(post.list_id)
		if (!list || list.visibility === "private") return null
		if (readerId && (await hiddenFrom(readerId)).has(list.user_id)) return null
	}
	return post.body
}
