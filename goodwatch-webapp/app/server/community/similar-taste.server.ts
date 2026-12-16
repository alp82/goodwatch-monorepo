import { followStateOf } from "~/domain/community"
import {
	DEFAULT_PROFILE_SETTINGS,
	owesProfilesStrip,
	isOptedOut,
	parseVisibility,
	sharesWithMembers,
} from "~/domain/profile"
import { parseAvatarChoice } from "~/domain/profile-settings"
import { type MatchTier, MATCH_MIN_SHARED } from "~/domain/profile-taste"
import { MIN_LIKED } from "~/domain/taste-rules"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { bothLove } from "~/server/profile/compare-model"
import { titleDisplays } from "~/server/taste-portrait/display.server"
import { pairMatch } from "~/server/taste/member-match-formula"
import { rankTables } from "~/server/taste/member-match.server"
import { loadMemberTaste, readStoredTastes } from "~/server/taste/member.server"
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

type Pair = { percent: number; shared: number; gap: number }
type Ranked = Pair & {
	id: string
	both: number[]
	shows: number
	picks: { key: number; score: number }[]
}
const tiers: MatchTier[] = [
	"Taste twins",
	"Like-minded",
	"Common ground",
	"Some overlap",
	"Different worlds",
]

export function similarTier({ percent, shared, gap }: Pair): MatchTier {
	if (percent >= 95 && shared >= 30 && gap <= 1) return "Taste twins"
	if (percent >= 80 && shared >= 15 && gap <= 1.6) return "Like-minded"
	if (percent >= 60) return "Common ground"
	return percent >= 45 ? "Some overlap" : "Different worlds"
}
type NamedPair = Pair & { handle: string }
export function compareRank(a: NamedPair, b: NamedPair) {
	return (
		tiers.indexOf(similarTier(a)) - tiers.indexOf(similarTier(b)) ||
		b.shared - a.shared ||
		b.percent - a.percent ||
		a.handle.localeCompare(b.handle, "en")
	)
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
const CANDIDATE_LIMIT = 2000
type Profile = { handle: string; stored: Record<string, string>; version: string | null }

// Scan in overlap order. Ineligible profiles never take a slot, even across a batch boundary.
async function eligible(userId: string, ids: string[]) {
	const profiles = new Map<string, Profile>()
	if (!ids.length) return { profiles, checked: 0 }
	const hidden = hiddenFrom(userId)
	for (let start = 0; start < ids.length; start += CANDIDATE_LIMIT) {
		const batch = ids.slice(start, start + CANDIDATE_LIMIT)
		const allowed = await eligibleBatch(userId, batch, hidden)
		for (const [index, id] of batch.entries()) {
			const profile = allowed.get(id)
			if (!profile) continue
			profiles.set(id, profile)
			if (profiles.size === CANDIDATE_LIMIT) return { profiles, checked: start + index + 1 }
		}
	}
	return { profiles, checked: ids.length }
}

async function eligibleBatch(userId: string, ids: string[], blocks: Promise<Set<string>>) {
	const profiles = new Map<string, Profile>()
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
		blocks,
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
		const value = parse(stored.profile_visibility)
		if (stored.profile_visibility && (!value || typeof value !== "object" || Array.isArray(value)))
			continue
		const visibility = parseVisibility(value)
		if (isOptedOut(visibility) || !sharesWithMembers(visibility, "taste")) continue
		profiles.set(id, { handle, stored, version })
	}
	return profiles
}

// A self-join builds a hash table over all scores in Crate. Count matches for the viewer's
// titles in batches instead. Movie and show IDs are separate namespaces.
async function sharedCounts(userId: string) {
	const mine = await query<{ media_type: MediaType; tmdb_id: number; score: number }>(
		"SELECT media_type,tmdb_id,score FROM doc.user_score WHERE user_id=? AND score>0 LIMIT 20001",
		[userId],
	)
	if (mine.length > 20000) throw Error("Similar taste viewer score limit exceeded")
	const titles = { movie: [] as number[], show: [] as number[] }
	for (const row of mine) titles[row.media_type]?.push(Number(row.tmdb_id))
	const counts = new Map<string, number>()
	for (const type of ["movie", "show"] as const) {
		const ids = titles[type]
		for (let i = 0; i < ids.length; i += 500) {
			const rows = await query<{ user_id: string; shared: number }>(
				"SELECT user_id,count(*) AS shared FROM doc.user_score WHERE media_type=? AND tmdb_id=ANY(?) AND user_id<>? AND score>0 GROUP BY user_id LIMIT 100001",
				[type, ids.slice(i, i + 500) as never, userId],
			)
			if (rows.length > 100000) throw Error("Similar taste overlap limit exceeded")
			for (const row of rows)
				counts.set(row.user_id, (counts.get(row.user_id) ?? 0) + Number(row.shared))
		}
	}
	const overlaps = [...counts]
		.sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
		.map(([user_id, shared]) => ({ user_id, shared }))
	return {
		overlaps,
		titles,
		mine: new Map(mine.map((r) => [titleKey(r.media_type, Number(r.tmdb_id)), Number(r.score)])),
	}
}

async function compute(userId: string, viewer: Taste) {
	const start = performance.now()
	const { overlaps, titles, mine } = await sharedCounts(userId)
	const allIds = overlaps.map((r) => r.user_id)
	const { profiles: allowed, checked } = await eligible(userId, allIds)
	const ids = allIds.slice(0, checked)
	const more = checked < allIds.length
	const candidates = overlaps
		.filter((r) => allowed.has(r.user_id) && r.shared >= MATCH_MIN_SHARED)
		.map((r) => r.user_id)
	const tastes = await readStoredTastes(candidates)
	const unmatched = overlaps
		.filter((r) => allowed.has(r.user_id) && r.shared < MATCH_MIN_SHARED)
		.map((r) => r.user_id)
	const ready = candidates.flatMap((id, i) => {
		const taste = tastes[i]
		if (taste && taste.liked >= MIN_LIKED) return [{ id, vector: taste.vector }]
		unmatched.push(id)
		return []
	})
	const ranked: Ranked[] = []
	const excluded = ids.filter((id) => !allowed.has(id))
	if (!ready.length || !viewer.vector) return { ids, ranked, unmatched, excluded, more }

	// Only shared scores affect agreement. Of the rest, only 9+ scores can become picks.
	const wanted = ready.map((r) => r.id)
	const keys: string[] = []
	const args: (string | number)[] = [...wanted]
	for (const type of ["movie", "show"] as const) {
		if (!titles[type].length) continue
		keys.push(`(media_type = '${type}' AND tmdb_id = ANY(?))`)
		args.push(titles[type] as never)
	}
	const [rows, tables] = await Promise.all([
		query<{ user_id: string; media_type: MediaType; tmdb_id: number; score: number }>(
			`SELECT user_id,media_type,tmdb_id,score FROM doc.user_score WHERE user_id IN (${wanted.map(() => "?").join(",")}) AND score>0 AND (score >= 9 OR ${keys.join(" OR ")}) LIMIT 100001`,
			args,
		),
		rankTables(),
	])
	if (rows.length > 100000) throw Error("Similar taste candidate score limit exceeded")
	const scores = new Map(wanted.map((id) => [id, new Map<number, number>()]))
	for (const row of rows)
		scores.get(row.user_id)?.set(titleKey(row.media_type, Number(row.tmdb_id)), Number(row.score))
	for (const { id, vector } of ready) {
		const shared = []
		const favorites = []
		let totalGap = 0
		let shows = 0
		for (const [key, score] of scores.get(id)!) {
			const yours = mine.get(key)
			if (yours !== undefined) {
				shared.push({ key: String(key), yours, theirs: score })
				totalGap += Math.abs(yours - score)
				if (parseTitleKey(key).mediaType === "show") shows++
			} else if (score >= 9) favorites.push({ key, score })
		}
		if (shared.length < MATCH_MIN_SHARED) {
			if (shared.length) unmatched.push(id)
			continue
		}
		const match = pairMatch(
			viewer.vector,
			vector,
			shared.map((s) => [s.yours, s.theirs]),
			tables,
		)
		const pair = { ...match, gap: totalGap / shared.length }
		const twin = similarTier(pair) === "Taste twins"
		ranked.push({
			id,
			...pair,
			shows,
			both: bothLove(shared)
				.slice(0, 4)
				.map((s) => Number(s.key)),
			picks: favorites.sort((a, b) => b.score - a.score || a.key - b.key).slice(0, twin ? 4 : 1),
		})
	}
	console.info("Similar taste cold compute", {
		ms: Math.round(performance.now() - start),
		matches: ranked.length,
	})
	return { ids, ranked, unmatched, excluded, more }
}

async function ranking(userId: string) {
	const viewer = await loadMemberTaste(userId)
	if (!viewer.vector || viewer.liked < MIN_LIKED) return null
	const read = () =>
		cached({ ...SIMILAR_TASTE_CACHE, params: { userId }, target: () => compute(userId, viewer) })
	let result = await read()
	let { profiles } = await eligible(userId, result.ids)
	// An unblock, newly claimed handle, or newly cleared profile notice can add a match immediately.
	// If the cached pool was capped, replace members who have since become hidden.
	if (
		(result.more && profiles.size < CANDIDATE_LIMIT) ||
		result.excluded.some((id) => profiles.has(id))
	) {
		await resetSimilarTaste(userId)
		result = await read()
		profiles = (await eligible(userId, result.ids)).profiles
	}
	const matches = result.ranked
		.filter((row) => profiles.has(row.id))
		.map((row) => ({ ...row, handle: profiles.get(row.id)!.handle, tier: similarTier(row) }))
		.sort(compareRank)
	const unmatched = result.unmatched.filter((id) => profiles.has(id))
	return { profiles, matches, unmatched }
}

export async function similarTasteLinks(userId: string) {
	const data = await ranking(userId)
	return {
		starter: !data,
		matches: data?.matches.map(({ handle, shared, tier }) => ({ handle, shared, tier })) ?? [],
	}
}

export async function getSimilarTaste(
	userId: string,
	view: "taste" | "activity" | "find" = "taste",
) {
	const data = await ranking(userId)
	if (!data) return { starter: true, matches: [], faces: [], unmatched: 0 }
	const { profiles } = data
	const unmatched = view === "taste" ? data.unmatched : []
	const [out, incoming] = await Promise.all([followingIds(userId), followerIds(userId)])
	const matches =
		view === "activity"
			? data.matches
					.filter((m) => !out.has(m.id))
					.slice(0, 5)
					.map((m) => ({ ...m, both: [], picks: [] }))
			: view === "find"
				? data.matches.filter((m) => tiers.indexOf(m.tier) < 3).slice(0, 6)
				: data.matches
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
	const titles = await titleDisplays([
		...posters.values(),
		...matches.flatMap((m) => [...m.both, ...m.picks.map((p) => p.key)]),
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
			backdrop: info.backdrop,
			year: info.year,
			gw: info.gw,
			href: titlePath(mediaType, tmdbId, info.title),
		}
	}
	return {
		starter: false,
		unmatched: unmatched.length,
		faces: await Promise.all(unmatched.slice(0, 5).map(face)),
		matches: await Promise.all(
			matches.map(async ({ id, percent, shared, gap, shows, both, picks, tier }) => ({
				...(await face(id)),
				percent,
				shared,
				gap,
				shows,
				tier,
				state: followStateOf(out.has(id), incoming.has(id)),
				both: both.map(display).filter((t) => t !== null),
				picks: picks.flatMap(({ key, score }) => {
					const title = display(key)
					return title ? [{ ...title, score }] : []
				}),
			})),
		),
	}
}
export type SimilarTasteData = Awaited<ReturnType<typeof getSimilarTaste>>

/**
 * Taste twins for Discord's /twins, read fresh on every draw: the ranking re-checks blocks, opt-outs and who shares
 * Taste with members, and each twin's 9–10 favorites drop any the viewer has scored since the ranking was cached.
 * Twins left without a favorite are left out. One keyed score read and one keyed display read, however many twins.
 */
export async function tasteTwins(userId: string) {
	const data = await ranking(userId)
	if (!data) return { starter: true, twins: [] }
	const twins = data.matches.filter((m) => m.tier === "Taste twins" && m.picks.length)
	const keys = [...new Set(twins.flatMap((t) => t.picks.map((p) => p.key)))]
	const ids = [...new Set(keys.map((key) => parseTitleKey(key).tmdbId))]
	const scored = new Set<number>()
	if (ids.length) {
		const rows = await query<{ media_type: MediaType; tmdb_id: number }>(
			`SELECT media_type,tmdb_id FROM doc.user_score WHERE user_id=? AND tmdb_id IN (${ids.map(() => "?").join(",")}) AND score IS NOT NULL LIMIT ${ids.length * 2}`,
			[userId, ...ids],
		)
		for (const row of rows) scored.add(titleKey(row.media_type, Number(row.tmdb_id)))
	}
	const titles = await titleDisplays([
		...keys.filter((key) => !scored.has(key)),
		...twins.flatMap((t) => t.both),
	])
	const display = (key: number) => {
		const info = titles.get(key)
		if (!info) return null
		const { mediaType, tmdbId } = parseTitleKey(key)
		return {
			id: `${mediaType}:${tmdbId}`,
			name: info.title,
			year: info.year,
			poster: info.poster,
			backdrop: info.backdrop ?? null,
			gw: info.gw ?? null,
		}
	}
	return {
		starter: false,
		twins: twins.flatMap(({ handle, shared, tier, both, picks }) => {
			const open = picks.flatMap(({ key, score }) => {
				const title = scored.has(key) ? null : display(key)
				return title ? [{ ...title, score }] : []
			})
			return open.length
				? [
						{
							handle,
							shared,
							tier,
							both: both.flatMap((key) => display(key) ?? []),
							picks: open,
						},
					]
				: []
		}),
	}
}
export type TasteTwins = Awaited<ReturnType<typeof tasteTwins>>
