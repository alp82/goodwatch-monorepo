// The shared snapshot has identifiers and timestamps only. Resolve the current sources on every read.
import { ACTIVITY_DAYS, type ActivityKind } from "~/domain/activity"
import type { Spoiler, MediaType } from "~/domain/talk"
import { cached } from "~/utils/cache"
import { publicReviewText } from "../talk/public-review"
import { query } from "~/utils/crate"
import { titleKey, parseTitleKey } from "~/utils/title-key"
import { ACTIVITY_CACHE } from "./activity-cache.server"
import { backfillFinished } from "./activity-events"

type Subject = { media_type: MediaType; tmdb_id: number }
type Key = Subject & { user_id: string }
type EventRecord = {
	user_id: string
	id: string
	kind: ActivityKind
	media_type: MediaType | null
	tmdb_id: number | null
	subject: string | null
	occurred_at: Date
}
export type Event = Omit<EventRecord, "occurred_at"> & { at: number }
export const keyOf = (r: Subject) => titleKey(r.media_type, r.tmdb_id)
// Keep the literal media type for publication checks. titleKey treats every non-movie as a show.
export const actorKey = (r: Key) => r.user_id + ":" + r.media_type + ":" + r.tmdb_id
export const onTitle = (r: Event): r is Event & Key => !!r.media_type && r.tmdb_id != null
export async function snapshot(now: number) {
	const since = now - ACTIVITY_DAYS * 86400000
	const events = await cached({
		...ACTIVITY_CACHE,
		target: async () => {
			const rows = await query<EventRecord>(
				`SELECT user_id,id,kind,media_type,tmdb_id,subject,occurred_at FROM doc.member_event WHERE occurred_at >= ? AND occurred_at <= ? ORDER BY occurred_at DESC,user_id,id LIMIT 100000`,
				[new Date(since), new Date(now)],
			)
			return rows.map(({ occurred_at, ...r }) => ({ ...r, at: +new Date(occurred_at) }))
		},
	})
	return events.filter((r) => r.at >= since && r.at <= now)
}

type List = { id: string; user_id: string; title: string; items: Subject[] }
type Score = Key & { score: number | null; review: string | null }
type Review = Key & { spoiler: Spoiler; state: string }
async function titleFacts<T extends Key>(rows: Key[], select: string) {
	const found = new Map<string, T>()
	const keys = [...new Map(rows.map((r) => [actorKey(r), r])).values()]
	// Crate timed out planning an OR per composite key. As in Talk, query both ID sets
	// together, then keep only the requested member, media type and title combinations.
	// At most 200 members × 200 IDs × two media types fit below the result limit.
	for (let i = 0; i < keys.length; i += 200) {
		const batch = keys.slice(i, i + 200)
		const wanted = new Set(batch.map(actorKey))
		const users = [...new Set(batch.map((r) => r.user_id))]
		const ids = [...new Set(batch.map((r) => r.tmdb_id))]
		const facts = await query<T>(select + " user_id = ANY(?) AND tmdb_id = ANY(?) LIMIT 80000", [
			users as never,
			ids as never,
		])
		for (const row of facts) {
			const key = actorKey(row)
			if (wanted.has(key)) found.set(key, row)
		}
	}
	return found
}

// Recheck the finishing pass after watch-log edits, with the same aired-episode rule as the launch backfill.
async function finishes(rows: Event[], compact: boolean) {
	const ids = [...new Set(rows.map((r) => r.tmdb_id))]
	const found = new Set<string>()
	if (!ids.length) return found
	type Watch = Parameters<typeof backfillFinished>[0][number]
	type Episode = { show_id: number; season_number: number; episode_number: number; air_date: Date }
	const logLimit = compact ? 5000 : 100000
	const episodeLimit = compact ? 10000 : 1000000
	const [logs, episodes] = await Promise.all([
		query<Watch>(
			`SELECT user_id,tmdb_id,season_number,episode_number,origin,pass,import_id,created_at FROM doc.user_watch_log WHERE media_type='show' AND user_id=ANY(?) AND tmdb_id=ANY(?) AND origin IN ('single','upto','season','score') AND import_id IS NULL AND created_at>=? LIMIT ${logLimit}`,
			[
				[...new Set(rows.map((r) => r.user_id))] as never,
				ids as never,
				new Date(Math.min(...rows.map((r) => r.at)) - 86400000),
			],
		),
		query<Episode>(
			`SELECT show_id,season_number,episode_number,air_date FROM doc.episode WHERE show_id=ANY(?) AND season_number>0 AND removed_at IS NULL AND air_date IS NOT NULL LIMIT ${episodeLimit}`,
			[ids as never],
		),
	])
	// Never infer a finish from a truncated episode history.
	if (compact && (logs.length === logLimit || episodes.length === episodeLimit)) return found
	const byShow = new Map<number, Episode[]>()
	for (const e of episodes) {
		const group = byShow.get(e.show_id) ?? []
		group.push(e)
		byShow.set(e.show_id, group)
	}
	for (const { userId, event } of backfillFinished(logs, byShow)) found.add(userId + ":" + event.id)
	return found
}
export async function currentFacts(rows: Event[], compact = false) {
	const titles = rows.filter(onTitle)
	const listIds = rows.filter((r) => r.kind === "list").map((r) => r.subject)
	const badgeUsers = rows.filter((r) => r.kind === "badge").map((r) => r.user_id)
	const [scores, lists, steps, finished] = await Promise.all([
		titleFacts<Score>(
			titles,
			"SELECT user_id,media_type,tmdb_id,score,review FROM doc.user_score WHERE",
		),
		listIds.length
			? query<List>(
					`SELECT user_id,id,title${compact ? "" : ",items"} FROM doc.user_list WHERE id=ANY(?) AND visibility = 'public' AND deleted_at IS NULL AND collection_metadata IS NULL LIMIT ${compact ? 100 : 100000}`,
					[listIds as never],
				)
			: [],
		badgeUsers.length
			? query<{ user_id: string; badge: string; step: number }>(
					`SELECT user_id,badge,step FROM doc.user_badge_step WHERE user_id=ANY(?) AND by_import=false AND (seen_at IS NULL OR seen_at<>reached_at) LIMIT ${compact ? 5000 : 100000}`,
					[badgeUsers as never],
				)
			: [],
		finishes(
			rows.filter((r) => r.kind === "finished"),
			compact,
		),
	])
	const reviews = await titleFacts<Review>(
		[...scores.values()].filter((r) => r.review?.trim()),
		"SELECT user_id,media_type,tmdb_id,spoiler,state FROM doc.talk_review WHERE media_type IN ('movie','show') AND state='live' AND published_at IS NOT NULL AND deleted_at IS NULL AND",
	)
	for (const [key, score] of scores) {
		const review = publicReviewText(reviews.get(key)?.state, score.review)
		if (review !== score.review) scores.set(key, { ...score, review })
		if (!review) reviews.delete(key)
	}
	const cards = new Map(lists.map((l) => [l.user_id + ":list:" + l.id, l]))
	const badges = new Set(steps.map((b) => b.user_id + ":badge:" + b.badge + ":" + b.step))
	const live = rows.filter((r) => {
		const id = r.user_id + ":" + r.id
		if (r.kind === "list") return cards.has(id)
		if (r.kind === "badge") return badges.has(id)
		if (!onTitle(r)) return false
		if (r.kind === "finished") return finished.has(id)
		const score = scores.get(actorKey(r))
		return r.kind === "rated" ? (score?.score ?? 0) > 0 : reviews.has(actorKey(r))
	})
	return { live, cards, scores, reviews }
}

// Whole-title Talk covers open for Seen titles and movies with any watch. Never load full logs.
export async function watchedTitles(viewer: string | null, keys: number[]) {
	if (!viewer || !keys.length) return new Set<number>()
	const titles = [...new Set(keys)].map(parseTitleKey)
	const movies = titles.filter((t) => t.mediaType === "movie").map((t) => t.tmdbId)
	try {
		const [states, logs] = await Promise.all([
			query<Subject>(
				"SELECT media_type,tmdb_id FROM doc.user_watch_state WHERE user_id=? AND tmdb_id=ANY(?) AND state='seen' LIMIT 40",
				[viewer, titles.map((t) => t.tmdbId) as never],
			),
			movies.length
				? query<{ tmdb_id: number }>(
						"SELECT DISTINCT tmdb_id FROM doc.user_watch_log WHERE user_id=? AND media_type='movie' AND tmdb_id=ANY(?) LIMIT 20",
						[viewer, movies as never],
					)
				: [],
		])
		return new Set([...states.map(keyOf), ...logs.map((r) => titleKey("movie", r.tmdb_id))])
	} catch {
		return new Set<number>()
	}
}
