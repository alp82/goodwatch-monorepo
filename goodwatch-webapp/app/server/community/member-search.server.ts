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

// Two keyed pages at most. Handle search checks 3 settings instead of 5:
// 256 × (profile + 3 settings + 2 block directions) < the old 200 × 8 keys.
const PAGE_SIZE = 128
const HANDLE_CANDIDATES = 2 * PAGE_SIZE
// Lists also need the maker’s visibility. Keep the two pages below 1,600 keys
// even with a different maker for each card (224 × 7 = 1,568).
const LIST_CANDIDATES = 224

async function visibleProfiles(
	viewer: string | null,
	candidates: { user_id: string }[],
	purpose: "handles" | "lists",
) {
	const ids = [...new Set(candidates.map((p) => p.user_id))]
	const [blocks, { profiles, stored }] = await Promise.all([
		viewer
			? query<{ blocker_id: string; blocked_id: string }>(
					`SELECT blocker_id,blocked_id FROM doc.user_block
 WHERE (blocker_id = ? AND blocked_id = ANY(?)) OR (blocked_id = ? AND blocker_id = ANY(?))
 LIMIT ${ids.length * 2}`,
					[viewer, ids as never, viewer, ids as never],
				)
			: [],
		profilesOf(ids, purpose),
	])
	for (const b of blocks) profiles.delete(b.blocker_id === viewer ? b.blocked_id : b.blocker_id)
	for (const [id, p] of profiles)
		if (owesProfilesStrip(p.claimedAt, p.noticeSeen)) profiles.delete(id)
	return { profiles, stored }
}

async function shortlist<T extends { user_id: string }>(
	viewer: string | null,
	candidates: T[],
	purpose: "handles" | "lists",
	eligible: (candidate: T, profile: FollowedProfile) => boolean,
	limit = purpose === "handles" ? 6 : 8,
) {
	const selected: { candidate: T; userId: string; handle: string }[] = []
	const stored = new Map<string, Record<string, string>>()
	for (let i = 0; i < candidates.length && selected.length < limit; i += PAGE_SIZE) {
		const page = candidates.slice(i, i + PAGE_SIZE)
		const batch = await visibleProfiles(viewer, page, purpose)
		for (const candidate of page) {
			const userId = candidate.user_id
			const profile = batch.profiles.get(userId)
			if (!profile || !eligible(candidate, profile)) continue
			selected.push({ candidate, userId, handle: profile.handle })
			stored.set(userId, batch.stored.get(userId) ?? {})
			if (selected.length === limit) break
		}
	}
	return { selected, stored }
}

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
	const all = await handles()
	// The snapshot is already alphabetical. Only keep a bounded prefix and substring shortlist.
	const prefix: Handle[] = []
	const contains: Handle[] = []
	for (const row of all) {
		if (row.handle.startsWith(q)) prefix.push(row)
		else if (contains.length < HANDLE_CANDIDATES && row.handle.includes(q)) contains.push(row)
		if (prefix.length === HANDLE_CANDIDATES) break
	}
	const hits = prefix.concat(contains).slice(0, HANDLE_CANDIDATES)
	const { selected: people, stored } = await shortlist(
		viewer,
		hits,
		"handles",
		(hit, profile) => hit.handle === profile.handle,
	)
	if (!people.length) return []
	const others = people.map((p) => p.userId).filter((id) => id !== viewer)
	const [out, incoming, faces, matches] = await Promise.all([
		viewer ? followEdges(viewer, others, true) : null,
		viewer ? followEdges(viewer, others, false) : null,
		facesOf(people, stored),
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

const PUBLIC_LIST = "visibility = 'public' AND deleted_at IS NULL AND collection_metadata IS NULL"

export async function memberLists(viewer: string | null) {
	// Serve the common case in one list read. Only page past a full, filtered batch.
	const fields = "id,user_id,title,items,design,theme,created_at"
	const first = await query<Card>(
		`SELECT ${fields} FROM doc.user_list WHERE ${PUBLIC_LIST} ORDER BY created_at DESC, id LIMIT ${PAGE_SIZE}`,
		[],
	)
	const eligible = (_: Pick<Card, "user_id">, p: FollowedProfile) => sharesLists(p, viewer)
	const { selected, stored } = await shortlist(viewer, first, "lists", eligible)
	if (first.length === PAGE_SIZE && selected.length < 8) {
		const last = first[PAGE_SIZE - 1]
		// Read only keys on the second page so even the fallback loads at most 136 full cards.
		const more = await query<Pick<Card, "id" | "user_id">>(
			`SELECT id,user_id FROM doc.user_list WHERE ${PUBLIC_LIST} AND (created_at < ? OR (created_at = ? AND id > ?)) ORDER BY created_at DESC, id LIMIT ${LIST_CANDIDATES - PAGE_SIZE}`,
			[last.created_at, last.created_at, last.id],
		)
		const next = await shortlist(viewer, more, "lists", eligible, 8 - selected.length)
		if (next.selected.length) {
			const cards = await query<Card>(
				`SELECT ${fields} FROM doc.user_list WHERE id = ANY(?) AND ${PUBLIC_LIST} LIMIT 8`,
				[next.selected.map((h) => h.candidate.id) as never],
			)
			for (const hit of next.selected) {
				const card = cards.find((c) => c.id === hit.candidate.id && c.user_id === hit.userId)
				if (!card) continue
				selected.push({ ...hit, candidate: card })
				stored.set(hit.userId, next.stored.get(hit.userId) ?? {})
			}
		}
	}
	if (!selected.length) return []
	const [faces, titles] = await Promise.all([
		facesOf(selected, stored),
		resolveCardTitles(selected.flatMap(({ candidate: card }) => card.items)),
	])
	const byKey = new Map(titles.map((t) => [t.key, t]))
	return selected.map(({ userId, handle, candidate: card }) => ({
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
