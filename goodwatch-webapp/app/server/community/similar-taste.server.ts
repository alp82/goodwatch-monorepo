import { followStateOf } from "~/domain/community"
import { DEFAULT_PROFILE_SETTINGS, owesProfilesStrip } from "~/domain/profile"
import { parseAvatarChoice } from "~/domain/profile-settings"
import { matchTier, MATCH_MIN_SHARED } from "~/domain/profile-taste"
import { MIN_LIKED } from "~/domain/taste-rules"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { bothLove } from "~/server/profile/compare-model"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { label } from "~/server/taste-portrait/words.server"
import { pairMatch } from "~/server/taste/member-match-formula"
import { rankTables } from "~/server/taste/member-match.server"
import { loadMemberTaste, readStoredTaste } from "~/server/taste/member.server"
import type { Taste } from "~/server/taste/taste.server"
import type { MediaType } from "~/types/user-data"
import { cached } from "~/utils/cache"
import { query } from "~/utils/crate"
import { handleProblem } from "~/utils/handles"
import { titlePath } from "~/utils/helpers"
import { parseTitleKey, titleKey } from "~/utils/title-key"
import { hiddenFrom } from "./block.server"
import { followingIds, followerIds } from "./follow.server"
import { SIMILAR_TASTE_CACHE, resetSimilarTaste } from "./similar-taste-cache.server"

type Pair = { percent: number; shared: number }
type Ranked = Pair & { id: string; both: number[]; pick: number | null; why: string | null }
const rank = ({ percent, shared }: Pair) => 50 + (percent - 50) * Math.min(1, shared / 30)
export function compareRank(a: Pair, b: Pair) {
	return matchTier(a.percent) === matchTier(b.percent)
		? rank(b) - rank(a) || b.shared - a.shared || b.percent - a.percent
		: b.percent - a.percent
}

function parse(raw?: string): unknown {
	if (!raw) return null
	try {
		return JSON.parse(raw)
	} catch {
		return null
	}
}

// Never trust profile fields from the ranking cache. Both directions of a block apply to faces too.
// A deleted account's profile is soft-deleted (deleteAccountData). doc.auth_* stays unread: the webapp and search
// database users are denied it.
async function eligible(userId: string, ids: string[]) {
	const profiles = new Map<
		string,
		{ handle: string; stored: Record<string, string>; version: string | null }
	>()
	if (!ids.length) return profiles
	const placeholders = ids.map(() => "?").join(",")
	const [rows, settings, hidden] = await Promise.all([
		query<{ user_id: string; handle: string; created_at: number | null; version: string | null }>(
			`SELECT p.user_id,p.handle,p.created_at,v.version FROM doc.user_profile p
 LEFT JOIN doc.user_avatar v ON v.user_id=p.user_id
 WHERE p.user_id IN (${placeholders}) AND p.deleted_at IS NULL AND p.handle IS NOT NULL LIMIT ${ids.length}`,
			ids,
		),
		query<{ user_id: string; key: string; value: string }>(
			`SELECT user_id,key,value FROM doc.user_setting WHERE user_id IN (${placeholders})
 AND key IN ('profile_visibility','profile_public_notice_seen','profile_avatar','profile_provider_photo') LIMIT ${ids.length * 4}`,
			ids,
		),
		hiddenFrom(userId),
	])
	const byId = new Map<string, Record<string, string>>()
	for (const { user_id, key, value } of settings) {
		const stored = byId.get(user_id) ?? {}
		stored[key] = value
		byId.set(user_id, stored)
	}
	for (const { user_id: id, handle, created_at, version } of rows) {
		if (id === userId || hidden.has(id) || !handle || handleProblem(handle)) continue
		const stored = byId.get(id) ?? {}
		const created = created_at == null ? null : new Date(created_at).toISOString()
		if (owesProfilesStrip(created, stored.profile_public_notice_seen === "yes")) continue
		if (stored.profile_visibility && !parse(stored.profile_visibility)) continue
		profiles.set(id, { handle, stored, version })
	}
	return profiles
}

// A self-join builds a hash table over all scores in Crate. Count matches for the viewer's
// titles in batches instead. Movie and show IDs are separate namespaces.
async function sharedCounts(userId: string) {
	const mine = await query<{ media_type: MediaType; tmdb_id: number }>(
		"SELECT media_type,tmdb_id FROM doc.user_score WHERE user_id=? AND score>0 LIMIT 20000",
		[userId],
	)
	const counts = new Map<string, number>()
	for (const type of ["movie", "show"]) {
		const ids = mine.filter((r) => r.media_type === type).map((r) => r.tmdb_id)
		for (let i = 0; i < ids.length; i += 500) {
			const rows = await query<{ user_id: string; shared: number }>(
				"SELECT user_id,count(*) AS shared FROM doc.user_score WHERE media_type=? AND tmdb_id=ANY(?) AND user_id<>? AND score>0 GROUP BY user_id LIMIT 100000",
				[type, ids.slice(i, i + 500) as never, userId],
			)
			for (const row of rows)
				counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + Number(row.shared))
		}
	}
	return [...counts].map(([user_id, shared]) => ({ user_id, shared }))
}

async function compute(userId: string, viewer: Taste) {
	const start = performance.now()
	const overlaps = await sharedCounts(userId)
	const ids = overlaps.map((r) => r.user_id)
	const allowed = await eligible(userId, ids)
	const candidates = overlaps
		.filter((r) => allowed.has(r.user_id) && r.shared >= MATCH_MIN_SHARED)
		.map((r) => r.user_id)
	const wanted = [userId, ...candidates]
	const [rows, tastes, tables] = await Promise.all([
		query<{ user_id: string; media_type: MediaType; tmdb_id: number; score: number }>(
			`SELECT user_id,media_type,tmdb_id,score FROM doc.user_score WHERE user_id IN (${wanted.map(() => "?").join(",")}) AND score>0 LIMIT 1000000`,
			wanted,
		),
		Promise.all(candidates.map((id) => readStoredTaste(id))),
		rankTables(),
	])
	const scores = new Map(wanted.map((id) => [id, new Map<number, number>()]))
	for (const row of rows)
		scores.get(row.user_id)?.set(titleKey(row.media_type, Number(row.tmdb_id)), Number(row.score))
	const mine = scores.get(userId)!
	const ranked: Ranked[] = []
	const unmatched = overlaps
		.filter((r) => allowed.has(r.user_id) && r.shared < MATCH_MIN_SHARED)
		.map((r) => r.user_id)
	for (const [i, id] of candidates.entries()) {
		const taste = tastes[i]
		if (!taste || taste.liked < MIN_LIKED || !viewer.vector) {
			unmatched.push(id)
			continue
		}
		const shared: [number, number][] = []
		for (const [key, score] of scores.get(id)!) {
			const own = mine.get(key)
			if (own !== undefined) shared.push([own, score])
		}
		if (shared.length < MATCH_MIN_SHARED) {
			if (shared.length) unmatched.push(id)
			continue
		}
		ranked.push({
			id,
			...pairMatch(viewer.vector, taste.vector, shared, tables),
			both: [],
			pick: null,
			why: null,
		})
	}
	ranked.sort((a, b) => compareRank(a, b) || a.id.localeCompare(b.id))
	const perTier = new Map<string, number>()
	for (const row of ranked) {
		const tier = matchTier(row.percent)
		const count = perTier.get(tier) ?? 0
		if (count >= 12 || tier === "Some overlap" || tier === "Different worlds") continue
		perTier.set(tier, count + 1)
		const theirs = scores.get(row.id)!
		const favorites: number[] = []
		const shared = []
		for (const [key, score] of theirs) {
			const yours = mine.get(key)
			if (yours !== undefined) shared.push({ key: String(key), yours, theirs: score })
			else if (score >= 9) favorites.push(key)
		}
		row.both = bothLove(shared)
			.slice(0, 4)
			.map((s) => Number(s.key))
		const fits = viewer.percentile(favorites)
		row.pick =
			favorites
				.map((key, i) => ({ key, fit: fits[i] ?? -1 }))
				.sort((a, b) => b.fit - a.fit || a.key - b.key)[0]?.key ?? null
		const reason = row.pick && viewer.reasons(row.pick, 1)[0]
		row.why = reason ? label(reason) : null
	}
	console.info("Similar taste cold compute", {
		ms: Math.round(performance.now() - start),
		matches: ranked.length,
	})
	return { ids, ranked, unmatched, excluded: ids.filter((id) => !allowed.has(id)) }
}

export async function getSimilarTaste(userId: string) {
	const viewer = await loadMemberTaste(userId)
	if (!viewer.vector || viewer.liked < MIN_LIKED)
		return { starter: true, matches: [], faces: [], unmatched: 0 }
	const read = () =>
		cached({ ...SIMILAR_TASTE_CACHE, params: { userId }, target: () => compute(userId, viewer) })
	let result = await read()
	let profiles = await eligible(userId, result.ids)
	// An unblock, newly claimed handle, or newly cleared profile notice can add a match immediately.
	if (result.excluded.some((id) => profiles.has(id))) {
		await resetSimilarTaste(userId)
		result = await read()
		profiles = await eligible(userId, result.ids)
	}
	const matches = result.ranked.filter((row) => profiles.has(row.id))
	const unmatched = result.unmatched.filter((id) => profiles.has(id))
	const displayIds = [...matches.map((r) => r.id), ...unmatched.slice(0, 5)]
	const choices = new Map(
		displayIds.map((id) => [
			id,
			parseAvatarChoice(parse(profiles.get(id)!.stored.profile_avatar)) ??
				DEFAULT_PROFILE_SETTINGS.avatar,
		]),
	)
	const posters = new Map<string, number>()
	for (const [id, choice] of choices)
		if (choice.kind === "poster") {
			const [type, key] = choice.title.split("-")
			posters.set(id, titleKey(type as MediaType, Number(key)))
		}
	const [titles, out, incoming] = await Promise.all([
		titleDisplays([
			...posters.values(),
			...matches.flatMap((m) => (m.pick ? [...m.both, m.pick] : m.both)),
		]),
		followingIds(userId),
		followerIds(userId),
	])
	const face = async (id: string) => {
		const { handle, version, stored } = profiles.get(id)!
		const provider = stored.profile_provider_photo
		const avatar = await resolveAvatar(
			id,
			handle,
			choices.get(id)!,
			provider?.startsWith("https://") ? provider : null,
			{ photoVersion: version, poster: titles.get(posters.get(id) ?? 0)?.poster ?? null },
		)
		return { handle, avatar }
	}
	const display = (key: number) => {
		const info = titles.get(key)
		if (!info) return null
		const { mediaType, tmdbId } = parseTitleKey(key)
		return {
			mediaType,
			tmdbId,
			title: info.title,
			poster: info.poster,
			href: titlePath(mediaType, tmdbId, info.title),
		}
	}
	return {
		starter: false,
		unmatched: unmatched.length,
		faces: await Promise.all(unmatched.slice(0, 5).map(face)),
		matches: await Promise.all(
			matches.map(async ({ id, percent, shared, both, pick, why }) => ({
				...(await face(id)),
				percent,
				shared,
				tier: matchTier(percent),
				state: followStateOf(out.has(id), incoming.has(id)),
				both: both.map(display).filter((t) => t !== null),
				pick: pick ? display(pick) : null,
				why,
			})),
		),
	}
}
export type SimilarTasteData = Awaited<ReturnType<typeof getSimilarTaste>>
