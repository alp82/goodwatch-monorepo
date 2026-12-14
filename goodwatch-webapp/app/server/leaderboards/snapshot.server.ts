// The leaderboards snapshot: every category's values for this week, month and season, counted from member rows in
// one pass (domain/leaderboards.ts) and kept for an hour. Follows, blocks, handles and visibility are applied when a
// page reads it (page.server.ts), so a new block or a hidden part shows on the next page load.
//
// Only a deployed production server shares the snapshot through Valkey (NODE_ENV production and Coolify's
// SOURCE_COMMIT, deployed.server.ts), with a lock so one process of a deploy computes it hourly and the others pick up
// its copy. Anywhere else, a local run against the production .env included, it is computed and kept in memory only.
import {
	type Facts,
	RANGES,
	REFRESH_MS,
	type Range,
	type Tally,
	rangeOf,
	snapshotDue,
	tally,
} from "~/domain/leaderboards"
import { votes } from "~/server/badges/activity"
import { voteColumns } from "~/server/badges/journal.server"
import { isDeployed } from "~/server/deployed.server"
import {
	type Stamp,
	type TitleRow,
	airedEpisodes,
	inBatches,
	ms,
	rowKey,
} from "~/server/member-rows.server"
import { getRedisCluster } from "~/utils/cache"
import { execute, query } from "~/utils/crate"
import { HISTORY_PERIODS } from "~/domain/leaderboard-history"
import { monthly } from "../discord/monthly.server"
import { discordRest } from "../discord/rest.server"
import { pastTallies, saveValues } from "./history.server"

export interface BoardsSnapshot {
	/** 2 adds Helpful (#827): a stored snapshot without it is computed again. */
	v: 2
	builtAt: number
	ranges: Record<Range, { start: number; end: number; tally: Tally }>
}

const KEY = "{leaderboards}:v2"
const LOCK = "{leaderboards}:lock"
const MAX_AGE_MS = REFRESH_MS
const STORED_SECONDS = 6 * 60 * 60
const LOCK_SECONDS = 10 * 60
/** Imports confirmed this long before the window can still have written scores inside it. */
const IMPORT_SLACK_MS = 2 * 86_400_000
const LIMIT = " LIMIT 1000000"

/** Everything the boards count since `since`, from the tables the webapp already reads. */
export async function loadFacts(since: number): Promise<Facts> {
	const from = new Date(since)
	const [scores, activity, imported, lists, touched] = await Promise.all([
		query<
			TitleRow & {
				user_id: string
				score: number
				created_at: Stamp
				updated_at: Stamp
			}
		>(
			"SELECT user_id,media_type,tmdb_id,score,created_at,updated_at FROM doc.user_score WHERE score IS NOT NULL AND (created_at>=? OR updated_at>=?)" +
				LIMIT,
			[from, from],
		),
		query<{ user_id: string; payload: string }>(
			"SELECT user_id,payload FROM doc.user_badge_activity WHERE kind='score' AND logged_at>=? ORDER BY logged_at" +
				LIMIT,
			[from],
		),
		query<TitleRow & { user_id: string }>(
			"SELECT i.user_id,i.media_type,i.tmdb_id FROM doc.user_import_item i JOIN doc.user_import b ON b.id=i.import_id WHERE i.apply_state='added' AND b.confirmed_at>=? AND i.tmdb_id IS NOT NULL" +
				LIMIT,
			[new Date(since - IMPORT_SLACK_MS)],
		),
		query<{ user_id: string; created_at: Stamp; visibility: string }>(
			"SELECT user_id,created_at,visibility FROM doc.user_list WHERE deleted_at IS NULL AND created_at>=?" +
				LIMIT,
			[from],
		),
		query<{ user_id: string; tmdb_id: number }>(
			"SELECT DISTINCT user_id,tmdb_id FROM doc.user_watch_log WHERE media_type='show' AND origin<>'import' AND created_at>=?" +
				LIMIT,
			[from],
		),
	])

	// The largest per-source vote count when the title was scored (member activity), else today's.
	const atScoring = new Map<string, number | null>()
	for (const row of activity) {
		try {
			const e = JSON.parse(row.payload) as {
				type: string
				id: number
				source?: string
				maxVotes?: number | null
			}
			const k = row.user_id + "|" + e.type + ":" + e.id
			if (e.source !== "undo" && !atScoring.has(k) && e.maxVotes !== undefined)
				atScoring.set(k, e.maxVotes)
		} catch {}
	}
	const current = new Map<string, number | null>()
	for (const type of ["movie", "show"] as const) {
		const ids = [
			...new Set(
				scores
					.filter((s) => s.media_type === type && s.score >= 8 && ms(s.created_at) >= since)
					.filter((s) => !atScoring.has(s.user_id + "|" + rowKey(s)))
					.map((s) => s.tmdb_id),
			),
		]
		const columns =
			type === "movie" ? [...voteColumns, "letterboxd_user_score_rating_count"] : voteColumns
		for (const r of await inBatches(ids, (batch) =>
			query<Record<string, number | null> & { tmdb_id: number }>(
				`SELECT tmdb_id,${columns.join(",")} FROM doc."${type}" WHERE tmdb_id IN (${batch.map(() => "?")}) LIMIT 400`,
				batch,
			),
		))
			current.set(type + ":" + r.tmdb_id, votes(columns.map((c) => r[c] ?? null)).maxVotes)
	}

	const byUser = new Map<string, Set<number>>()
	for (const r of touched)
		byUser.set(r.user_id, (byUser.get(r.user_id) ?? new Set()).add(r.tmdb_id))
	const watches: Facts["watches"] = []
	for (const [user, shows] of byUser)
		for (const r of await inBatches([...shows], (batch) =>
			query<{
				tmdb_id: number
				season_number: number | null
				episode_number: number | null
				origin: string
				created_at: Stamp
			}>(
				`SELECT tmdb_id,season_number,episode_number,origin,created_at FROM doc.user_watch_log WHERE user_id=? AND media_type='show' AND origin<>'import' AND tmdb_id IN (${batch.map(() => "?")})` +
					LIMIT,
				[user, ...batch],
			),
		))
			if (r.season_number != null && r.episode_number != null)
				watches.push({
					user,
					show: r.tmdb_id,
					s: Number(r.season_number),
					e: Number(r.episode_number),
					at: ms(r.created_at),
					origin: r.origin,
				})
	const episodes = await airedEpisodes([...new Set(watches.map((w) => w.show))])

	// Good calls need the followed members' own scores from any time, and which of them an import wrote.
	const follows = await query<{ follower_id: string; followee_id: string; created_at: Stamp }>(
		"SELECT follower_id,followee_id,created_at FROM doc.user_follow" + LIMIT,
	)
	const followees = [...new Set(follows.map((f) => f.followee_id))]
	const followeeScores: Facts["followeeScores"] = []
	const importedKeys = new Set(imported.map((r) => r.user_id + "|" + rowKey(r)))
	for (let i = 0; i < followees.length; i += 200) {
		const batch = followees.slice(i, i + 200)
		const marks = batch.map(() => "?").join(",")
		const [own, ownImports] = await Promise.all([
			query<TitleRow & { user_id: string; score: number; created_at: Stamp }>(
				`SELECT user_id,media_type,tmdb_id,score,created_at FROM doc.user_score WHERE score IS NOT NULL AND user_id IN (${marks})` +
					LIMIT,
				batch,
			),
			query<TitleRow & { user_id: string }>(
				`SELECT i.user_id,i.media_type,i.tmdb_id FROM doc.user_import_item i JOIN doc.user_import b ON b.id=i.import_id WHERE i.apply_state='added' AND b.confirmed_at IS NOT NULL AND i.tmdb_id IS NOT NULL AND i.user_id IN (${marks})` +
					LIMIT,
				batch,
			),
		])
		for (const r of own)
			followeeScores.push({
				user: r.user_id,
				key: rowKey(r),
				score: Number(r.score),
				at: ms(r.created_at),
			})
		for (const r of ownImports) importedKeys.add(r.user_id + "|" + rowKey(r))
	}

	return {
		scores: scores.map((s) => {
			const k = rowKey(s)
			const own = s.user_id + "|" + k
			return {
				user: s.user_id,
				key: k,
				score: Number(s.score),
				at: ms(s.created_at),
				updatedAt: ms(s.updated_at),
				maxVotes: atScoring.has(own) ? (atScoring.get(own) ?? null) : (current.get(k) ?? null),
			}
		}),
		reviews: await publishedReviews(from),
		...(await reviewReactions(from)),
		imported: importedKeys,
		lists: lists.map((l) => ({ user: l.user_id, at: ms(l.created_at), visibility: l.visibility })),
		watches,
		episodes,
		follows: follows.map((f) => ({
			follower: f.follower_id,
			followee: f.followee_id,
			at: ms(f.created_at),
		})),
		followeeScores,
	}
}

/**
 * Reviews that went live since `from`, by their publication time, with their words' length read by key from
 * user_score (never a join: Crate hash-joins all of user_score for one).
 */
async function publishedReviews(from: Date): Promise<Facts["reviews"]> {
	const live = await query<TitleRow & { user_id: string; published_at: Stamp; source: string }>(
		"SELECT user_id,media_type,tmdb_id,published_at,source FROM doc.talk_review WHERE state='live' AND deleted_at IS NULL AND published_at>=?" +
			LIMIT,
		[from],
	)
	const byUser = new Map<string, number[]>()
	for (const r of live) byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r.tmdb_id])
	const lengths = new Map<string, number>()
	for (const [user, ids] of byUser)
		for (const r of await inBatches([...new Set(ids)], (batch) =>
			query<TitleRow & { n: number | null }>(
				`SELECT media_type,tmdb_id,char_length(review) AS n FROM doc.user_score WHERE user_id=? AND tmdb_id IN (${batch.map(() => "?")}) LIMIT 800`,
				[user, ...batch],
			),
		))
			lengths.set(user + "|" + rowKey(r), Number(r.n ?? 0))
	return live.map((r) => ({
		user: r.user_id,
		key: rowKey(r),
		publishedAt: ms(r.published_at),
		length: lengths.get(r.user_id + "|" + rowKey(r)) ?? 0,
		source: r.source,
	}))
}

/**
 * Every reaction left since `from`, with the source of the review it's on when that review is still live (otherwise
 * null: it can't count, but it still tells a bulk minute, BULK_REACTIONS_PER_MINUTE), and the blocks between the
 * members involved. Reviews and blocks are read by key; the Helpful mapping is applied when counting (domain).
 */
async function reviewReactions(from: Date): Promise<Pick<Facts, "reactions" | "blocks">> {
	const rows = await query<{
		target: string
		user_id: string
		target_user_id: string
		reaction: string
		created_at: Stamp
	}>(
		"SELECT target,user_id,target_user_id,reaction,created_at FROM doc.talk_reaction WHERE created_at>=?" +
			LIMIT,
		[from],
	)
	const byAuthor = new Map<string, number[]>()
	for (const r of rows) {
		if (!r.target.startsWith("review:")) continue
		const [, author, , id] = r.target.split(":")
		byAuthor.set(author, [...(byAuthor.get(author) ?? []), Number(id)])
	}
	const live = new Map<string, string>()
	for (const [author, ids] of byAuthor)
		for (const r of await inBatches([...new Set(ids)], (batch) =>
			query<TitleRow & { source: string }>(
				`SELECT media_type,tmdb_id,source FROM doc.talk_review WHERE user_id=? AND tmdb_id IN (${batch.map(() => "?")}) AND state='live' AND deleted_at IS NULL LIMIT 800`,
				[author, ...batch],
			),
		))
			live.set(`review:${author}:${rowKey(r)}`, r.source)
	const reactions = rows.map((r) => ({
		author: r.target_user_id,
		reactor: r.user_id,
		at: ms(r.created_at),
		emoji: r.reaction,
		source: live.get(r.target) ?? null,
	}))
	const people = [
		...new Set(reactions.filter((r) => r.source).flatMap((r) => [r.author, r.reactor])),
	]
	const blocks = new Set<string>()
	for (let i = 0; i < people.length; i += 500)
		for (const b of await query<{ blocker_id: string; blocked_id: string }>(
			"SELECT blocker_id,blocked_id FROM doc.user_block WHERE blocker_id = ANY(?)" + LIMIT,
			[people.slice(i, i + 500) as never],
		))
			blocks.add(b.blocker_id + "|" + b.blocked_id)
	return { reactions, blocks }
}

export async function computeBoards(now: number): Promise<BoardsSnapshot> {
	const ranges = Object.fromEntries(RANGES.map((r) => [r, rangeOf(r, now)])) as Record<
		Range,
		ReturnType<typeof rangeOf>
	>
	const facts = await loadFacts(Math.min(...RANGES.map((r) => ranges[r].start)))
	return {
		v: 2,
		builtAt: now,
		ranges: Object.fromEntries(
			RANGES.map((r) => [
				r,
				{
					start: ranges[r].start,
					end: ranges[r].end,
					tally: tally(facts, ranges[r].start, ranges[r].end),
				},
			]),
		) as BoardsSnapshot["ranges"],
	}
}

type Redis = {
	get(key: string): Promise<string | null>
	set(key: string, value: string, ...args: (string | number)[]): Promise<unknown>
}
const redis = () => (isDeployed() ? (getRedisCluster() as unknown as Redis | null) : null)
const report = (error: unknown) => console.error("Leaderboards snapshot:", error)

const memory = {
	snapshot: null as BoardsSnapshot | null,
	pending: null as Promise<BoardsSnapshot | null> | null,
}
const fresh = (s: BoardsSnapshot | null, now: number) => !!s && now - s.builtAt < MAX_AGE_MS

async function stored(): Promise<BoardsSnapshot | null> {
	try {
		const raw = await redis()?.get(KEY)
		const parsed = raw ? (JSON.parse(raw) as BoardsSnapshot) : null
		return parsed?.v === 2 ? parsed : null
	} catch (error) {
		report(error)
		return null
	}
}

/**
 * Computes a new snapshot once the shared one is due (snapshotDue) unless another process holds the lock, then keeps it
 * in memory (and Valkey when deployed).
 */
async function refresh(): Promise<BoardsSnapshot | null> {
	const now = Date.now()
	const shared = await stored()
	if (shared && !snapshotDue(shared.builtAt, now)) return (memory.snapshot = shared)
	const client = redis()
	if (client && !(await client.set(LOCK, String(now), "EX", LOCK_SECONDS, "NX").catch(() => null)))
		return memory.snapshot ?? shared
	const snapshot = await computeBoards(now)
	memory.snapshot = snapshot
	await client?.set(KEY, JSON.stringify(snapshot), "EX", STORED_SECONDS).catch(report)
	// History is written by the deployed process holding the lock only; a local run never writes.
	if (client) {
		await saveValues(snapshot, execute).catch(report)
		if (isDeployed() && process.env.DISCORD_BOT_TOKEN)
			void monthly(
				now,
				{ query, execute },
				discordRest({ botToken: process.env.DISCORD_BOT_TOKEN }),
			).catch(report)
	}
	return snapshot
}

function start() {
	memory.pending ??= refresh()
		.catch((error) => {
			report(error)
			return memory.snapshot
		})
		.finally(() => {
			memory.pending = null
		})
	return memory.pending
}

/** The current snapshot. The first read of a process waits for one; later reads get the last one while it refreshes. */
export async function readBoards(): Promise<BoardsSnapshot | null> {
	if (fresh(memory.snapshot, Date.now())) return memory.snapshot
	if (memory.snapshot) {
		void start()
		return memory.snapshot
	}
	return start()
}

const started = Symbol.for("goodwatch.leaderboards.refresh")
const flags = globalThis as typeof globalThis & { [started]?: boolean }
/** On a deployed server, an hourly snapshot, the first after startup has settled (entry.server.tsx). */
export function startBoardsRefresh() {
	if (flags[started] || !isDeployed()) return
	flags[started] = true
	setTimeout(() => void start(), 45_000).unref()
	setInterval(() => void start(), MAX_AGE_MS).unref()
}

type Past = Awaited<ReturnType<typeof pastTallies>>
const pastCache = new Map<string, { at: number; past: Past }>()
/** A failed read (the table not there yet, Crate down) is tried again after five minutes rather than an hour. */
const RETRY_MS = 5 * 60 * 1000

/** The saved periods before each current range, kept for an hour per period (they don't change once over). */
export async function readHistory(snapshot: BoardsSnapshot): Promise<Record<Range, Past>> {
	const now = Date.now()
	const entries = await Promise.all(
		RANGES.map(async (r) => {
			const key = `${r}:${snapshot.ranges[r].start}`
			const hit = pastCache.get(key)
			if (hit && now - hit.at < (hit.past ? MAX_AGE_MS : RETRY_MS)) return [r, hit.past] as const
			const past = await pastTallies(r, snapshot.ranges[r].start, HISTORY_PERIODS, query)
			pastCache.set(key, { at: now, past })
			return [r, past] as const
		}),
	)
	return Object.fromEntries(entries) as Record<Range, Past>
}
