import { type FollowState, followStateOf } from "~/domain/community"
import { canSee, owesProfilesStrip, parseVisibility, type ProfileShell } from "~/domain/profile"
import type { FollowedProfile } from "~/domain/title-follows"
import { entryKey, resolveCardTitles, type ListEntry } from "~/server/share-lists/titles.server"
import { MIN_LIKED } from "~/domain/taste-rules"
import { readStoredTastes } from "~/server/taste/member.server"
import { pairMatch } from "~/server/taste/member-match-formula"
import { rankTables } from "~/server/taste/member-match.server"
import { cardDate, isThemeKey } from "~/ui/share-card/model"
import { query } from "~/utils/crate"
import { normalizeHandle } from "~/utils/handles"
import { hiddenFrom } from "./block.server"
import { profilesOf } from "./followed-profiles.server"
import { facesOf } from "./title-follows.server"

type Handle = { user_id: string; handle: string }
let snapshot: { at: number; rows: Promise<Handle[]> } | undefined

// Cache only candidate handles. Re-read the live profile and notice before returning a hit.
function handles() {
	if (!snapshot || Date.now() - snapshot.at >= 300_000) {
		const rows = query<Handle>(
			"SELECT user_id, handle FROM doc.user_profile WHERE handle IS NOT NULL AND deleted_at IS NULL ORDER BY handle LIMIT 100000",
			[],
		)
		snapshot = { at: Date.now(), rows }
		rows.catch(() => {
			if (snapshot?.rows === rows) snapshot = undefined
		})
	}
	return snapshot.rows
}

const visible = (profile: FollowedProfile | undefined): profile is FollowedProfile =>
	!!profile && !owesProfilesStrip(profile.claimedAt, profile.noticeSeen)

export interface MemberResult {
	handle: string
	avatar: ProfileShell["avatar"] | null
	self?: boolean
	state?: FollowState
	match?: { percent: number; shared: number } | null
}

// Typeahead must never rebuild a taste or load a full library per hit.
async function searchMatches(viewer: string, others: string[]) {
	const matches = new Map<string, ReturnType<typeof pairMatch>>()
	if (!others.length) return matches
	const [mine, ...theirs] = await readStoredTastes([viewer, ...others])
	if (!mine || mine.liked < MIN_LIKED) return matches
	const vectors = new Map<string, Float32Array>()
	theirs.forEach((taste, i) => {
		if (taste && taste.liked >= MIN_LIKED) vectors.set(others[i], taste.vector)
	})
	if (!vectors.size) return matches
	const ids = [viewer, ...vectors.keys()]
	const rows = await query<{ user_id: string; media_type: string; tmdb_id: number; score: number }>(
		"SELECT user_id,media_type,tmdb_id,score FROM doc.user_score WHERE user_id = ANY(?) AND score > 0 LIMIT 20001",
		[ids as never],
	)
	// Never display counts based on a truncated batch.
	if (rows.length > 20000) return matches
	const scores = new Map(ids.map((id) => [id, new Map<string, number>()]))
	for (const row of rows)
		scores.get(row.user_id)?.set(`${row.media_type}-${row.tmdb_id}`, Number(row.score))
	const tables = await rankTables()
	const own = scores.get(viewer)!
	for (const [id, vector] of vectors) {
		const shared: [number, number][] = []
		for (const [key, score] of scores.get(id)!) {
			const other = own.get(key)
			if (other !== undefined) shared.push([other, score])
		}
		matches.set(id, pairMatch(mine.vector, vector, shared, tables))
	}
	return matches
}

async function followEdges(viewer: string, ids: string[], outgoing: boolean) {
	if (!ids.length) return new Set<string>()
	const rows = await query<{ id: string }>(
		outgoing
			? `SELECT followee_id AS id FROM doc.user_follow WHERE follower_id = ? AND followee_id = ANY(?) LIMIT ${ids.length}`
			: `SELECT follower_id AS id FROM doc.user_follow WHERE followee_id = ? AND follower_id = ANY(?) LIMIT ${ids.length}`,
		[viewer, ids as never],
	)
	return new Set(rows.map((row) => row.id))
}

export async function searchMembers(viewer: string | null, raw: string): Promise<MemberResult[]> {
	const q = normalizeHandle(raw)
	if (!q) return []
	const [all, hidden] = await Promise.all([
		handles(),
		viewer ? hiddenFrom(viewer) : new Set<string>(),
	])
	const hits = all.filter((p) => !hidden.has(p.user_id) && p.handle.includes(q))
	hits.sort(
		(a, b) =>
			Number(b.handle.startsWith(q)) - Number(a.handle.startsWith(q)) ||
			a.handle.localeCompare(b.handle),
	)
	const people: { userId: string; handle: string }[] = []
	const settings = new Map<string, Record<string, string>>()
	for (let i = 0; i < hits.length && people.length < 6; i += 50) {
		const batch = hits.slice(i, i + 50)
		const { profiles, stored } = await profilesOf(batch.map((p) => p.user_id))
		for (const { user_id: userId, handle } of batch) {
			const p = profiles.get(userId)
			if (!visible(p) || p.handle !== handle) continue
			people.push({ userId, handle })
			settings.set(userId, stored.get(userId) ?? {})
			if (people.length === 6) break
		}
	}
	if (!people.length) return []
	const others = people.map((p) => p.userId).filter((id) => id !== viewer)
	const [out, incoming, faces, matches] = await Promise.all([
		viewer ? followEdges(viewer, others, true) : null,
		viewer ? followEdges(viewer, others, false) : null,
		facesOf(people, settings),
		viewer
			? searchMatches(viewer, others).catch((error) => {
					console.error("[community] Member matches unavailable", error)
					return null
				})
			: null,
	])
	return people.map(({ userId, handle }) => {
		const person = { handle, avatar: faces.get(userId) ?? null }
		if (!viewer || userId === viewer) return { ...person, self: userId === viewer }
		return {
			...person,
			state: followStateOf(!!out?.has(userId), !!incoming?.has(userId)),
			match: matches?.get(userId) ?? null,
		}
	})
}

type Card = {
	id: string
	user_id: string
	title: string
	items: ListEntry[]
	design: string
	theme: string
	created_at: Date
}
function sharesLists(profile: FollowedProfile, viewer: string | null) {
	try {
		return canSee(
			parseVisibility(profile.visibility === undefined ? {} : JSON.parse(profile.visibility)),
			"lists",
			viewer ? "member" : "guest",
		)
	} catch {
		return false
	}
}

export async function memberLists(viewer: string | null) {
	const hidden = viewer ? await hiddenFrom(viewer) : new Set<string>()
	const selected: { card: Card; userId: string; handle: string }[] = []
	const settings = new Map<string, Record<string, string>>()
	// Page past hidden makers before applying the display limit.
	for (let offset = 0; selected.length < 8; offset += 50) {
		const cards = await query<Card>(
			`SELECT id,user_id,title,items,design,theme,created_at FROM doc.user_list
 WHERE visibility = 'public' AND deleted_at IS NULL AND collection_metadata IS NULL
 ORDER BY created_at DESC, id LIMIT 50 OFFSET ?`,
			[offset],
		)
		const ids = [...new Set(cards.map((c) => c.user_id))].filter((id) => !hidden.has(id))
		if (ids.length) {
			const { profiles, stored } = await profilesOf(ids)
			for (const card of cards) {
				const userId = card.user_id
				const p = profiles.get(userId)
				if (hidden.has(userId) || !visible(p) || !sharesLists(p, viewer)) continue
				selected.push({ card, userId, handle: p.handle })
				settings.set(userId, stored.get(userId) ?? {})
				if (selected.length === 8) break
			}
		}
		if (cards.length < 50) break
	}
	const [faces, titles] = await Promise.all([
		facesOf(selected, settings),
		resolveCardTitles(selected.flatMap(({ card }) => card.items)),
	])
	const byKey = new Map(titles.map((t) => [t.key, t]))
	return selected.map(({ userId, handle, card }) => ({
		handle,
		avatar: faces.get(userId) ?? null,
		list: {
			id: card.id,
			title: card.title,
			design: card.design,
			theme: isThemeKey(card.theme) ? card.theme : ("ember" as const),
			items: card.items.map((e) => byKey.get(entryKey(e))).filter((t) => t !== undefined),
			date: cardDate(new Date(card.created_at)),
		},
	}))
}
export type MemberLists = Awaited<ReturnType<typeof memberLists>>
