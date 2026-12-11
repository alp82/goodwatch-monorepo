// Viewer-independent share-list reads. Store writes invalidate the combined view after refreshing Crate.
import { resetHeaderLibrary } from "~/server/profile/header-cache.server"
import { clearProfileSummaries } from "~/server/profile/summary-cache.server"
import { hotCards } from "~/server/og-image/hot-cards.server"
import { forgetStoredCard } from "~/server/og-image/store.server"
import { resetPageCache } from "~/server/page-cache.server"
import { type CardTitle, type ThemeKey, isThemeKey } from "~/ui/share-card/model"
import { cached, declareResettableCache, getRedisCluster, resetCacheConfirmed } from "~/utils/cache"
import { query } from "~/utils/crate"
import { handleProblem, normalizeHandle } from "~/utils/handles"
import type { Profile, ShareList, Visibility } from "./store.server"
import { type ListEntry, resolveCardTitles } from "./titles.server"

const select = <T extends {}>(sql: string, params: unknown[]) =>
	query<T>(sql, params as (string | number | Date)[])

export type ListRow = {
	collection_metadata?: string | null
	id: string
	user_id: string
	title: string
	prompt_id: string | null
	design: string
	theme: string
	items: ListEntry[]
	visibility: Visibility
	remixed_from: string | null
	content_hash: string
	created_at: number
	updated_at: number
}
/** Retry only an unmigrated collection column; unrelated database failures still surface. */
export async function readListRows<T extends {}>(sql: string, params: unknown[]): Promise<T[]> {
	try {
		return await select<T>(sql, params)
	} catch (error) {
		if (
			!(error instanceof Error) ||
			(error as Error & { code?: number }).code !== 4043 ||
			!error.message.includes("collection_metadata")
		)
			throw error
		return select<T>(sql.replace(/\bcollection_metadata\b/g, "NULL"), params)
	}
}
export const LIST_BASE_COLUMNS =
	"id, user_id, title, prompt_id, design, theme, items, visibility, remixed_from, content_hash, created_at, updated_at"
export const LIST_COLUMNS =
	"id, user_id, title, prompt_id, design, theme, items, visibility, remixed_from, content_hash, created_at, updated_at, collection_metadata"

/** A bounded list index row; full contents/notes are read only by ID. */
export interface ListOverview extends Omit<ShareList, "collection"> {
	itemCount: number
	isCollection: boolean
}
type OverviewRow = ListRow & { item_count: number; is_collection: boolean }
export const LIST_OVERVIEW_COLUMNS =
	LIST_BASE_COLUMNS.replace(
		"items,",
		"array_slice(items, 1, 5) AS items, coalesce(array_length(items, 1), 0) AS item_count,",
	) + ", collection_metadata IS NOT NULL AS is_collection"
export function listOverviewFromRow(row: OverviewRow): ListOverview {
	const { collection, ...list } = fromRow({
		...row,
		collection_metadata: undefined,
	})
	return {
		...list,
		itemCount: Number(row.item_count ?? row.items?.length ?? 0),
		isCollection: !!row.is_collection,
	}
}
export async function getListOverview(id: string): Promise<ListOverview | null> {
	if (!/^[0-9A-Za-z]{10}$/.test(id)) return null
	const [row] = await readListRows<OverviewRow>(
		`SELECT ${LIST_OVERVIEW_COLUMNS} FROM doc.user_list WHERE id = ? AND deleted_at IS NULL`,
		[id],
	)
	return row ? listOverviewFromRow(row) : null
}

export const fromRow = (r: ListRow): ShareList => ({
	...(r.collection_metadata ? { collection: JSON.parse(r.collection_metadata) } : {}),
	id: r.id,
	userId: r.user_id,
	title: r.title,
	promptId: r.prompt_id,
	design: r.design,
	theme: (isThemeKey(r.theme) ? r.theme : "ember") as ThemeKey,
	items: (r.items ?? []).map((i) => ({
		media_type: i.media_type,
		tmdb_id: Number(i.tmdb_id),
	})),
	visibility: r.visibility,
	remixedFrom: r.remixed_from,
	contentHash: r.content_hash,
	createdAt: new Date(r.created_at).toISOString(),
	updatedAt: new Date(r.updated_at).toISOString(),
})

export async function getList(id: string): Promise<ShareList | null> {
	if (!/^[0-9A-Za-z]{10}$/.test(id)) return null
	const [row] = await readListRows<ListRow>(
		`SELECT ${LIST_COLUMNS} FROM doc.user_list WHERE id = ? AND deleted_at IS NULL`,
		[id],
	)
	return row ? fromRow(row) : null
}

export async function getProfileByUserId(userId: string): Promise<Profile | null> {
	const [row] = await select<{ user_id: string; handle: string }>(
		"SELECT user_id, handle FROM doc.user_profile WHERE user_id = ? AND deleted_at IS NULL",
		[userId],
	)
	return row ? { userId: row.user_id, handle: row.handle } : null
}

export interface ListView {
	list: ShareList
	owner: Profile
	titles: CardTitle[]
}

type ViewResult =
	| { found: true; list: ShareList; owner: Profile; titles: CardTitle[] }
	| { found: false }
const VIEW_CACHE = {
	name: "share-list-view-v1",
	ttlMinutes: 10 / 60,
	staleMinutes: 10 / 60,
} as const
declareResettableCache(VIEW_CACHE)
const PROFILE_CACHE = {
	name: "share-profile-by-user-v1",
	ttlMinutes: 5,
	staleMinutes: 0,
} as const
const PROFILE_PAGE_CACHE = {
	name: "share-profile-page-v1",
	ttlMinutes: 10 / 60,
	staleMinutes: 10 / 60,
} as const
declareResettableCache(PROFILE_CACHE)
declareResettableCache(PROFILE_PAGE_CACHE)
const PROFILE_SUMMARY_CACHE = {
	...PROFILE_PAGE_CACHE,
	name: "share-profile-summary-v2",
} as const
declareResettableCache(PROFILE_SUMMARY_CACHE)

type ProfileResult = { found: true; profile: Profile } | { found: false }
type ProfilePage = {
	profile: Profile
	lists: ListOverview[]
	titles: CardTitle[]
}
type ProfilePageResult = ({ found: true } & ProfilePage) | { found: false }

export async function getCachedProfileByUserId(userId: string): Promise<Profile | null> {
	const result = await cached({
		...PROFILE_CACHE,
		params: { userId },
		target: async (): Promise<ProfileResult> => {
			const profile = await getProfileByUserId(userId)
			return profile ? { found: true, profile } : { found: false }
		},
	})
	return result.found ? result.profile : null
}

export async function getProfileByHandle(handle: string): Promise<Profile | null> {
	const normalized = normalizeHandle(handle)
	if (handleProblem(normalized)) return null
	const [row] = await select<{
		user_id: string
		handle: string
		created_at: number | string | null
	}>(
		"SELECT user_id, handle, created_at FROM doc.user_profile WHERE handle = ? AND deleted_at IS NULL",
		[normalized],
	)
	return row
		? {
				userId: row.user_id,
				handle: row.handle,
				claimedAt: row.created_at == null ? null : new Date(row.created_at).toISOString(),
			}
		: null
}

export async function publicListsByUser(userId: string): Promise<ListOverview[]> {
	const rows = await readListRows<OverviewRow>(
		`SELECT ${LIST_OVERVIEW_COLUMNS} FROM doc.user_list WHERE user_id = ? AND visibility = 'public' AND deleted_at IS NULL ORDER BY created_at DESC LIMIT 200`,
		[userId],
	)
	return rows.map(listOverviewFromRow)
}

/** Only identity and the bounded public list count appear in the header. */
export async function getProfileSummary(
	rawHandle: string,
): Promise<{ profile: Profile; publicListCount: number } | null> {
	const handle = normalizeHandle(rawHandle)
	if (handleProblem(handle)) return null
	const result = await cached({
		...PROFILE_SUMMARY_CACHE,
		params: { handle },
		target: async (): Promise<
			{ found: true; profile: Profile; publicListCount: number } | { found: false }
		> => {
			const profile = await getProfileByHandle(handle)
			if (!profile) return { found: false }
			const lists = await select<{ id: string }>(
				"SELECT id FROM doc.user_list WHERE user_id = ? AND visibility = 'public' AND deleted_at IS NULL LIMIT 200",
				[profile.userId],
			)
			return { found: true, profile, publicListCount: lists.length }
		},
	})
	return result.found ? { profile: result.profile, publicListCount: result.publicListCount } : null
}

/** List cards resolve their catalog titles only when a caller renders the cards. */
export async function getProfilePage(rawHandle: string): Promise<ProfilePage | null> {
	const handle = normalizeHandle(rawHandle)
	if (handleProblem(handle)) return null
	const result = await cached({
		...PROFILE_PAGE_CACHE,
		params: { handle },
		target: async (): Promise<ProfilePageResult> => {
			const profile = await getProfileByHandle(handle)
			if (!profile) return { found: false }
			const lists = await publicListsByUser(profile.userId)
			const titles = await resolveCardTitles(lists.flatMap((list) => list.items))
			return { found: true, profile, lists, titles }
		},
	})
	return result.found
		? { profile: result.profile, lists: result.lists, titles: result.titles }
		: null
}

export async function resetProfileViews(userId: string): Promise<void> {
	try {
		await Promise.all([clearProfileSummaries(userId), resetHeaderLibrary(userId)])
	} catch (error) {
		console.error("Clearing retained profile summaries failed:", error)
	}
	let handle: string | undefined
	try {
		const [row] = await select<{ handle: string }>(
			"SELECT handle FROM doc.user_profile WHERE user_id = ?",
			[userId],
		)
		handle = row?.handle
	} catch (error) {
		console.error("Looking up profile for cache reset failed:", error)
	}
	await resetCacheConfirmed({ name: PROFILE_CACHE.name, params: { userId } })
	if (handle) {
		const profilePath = `/u/${normalizeHandle(handle)}`
		const matchesProfile = (path: string) => path.toLowerCase().replace(/\/$/, "") === profilePath
		resetPageCache(matchesProfile)
		await resetCacheConfirmed({
			name: PROFILE_PAGE_CACHE.name,
			params: { handle: normalizeHandle(handle) },
		})
		await resetCacheConfirmed({
			name: PROFILE_SUMMARY_CACHE.name,
			params: { handle: normalizeHandle(handle) },
		})
		// Drop pages rendered while the old data was still readable.
		resetPageCache(matchesProfile)
	}
}

async function readListView(id: string): Promise<ViewResult> {
	const list = await getList(id)
	if (!list || list.visibility === "private" || list.collection) return { found: false }
	const [owner, titles] = await Promise.all([
		getProfileByUserId(list.userId),
		resolveCardTitles(list.items),
	])
	return owner ? { found: true, list, owner, titles } : { found: false }
}

export async function resetListView(id: string): Promise<void> {
	// The stored page of this list, in this process (see docs/page-cache.md for other processes).
	resetPageCache((path) => path.endsWith(`/lists/${id}`))
	hotCards.forget((path) => path.startsWith(`/og/lists/${id}/`))
	await resetCacheConfirmed({ name: VIEW_CACHE.name, params: { id } })
	// Drop pages rendered while the old data was still readable, even if the reset was unconfirmed.
	resetPageCache((path) => path.endsWith(`/lists/${id}`))
	hotCards.forget((path) => path.startsWith(`/og/lists/${id}/`))
	try {
		const [row] = await select<{ user_id: string }>(
			"SELECT user_id FROM doc.user_list WHERE id = ?",
			[id],
		)
		if (row) {
			await resetProfileViews(row.user_id)
			// The profile's Lists card shows list titles and posters: a list made private or deleted must leave it.
			// The handle comes from Crate: the profile cache was just reset and must stay empty.
			const handle = (await getProfileByUserId(row.user_id))?.handle
			if (handle) await forgetStoredCard(getRedisCluster(), `/u/${handle}/lists`)
		}
	} catch (error) {
		console.error("Looking up list owner for cache reset failed:", error)
	}
}

export async function getListView(id: string): Promise<ListView | null> {
	if (!/^[0-9A-Za-z]{10}$/.test(id)) return null
	// No viewer, country or language affects this value today. Future localized titles must
	// add country and language to the key (owner decision in map 237).
	// The 10 + 10 second lifetime bounds staleness when a reset is lost. Confirmed resets
	// make subsequent reads fresh immediately in every process. See docs/page-cache.md.
	const result = await cached({
		...VIEW_CACHE,
		params: { id },
		target: () => readListView(id),
	})
	return result.found ? { list: result.list, owner: result.owner, titles: result.titles } : null
}
