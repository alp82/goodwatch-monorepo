// Which share lists hold a title, for the title page's "In members' share lists" (Talk spec section 9).
//
// Every user_list read is by id or by member, so this keeps an in-process index from title key to lists over all
// live public share cards (five titles; AI-app collections with collection_metadata are left out), with each maker's
// handle, picture and Who sees what. It's rebuilt every 10 minutes (a read past that answers from the kept index and
// rebuilds behind it) and dropped on a list or profile write in this process (view.server.ts resets), so the next
// read rebuilds. Past about 10,000 public lists, move to a user_list_item table written with the list.
//
// Per reader: a guest sees makers whose Lists part is shown to everyone; a signed-in reader also sees Lists shown to
// members, their own lists, and nobody in `hiddenFrom(reader)`. A guest's set is public data, so it renders in the
// shared page cache's HTML; a member's page is never stored in a shared cache (docs/cache-identity.md).
import { canSee, parseVisibility, type ProfileVisibility } from "~/domain/profile"
import {
	type GroupableList,
	type TitleShareLists,
	groupShareLists,
} from "~/domain/title-share-lists"
import { hiddenFrom } from "~/server/community/block.server"
import { resetPageCache } from "~/server/page-cache.server"
import { type ResolvedAvatar, resolveAvatar } from "~/server/profile/avatar-choice.server"
import { LIST_SIZE, type MediaType, titleKey } from "~/ui/share-card/model"
import { query } from "~/utils/crate"

export { normalizeListTitle, shareListsSummary } from "~/domain/title-share-lists"

const REBUILD_MS = 10 * 60_000
/** Far above today's lists; the index moves to a table long before this. */
const MAX_LISTS = 20_000

interface IndexedList {
	id: string
	userId: string
	title: string
	createdAt: number
	keys: string[]
}
interface Maker {
	handle: string
	avatar: ResolvedAvatar
	visibility: ProfileVisibility
}
export interface TitleIndex {
	/** Title key ("movie:603") to the lists holding it and its place there. */
	byTitle: Map<string, { list: IndexedList; rank: number }[]>
	makers: Map<string, Maker>
}

type ListRow = {
	id: string
	user_id: string
	title: string
	items: { media_type: MediaType; tmdb_id: number }[] | null
	created_at: number
}

async function readMakers(ids: string[]): Promise<Map<string, Maker>> {
	// Loaded on use: the settings module pulls in the link-preview cards, and the list store imports this module.
	const { getProfileSettings } = await import("~/server/profile/settings.server")
	const makers = new Map<string, Maker>()
	for (let i = 0; i < ids.length; i += 500) {
		const batch = ids.slice(i, i + 500)
		const profiles = await query<{ user_id: string; handle: string }>(
			`SELECT user_id, handle FROM doc.user_profile WHERE deleted_at IS NULL AND user_id IN (${batch.map(() => "?")}) LIMIT 500`,
			batch,
		)
		await Promise.all(
			profiles.map(async ({ user_id, handle }) => {
				const settings = await getProfileSettings(user_id)
				makers.set(user_id, {
					handle,
					avatar: await resolveAvatar(user_id, handle, settings.avatar, settings.providerPhoto),
					visibility: parseVisibility(settings.visibility),
				})
			}),
		)
	}
	return makers
}

async function readTitleIndex(): Promise<TitleIndex> {
	const rows = await query<ListRow>(
		`SELECT id, user_id, title, items, created_at FROM doc.user_list
		 WHERE visibility = 'public' AND deleted_at IS NULL AND collection_metadata IS NULL LIMIT ${MAX_LISTS}`,
		[],
	)
	const byTitle: TitleIndex["byTitle"] = new Map()
	const userIds = new Set<string>()
	for (const row of rows) {
		const items = row.items ?? []
		if (items.length !== LIST_SIZE) continue
		const list: IndexedList = {
			id: row.id,
			userId: row.user_id,
			title: row.title,
			createdAt: Number(row.created_at),
			keys: items.map((item) => titleKey(item.media_type, Number(item.tmdb_id))),
		}
		userIds.add(list.userId)
		list.keys.forEach((key, i) => {
			const held = byTitle.get(key) ?? []
			held.push({ list, rank: i + 1 })
			byTitle.set(key, held)
		})
	}
	return { byTitle, makers: await readMakers([...userIds]) }
}

let kept: { at: number; index: TitleIndex } | null = null
let building: Promise<TitleIndex> | null = null
/** Bumped by a reset, so a build that started before it isn't kept. */
let generation = 0

function rebuild(): Promise<TitleIndex> {
	if (building) return building
	const started = generation
	const work = readTitleIndex()
		.then((index) => {
			if (started === generation) kept = { at: Date.now(), index }
			return index
		})
		.finally(() => {
			if (building === work) building = null
		})
	building = work
	return work
}

async function titleIndex(): Promise<TitleIndex> {
	if (kept && Date.now() - kept.at < REBUILD_MS) return kept.index
	const work = rebuild()
	if (!kept) return work
	work.catch((error) => console.error("Rebuilding the share-list title index failed:", error))
	return kept.index
}

/**
 * Drops the index after a list or profile write, so the next read rebuilds it. This process's stored pages of the
 * titles the changed list (or member's lists) held go too: a list made private or deleted leaves their guest HTML.
 */
export function resetTitleIndex(
	changed: { listId?: string; userId?: string } = {},
	/** Title keys the changed list holds, read from the list itself (forgetListTitles). */
	titles: readonly string[] = [],
): string[] {
	const old = kept?.index
	dropTitleIndex()
	const prefixes = new Set(titles.map((key) => `/${key.replace(":", "/")}`))
	if (old && (changed.listId || changed.userId))
		for (const [key, held] of old.byTitle)
			if (held.some(({ list }) => list.id === changed.listId || list.userId === changed.userId))
				prefixes.add(`/${key.replace(":", "/")}`)
	if (!prefixes.size) return []
	resetPageCache((path) =>
		[...prefixes].some(
			(prefix) =>
				path === prefix || (path.startsWith(prefix) && /^[-/?]/.test(path.slice(prefix.length))),
		),
	)
	return [...prefixes]
}

/** Drops this process's index only; the next read rebuilds it. Other processes call it on the reset signal. */
export function dropTitleIndex() {
	generation++
	kept = null
	building = null
}

/**
 * After a list write (made private, deleted, edited): the index and the stored pages of the list's titles go here
 * at once and in every other process within seconds (the correction-reset signal, which they poll). The titles come
 * from the list's own row, so this never depends on what this process happened to keep.
 */
export async function forgetListTitles(listId: string) {
	const rows = await query<Pick<ListRow, "items">>(
		"SELECT items FROM doc.user_list WHERE id = ? LIMIT 1",
		[listId],
	).catch(() => [])
	const titles = (rows[0]?.items ?? []).map((item) =>
		titleKey(item.media_type, Number(item.tmdb_id)),
	)
	const paths = resetTitleIndex({ listId }, titles)
	try {
		const { announceCorrectionReset } = await import("~/server/feedback/cache-revision.server")
		await announceCorrectionReset({ paths, shareLists: true })
	} catch (error) {
		console.warn(
			"Announcing a share-list change failed:",
			error instanceof Error ? error.message : error,
		)
	}
}

/** The lists `index` holds for `key` that the reader may see, grouped; null when none. */
export function listsForTitle(
	index: TitleIndex,
	key: string,
	reader: { id: string | null; hidden: ReadonlySet<string> },
): TitleShareLists | null {
	const shown: GroupableList[] = []
	for (const { list, rank } of index.byTitle.get(key) ?? []) {
		const maker = index.makers.get(list.userId)
		if (!maker || reader.hidden.has(list.userId)) continue
		const viewer = list.userId === reader.id ? "owner" : reader.id ? "member" : "guest"
		if (!canSee(maker.visibility, "lists", viewer)) continue
		shown.push({
			id: list.id,
			handle: maker.handle,
			avatar: maker.avatar,
			title: list.title,
			rank,
			createdAt: list.createdAt,
		})
	}
	return groupShareLists(shown)
}

/** The share lists holding a title that `readerId` (null for a guest) may see; null when none. */
export async function titleShareLists(
	mediaType: MediaType,
	tmdbId: number,
	readerId: string | null,
): Promise<TitleShareLists | null> {
	const [index, hidden] = await Promise.all([
		titleIndex(),
		readerId ? hiddenFrom(readerId) : new Set<string>(),
	])
	return listsForTitle(index, titleKey(mediaType, tmdbId), { id: readerId, hidden })
}

/**
 * titleShareLists within the page's budget, counted from `since`. "late" past it or on a failure: the page goes
 * without the section and no cache may keep it.
 */
export async function titleShareListsWithin(
	work: Promise<TitleShareLists | null>,
	since: number,
	budgetMs: number,
): Promise<TitleShareLists | null | "late"> {
	let timer: ReturnType<typeof setTimeout> | undefined
	const late = new Promise<"late">((resolve) => {
		timer = setTimeout(() => resolve("late"), Math.max(0, since + budgetMs - Date.now()))
	})
	try {
		return await Promise.race([
			work.catch((error) => {
				console.error("Share lists for the title page failed:", error)
				return "late" as const
			}),
			late,
		])
	} finally {
		clearTimeout(timer)
	}
}
