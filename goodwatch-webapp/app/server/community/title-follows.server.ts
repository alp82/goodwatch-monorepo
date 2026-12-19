// Only request scores by the complete (member, title ID, media type) key. The
// candidate set is bounded and reserves space for the viewer's follows first.
import { cacheEntryKey, getRedisCluster, withRedisDeadline } from "~/utils/cache"
import { SIMILAR_TASTE_CACHE } from "./similar-taste-cache.server"
import { type MediaType, reviewTarget } from "~/domain/talk"
import { type TitleFollows, type FollowedPerson, peopleOnTitle } from "~/domain/title-follows"
import type { Author } from "~/domain/talk-stream"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { asMediaKey, parseAvatarChoice } from "~/domain/profile-settings"
import { DEFAULT_PROFILE_SETTINGS, type ProfileShell } from "~/domain/profile"
import { repo } from "~/server/talk/repo.server"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { parseMediaKey } from "~/types/user-data"
import { hasWatched } from "~/server/talk/stream.server"
import { publicReviewText } from "../talk/public-review"
import { query } from "~/utils/crate"
import { profilesOf } from "./followed-profiles.server"
import { titleKey } from "~/utils/title-key"
import { hiddenFrom } from "./block.server"
import { followingIds } from "./follow.server"

export interface TitlePerson extends Omit<FollowedPerson, "userId"> {
	avatar: Author["avatar"]
}

const EMPTY: TitleFollows<TitlePerson> = { people: [], more: 0, bins: [], line: null }

function json(raw: string | undefined) {
	if (!raw) return null
	try {
		return JSON.parse(raw)
	} catch {
		return null
	}
}

/** Faces for the people shown, with one read for photo versions and one for poster titles (no query per member). */
export async function facesOf(
	people: { userId: string; handle: string }[],
	stored: Map<string, Record<string, string>>,
) {
	const choices = new Map(
		people.map(({ userId }) => [
			userId,
			parseAvatarChoice(json(stored.get(userId)?.profile_avatar)) ??
				DEFAULT_PROFILE_SETTINGS.avatar,
		]),
	)
	const photoIds = [...choices].filter(([, c]) => c.kind === "photo").map(([id]) => id)
	const posters = new Map<string, number>()
	for (const [id, choice] of choices)
		if (choice.kind === "poster") {
			const key = asMediaKey(choice.title)
			if (!key) continue
			const { mediaType, tmdbId } = parseMediaKey(key)
			posters.set(id, titleKey(mediaType, tmdbId))
		}
	const [versions, titles] = await Promise.all([
		photoIds.length
			? query<{ user_id: string; version: string | null }>(
					"SELECT user_id, version FROM doc.user_avatar WHERE user_id = ANY(?) LIMIT 1000",
					[photoIds as never],
				)
			: Promise.resolve([]),
		posters.size ? titleDisplays([...new Set(posters.values())]) : Promise.resolve(new Map()),
	])
	const version = new Map(versions.map((v) => [v.user_id, v.version]))
	const faces = new Map<string, ProfileShell["avatar"] | null>()
	await Promise.all(
		people.map(async ({ userId, handle }) => {
			try {
				const photo = stored.get(userId)?.profile_provider_photo
				const avatar = await resolveAvatar(
					userId,
					handle,
					choices.get(userId)!,
					photo?.startsWith("https://") ? photo : null,
					{
						photoVersion: version.get(userId) ?? null,
						poster: titles.get(posters.get(userId) ?? 0)?.poster ?? null,
					},
				)
				faces.set(userId, { url: avatar.url, color: avatar.color })
			} catch {
				faces.set(userId, null)
			}
		}),
	)
	return faces
}

// Use the same threshold as Find members (Common ground or better). Only reuse
// ranking IDs. Callers must still check current profiles, privacy and blocks.
async function cachedSimilarIds(userId: string) {
	const ids = new Set<string>()
	const redis = getRedisCluster()
	if (!redis) return ids
	try {
		const key = cacheEntryKey(SIMILAR_TASTE_CACHE.name, { userId })
		const raw = await withRedisDeadline(redis.get(key))
		if (!raw) return ids
		const { data, timestamp } = JSON.parse(raw)
		if (
			!Number.isFinite(timestamp) ||
			Date.now() - timestamp >= SIMILAR_TASTE_CACHE.ttlMinutes * 60000
		)
			return ids
		for (const row of data.ranked)
			if (row.percent >= 60 && typeof row.id === "string") ids.add(row.id)
	} catch {
		// A cache miss or outage just leaves these people in Other members.
	}
	return ids
}

// One shared directory per process. Only IDs may lag by a minute. Account
// status, settings, blocks and scores are always read for this request.
let directory: { expires: number; ids: Promise<string[]> } | undefined
function candidateIds() {
	if (directory && directory.expires > Date.now()) return directory.ids
	const ids = query<{ user_id: string }>(
		"SELECT user_id FROM doc.user_profile WHERE deleted_at IS NULL AND handle IS NOT NULL ORDER BY user_id LIMIT 1000",
		[],
	).then((rows) => rows.map((row) => row.user_id))
	directory = { expires: Date.now() + 60_000, ids }
	void ids.catch(() => {
		if (directory?.ids === ids) directory = undefined
	})
	return ids
}

export async function followsOnTitle(
	viewer: string | null,
	place: { mediaType: MediaType; tmdbId: number },
): Promise<TitleFollows<TitlePerson>> {
	const [candidates, following, hidden, similar] = await Promise.all([
		candidateIds(),
		viewer ? followingIds(viewer) : new Set<string>(),
		viewer ? hiddenFrom(viewer) : new Set<string>(),
		viewer ? cachedSimilarIds(viewer) : new Set<string>(),
	])
	const ids = [...new Set([...following, ...similar, ...candidates])]
		.filter((id) => id !== viewer && !hidden.has(id))
		.slice(0, 1000)
	if (!ids.length) return EMPTY
	const scores = await query<{ user_id: string; score: number; review: string | null }>(
		"SELECT user_id, score, review FROM doc.user_score WHERE user_id = ANY(?) AND tmdb_id = ? AND media_type = ? AND score > 0 LIMIT 1000",
		[ids as never, place.tmdbId, place.mediaType],
	)
	if (!scores.length) return EMPTY
	const rows = scores.map((s) => ({ userId: s.user_id, score: Number(s.score), review: s.review }))
	const scorers = rows.map((r) => r.userId)
	const withWords = rows.filter((r) => r.review?.trim()).map((r) => r.userId)
	const [{ profiles, stored }, reviews] = await Promise.all([
		profilesOf(scorers, "scores"),
		withWords.length
			? query<{ user_id: string; state: string; spoiler: string; deleted_at: number | null }>(
					"SELECT user_id, state, spoiler, deleted_at FROM doc.talk_review WHERE user_id = ANY(?) AND media_type = ? AND tmdb_id = ? LIMIT 1000",
					[withWords as never, place.mediaType, place.tmdbId],
				)
			: Promise.resolve([]),
	])
	const live = reviews.filter((r) => r.state === "live" && r.deleted_at == null)
	const states = new Map(live.map((r) => [r.user_id, r.state]))
	for (const row of rows) row.review = publicReviewText(states.get(row.userId), row.review)
	const [hiddenForMe, watched] = await Promise.all([
		viewer
			? repo.hiddenFor(
					viewer,
					live.map((r) => reviewTarget(r.user_id, place.mediaType, place.tmdbId)),
				)
			: new Set<string>(),
		viewer && live.some((r) => r.spoiler !== "none")
			? hasWatched(viewer, place)
			: Promise.resolve(false),
	])
	const out = peopleOnTitle({
		viewer,
		...place,
		similar,
		following,
		hidden,
		scores: rows,
		profiles,
		reviews: reviews.map((r) => ({
			userId: r.user_id,
			state: r.state,
			spoiler: r.spoiler as never,
			deleted: r.deleted_at != null,
		})),
		hiddenForMe,
		watched,
	})
	const faces = await facesOf(out.people, stored)
	return {
		people: out.people.map(({ userId, ...person }) => ({
			...person,
			avatar: faces.get(userId) ?? null,
		})),
		more: out.more,
		line: out.line,
		bins: out.bins,
	}
}
