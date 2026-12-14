// Loads one member's Talk rows for the conversation badges (talk.ts). Every read is keyed (the member, the targets,
// the parents) and bounded; user_score is read by key, never joined. Nothing loads before this tracking launched:
// its stamp is the badge_generation row 'talk', written once by the deployed badge worker (evaluate.server.ts).
import { hiddenFrom } from "~/server/community/block.server"
import { query, insertRows } from "~/utils/crate"
import { missingActivityClaims } from "./activity-claims"
import { schedule } from "./record.server"
import type { TalkFacts, TalkPost } from "./talk"

type Stamp = number | string | Date
const ms = (at: Stamp) => new Date(at).getTime()
type PostDb = {
	id: string
	user_id: string
	parent: string | null
	media_type: string | null
	tmdb_id: number | null
	episode_tmdb_id: number | null
	list_id: string | null
	state: string
	deleted_at: Stamp | null
	created_at: Stamp
}
type ReviewDb = {
	user_id: string
	media_type: string
	tmdb_id: number
	state: string
	deleted_at: Stamp | null
	published_at: Stamp
}
type ReactionDb = { target: string; user_id: string; reaction: string; created_at: Stamp }
const POST =
	"id,user_id,parent,media_type,tmdb_id,episode_tmdb_id,list_id,state,deleted_at,created_at"
const REVIEW = "user_id,media_type,tmdb_id,state,deleted_at,published_at"
const LIMIT = " LIMIT 20000"
/** Published and not waiting for an import's answer: what a member could see as said. */
const SAID = "state NOT IN ('pending','private')"

const fromPost = (p: PostDb): TalkPost => ({
	target: "post:" + p.id,
	author: p.user_id,
	kind: p.parent ? "reply" : "comment",
	parent: p.parent,
	at: ms(p.created_at),
	place: p.list_id ? "list" : p.episode_tmdb_id ? "episode" : "title",
	title: p.list_id ? null : p.media_type + ":" + p.tmdb_id,
	show: p.episode_tmdb_id ? p.tmdb_id : null,
	live: p.state === "live" && p.deleted_at == null,
})
const fromReview = (r: ReviewDb): TalkPost => ({
	target: `review:${r.user_id}:${r.media_type}:${r.tmdb_id}`,
	author: r.user_id,
	kind: "review",
	parent: null,
	at: ms(r.published_at),
	place: "title",
	title: r.media_type + ":" + r.tmdb_id,
	show: null,
	live: r.state === "live" && r.deleted_at == null,
})
const postId = (target: string) => (target.startsWith("post:") ? target.slice(5) : null)

/** Called only after the gate, visibility and block checks and a successful new reaction.
 * An emoji switch never creates evidence for a pre-launch reaction. The PK preserves
 * the first score-gap verdict across retries and removal followed by a new tap. */
export async function claimActivity(owner: string, reactor: string, target: string) {
	if (owner === reactor || !target.startsWith("activity:" + owner + ":")) return
	const [, , kind, type, id] = target.split(":")
	let apart = false
	if (
		["rated", "review", "finished"].includes(kind) &&
		(type === "movie" || type === "show") &&
		Number.isSafeInteger(Number(id))
	) {
		const rows = await query<{ user_id: string; score: number }>(
			"SELECT user_id,score FROM doc.user_score WHERE user_id=ANY(?) AND media_type=? AND tmdb_id=? AND score>0 LIMIT 2",
			[[owner, reactor] as never, type, Number(id)],
		)
		const own = rows.find((r) => r.user_id === owner)?.score
		const theirs = rows.find((r) => r.user_id === reactor)?.score
		apart = own != null && theirs != null && Math.abs(own - theirs) >= 4
	}
	await insertRows(
		"badge_activity_reaction",
		["user_id", "target", "reactor", "apart", "claimed_at"],
		[[owner, target, reactor, apart, new Date()]],
		{ conflict: ["user_id", "target", "reactor"] },
	)
}

async function liveActivity(user: string, reactions: ReactionDb[]) {
	const active = new Set(
		reactions
			.filter((r) => r.target.startsWith("activity:" + user + ":"))
			.map((r) => r.target + "|" + r.user_id),
	)
	if (!active.size) return []
	const claims = await query<{ target: string; reactor: string; apart: boolean }>(
		"SELECT target,reactor,apart FROM doc.badge_activity_reaction WHERE user_id=?" + LIMIT,
		[user],
	).catch((error: unknown) => {
		if (missingActivityClaims(error)) return []
		throw error
	})
	return claims
		.filter((r) => active.has(r.target + "|" + r.reactor))
		.map(({ reactor, apart }) => ({ reactor, apart }))
}

/** When this tracking launched, or null before the deployed worker stamped it. */
export async function talkLaunch() {
	const [row] = await query<{ launched_at: Stamp }>(
		"SELECT launched_at FROM doc.badge_generation WHERE name='talk'",
	)
	return row ? ms(row.launched_at) : null
}

/**
 * The titles whose First review the member claimed with a score (#826), oldest claim first; a deleted review keeps
 * what it earned. Null when the claims can't be read: Coming for you then waits for the next count.
 */
export async function comingForYou(user: string) {
	return query<{ media_type: string; tmdb_id: number }>(
		"SELECT media_type,tmdb_id FROM doc.talk_first_review WHERE scope='title' AND user_id=? AND scored=true ORDER BY claimed_at" +
			LIMIT,
		[user],
	).catch((error) => {
		console.warn("Coming for you not counted:", (error as Error)?.message)
		return null
	})
}

/**
 * The member's Talk facts, or null when this tracking hasn't launched, they have no Talk at all, or the rows can't be
 * read (the conversation badges then wait for the next count; the member's other badges still count). `scores` holds
 * the member's own scores by title key; `gem` says whether a title is a lesser-known one they love.
 */
export async function loadTalkFacts(
	user: string,
	scores: ReadonlyMap<string, number>,
	gem: (title: string) => boolean,
): Promise<TalkFacts | null> {
	return readTalkFacts(user, scores, gem).catch((error) => {
		console.warn("Conversation badges not counted:", (error as Error)?.message)
		return null
	})
}

async function readTalkFacts(
	user: string,
	scores: ReadonlyMap<string, number>,
	gem: (title: string) => boolean,
): Promise<TalkFacts | null> {
	const since = await talkLaunch()
	if (since == null) return null
	const [ownPosts, ownReviews, onMine] = await Promise.all([
		query<PostDb>(`SELECT ${POST} FROM doc.talk_post WHERE user_id=? AND ${SAID}` + LIMIT, [user]),
		query<ReviewDb>(
			`SELECT ${REVIEW} FROM doc.talk_review WHERE user_id=? AND published_at IS NOT NULL` + LIMIT,
			[user],
		),
		query<ReactionDb>(
			"SELECT target,user_id,reaction,created_at FROM doc.talk_reaction WHERE target_user_id=?" +
				LIMIT,
			[user],
		),
	])
	const activity = await liveActivity(user, onMine)
	if (!ownPosts.length && !ownReviews.length && !activity.length) return null
	const posts = new Map<string, TalkPost>()
	const add = (p: TalkPost) => posts.set(p.target, p)
	ownPosts.map(fromPost).forEach(add)
	ownReviews.map(fromReview).forEach(add)
	const read = <T extends {}>(sql: string, list: unknown[]) =>
		list.length ? query<T>(sql + LIMIT, [list as never]) : Promise.resolve([] as T[])

	// Replies under the member's own words, and the threads the member replied in.
	const ownRoots = [...posts.values()].filter((p) => !p.parent).map((p) => p.target)
	const threadRoots = [
		...new Set([...posts.values()].flatMap((p) => (p.parent ? [p.parent] : []))),
	].filter((t) => !posts.has(t))
	const [rootPosts, under] = await Promise.all([
		read<PostDb>(
			`SELECT ${POST} FROM doc.talk_post WHERE id = ANY(?)`,
			threadRoots.map(postId).filter(Boolean),
		),
		read<PostDb>(`SELECT ${POST} FROM doc.talk_post WHERE parent = ANY(?) AND ${SAID}`, [
			...ownRoots,
			...threadRoots,
		]),
	])
	rootPosts.map(fromPost).forEach(add)
	for (const target of threadRoots.filter((t) => t.startsWith("review:"))) {
		const [, author, type, id] = target.split(":")
		const [row] = await query<ReviewDb>(
			`SELECT ${REVIEW} FROM doc.talk_review WHERE user_id=? AND media_type=? AND tmdb_id=? AND published_at IS NOT NULL`,
			[author, type, Number(id)],
		)
		if (row) add(fromReview(row))
	}
	under.map(fromPost).forEach(add)
	const othersReplies = [...posts.values()]
		.filter((p) => p.parent && p.author !== user)
		.map((p) => p.target)
	const onOthers = await read<ReactionDb>(
		"SELECT target,user_id,reaction,created_at FROM doc.talk_reaction WHERE target = ANY(?)",
		othersReplies,
	)
	const reactions = [...onMine, ...onOthers].map((r) => ({
		target: r.target,
		reactor: r.user_id,
		emoji: r.reaction,
		at: ms(r.created_at),
	}))

	// Each thread head's first public words: their first comment, or the review that holds their New here.
	const firstWords = new Map<string, string>()
	const heads = new Set(
		threadRoots.map((t) => posts.get(t)?.author).filter((a): a is string => !!a && a !== user),
	)
	for (const id of heads) {
		const [[comment], [claim]] = await Promise.all([
			query<{ id: string; created_at: Stamp }>(
				`SELECT id,created_at FROM doc.talk_post WHERE user_id=? AND parent IS NULL AND ${SAID} ORDER BY created_at LIMIT 1`,
				[id],
			),
			query<{ media_type: string; tmdb_id: number; published_at: Stamp }>(
				"SELECT media_type,tmdb_id,published_at FROM doc.talk_first_review WHERE scope='member' AND subject=?",
				[id],
			),
		])
		const first =
			claim && (!comment || ms(claim.published_at) <= ms(comment.created_at))
				? `review:${id}:${claim.media_type}:${claim.tmdb_id}`
				: comment
					? "post:" + comment.id
					: null
		if (first) firstWords.set(id, first)
	}

	// The member's episode comments that opened their episode's talk.
	const episodeFirsts = new Set<string>()
	for (const p of ownPosts.filter((p) => !p.parent && p.episode_tmdb_id)) {
		const [row] = await query<{ first: Stamp }>(
			`SELECT min(created_at) AS first FROM doc.talk_post WHERE episode_tmdb_id=? AND parent IS NULL AND ${SAID}`,
			[p.episode_tmdb_id!],
		)
		if (row && ms(row.first) === ms(p.created_at)) episodeFirsts.add("post:" + p.id)
	}

	const claims = await query<{ media_type: string; tmdb_id: number }>(
		"SELECT media_type,tmdb_id FROM doc.talk_first_review WHERE scope='title' AND user_id=?" +
			LIMIT,
		[user],
	)
	const firstOnTitle = new Set(claims.map((c) => `review:${user}:${c.media_type}:${c.tmdb_id}`))
	const gems = new Set(
		ownReviews.map(fromReview).flatMap((p) => (p.title && gem(p.title) ? [p.target] : [])),
	)

	// Scores for New perspective: the member's own, and each reactor's on the title they reacted about, by key.
	const scoreMap = new Map<string, number>()
	for (const [title, score] of scores) scoreMap.set(user + "|" + title, score)
	const pairs = new Set<string>()
	for (const r of onMine) {
		const title = posts.get(r.target)?.title
		if (title && scores.has(title)) pairs.add(r.user_id + "|" + title)
	}
	for (const pair of pairs) {
		const [reactor, type, id] = pair.split(/[|:]/)
		const [row] = await query<{ score: number | null }>(
			"SELECT score FROM doc.user_score WHERE user_id=? AND media_type=? AND tmdb_id=?",
			[reactor, type, Number(id)],
		)
		if (row?.score != null) scoreMap.set(pair, Number(row.score))
	}

	const [outgoing, incoming] = await Promise.all([
		query<{ followee_id: string; created_at: Stamp }>(
			"SELECT followee_id,created_at FROM doc.user_follow WHERE follower_id=?" + LIMIT,
			[user],
		),
		query<{ follower_id: string; created_at: Stamp }>(
			"SELECT follower_id,created_at FROM doc.user_follow WHERE followee_id=?" + LIMIT,
			[user],
		),
	])
	return {
		me: user,
		activity,
		since,
		posts: [...posts.values()],
		reactions,
		hidden: await hiddenFrom(user),
		firstOnTitle,
		gems,
		episodeFirsts,
		firstWords,
		scores: scoreMap,
		follows: [
			...outgoing.map((r) => ({ follower: user, followee: r.followee_id, at: ms(r.created_at) })),
			...incoming.map((r) => ({ follower: r.follower_id, followee: user, at: ms(r.created_at) })),
		],
	}
}

/**
 * A reply or reaction landed: count the people it can credit once its minute closes (on event). A reply also counts
 * the others in its thread, for Back and forth and Warm welcome; the nightly recount catches anything missed.
 */
export async function creditTalk(event: {
	kind: string
	userId: string
	actorId: string
	target?: string
}) {
	if (event.kind !== "reply" && event.kind !== "reaction") return
	schedule(event.userId)
	schedule(event.actorId)
	if (event.kind !== "reply" || !event.target) return
	const rows = await query<{ user_id: string }>(
		"SELECT DISTINCT user_id FROM doc.talk_post WHERE parent=? LIMIT 200",
		[event.target],
	)
	for (const row of rows) schedule(row.user_id)
}
