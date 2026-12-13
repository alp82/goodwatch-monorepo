// The people you follow who scored a title, for the piece beside the score (community page spec, "Beside the score on
// title pages"). Every read is keyed: the follows list, then user_score and talk_review by (user_id in followees,
// title), then the scorers' profiles and settings. Never a join with user_score, never a scan.
import { type MediaType, reviewTarget } from "~/domain/talk"
import {
	type FollowedProfile,
	type TitleFollows,
	anyCandidate,
	peopleOnTitle,
} from "~/domain/title-follows"
import type { Author } from "~/domain/talk-stream"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { asMediaKey, parseAvatarChoice } from "~/domain/profile-settings"
import { DEFAULT_PROFILE_SETTINGS } from "~/domain/profile"
import { repo } from "~/server/talk/repo.server"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { parseMediaKey } from "~/types/user-data"
import { hasWatched } from "~/server/talk/stream.server"
import { query } from "~/utils/crate"
import { handleProblem } from "~/utils/handles"
import { titleKey } from "~/utils/title-key"
import { hiddenFrom } from "./block.server"
import { followingIds } from "./follow.server"

export interface TitlePerson {
	handle: string
	avatar: Author["avatar"]
	score: number
	review?: { anchor: string; text: string | null }
}

const EMPTY: TitleFollows<TitlePerson> = { people: [], more: 0 }

function json(raw: string | undefined) {
	if (!raw) return null
	try {
		return JSON.parse(raw)
	} catch {
		return null
	}
}

async function profilesOf(ids: string[]) {
	const [rows, settings] = await Promise.all([
		query<{ user_id: string; handle: string | null; created_at: number | null }>(
			"SELECT user_id, handle, created_at FROM doc.user_profile WHERE user_id = ANY(?) AND deleted_at IS NULL LIMIT 1000",
			[ids as never],
		),
		query<{ user_id: string; key: string; value: string }>(
			"SELECT user_id, key, value FROM doc.user_setting WHERE user_id = ANY(?) AND key IN ('profile_visibility', 'profile_public_notice_seen', 'profile_avatar', 'profile_provider_photo') LIMIT 4000",
			[ids as never],
		),
	])
	const stored = new Map<string, Record<string, string>>()
	for (const { user_id, key, value } of settings)
		stored.set(user_id, { ...stored.get(user_id), [key]: value })
	const profiles = new Map<string, FollowedProfile>()
	for (const row of rows) {
		if (!row.handle || handleProblem(row.handle)) continue
		const s = stored.get(row.user_id) ?? {}
		profiles.set(row.user_id, {
			handle: row.handle,
			claimedAt: row.created_at == null ? null : new Date(row.created_at).toISOString(),
			noticeSeen: s.profile_public_notice_seen === "yes",
			visibility: s.profile_visibility,
		})
	}
	return { profiles, stored }
}

/** Faces for the people shown, with one read for photo versions and one for poster titles (no query per member). */
async function facesOf(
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
	const faces = new Map<string, Author["avatar"]>()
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

export async function followsOnTitle(
	viewer: string,
	place: { mediaType: MediaType; tmdbId: number },
): Promise<TitleFollows<TitlePerson>> {
	const following = await followingIds(viewer)
	if (!following.size) return EMPTY
	const ids = [...following]
	const [scores, hidden] = await Promise.all([
		query<{ user_id: string; score: number; review: string | null }>(
			"SELECT user_id, score, review FROM doc.user_score WHERE user_id = ANY(?) AND tmdb_id = ? AND media_type = ? AND score > 0 LIMIT 1000",
			[ids as never, place.tmdbId, place.mediaType],
		),
		hiddenFrom(viewer),
	])
	const rows = scores.map((s) => ({
		userId: s.user_id,
		score: Number(s.score),
		review: s.review,
	}))
	if (!anyCandidate(rows, viewer, hidden)) return EMPTY
	const scorers = [...new Set(rows.map((r) => r.userId))].filter(
		(id) => id !== viewer && !hidden.has(id),
	)
	const withWords = rows.filter((r) => r.review?.trim()).map((r) => r.userId)
	const [{ profiles, stored }, reviews] = await Promise.all([
		profilesOf(scorers),
		withWords.length
			? query<{ user_id: string; state: string; spoiler: string; deleted_at: number | null }>(
					"SELECT user_id, state, spoiler, deleted_at FROM doc.talk_review WHERE user_id = ANY(?) AND media_type = ? AND tmdb_id = ? LIMIT 1000",
					[withWords as never, place.mediaType, place.tmdbId],
				)
			: Promise.resolve([]),
	])
	const live = reviews.filter((r) => r.state === "live" && r.deleted_at == null)
	const [hiddenForMe, watched] = await Promise.all([
		repo.hiddenFor(
			viewer,
			live.map((r) => reviewTarget(r.user_id, place.mediaType, place.tmdbId)),
		),
		live.some((r) => r.spoiler !== "none") ? hasWatched(viewer, place) : Promise.resolve(false),
	])
	const out = peopleOnTitle({
		viewer,
		...place,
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
	}
}
