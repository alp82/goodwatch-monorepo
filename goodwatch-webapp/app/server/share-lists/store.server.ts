import { schedule } from "../badges/record.server.ts"
import { captureProductEvent } from "~/telemetry/product-analytics.server"
import { listBecamePublic, listEvent } from "~/domain/activity"
import { recordEvent } from "~/server/community/activity-store.server"
// Share lists and public profiles in Crate (doc.user_list, doc.user_profile, doc.user_handle).
// Every write validates its input and checks ownership; reads right after a write refresh the table first,
// because Crate makes writes visible to reads about once a second.
// Deletes are soft: rows get deleted_at, and every read filters them out.
// A handle is chosen once and never changes. The list card and link preview print it, so nobody signs as someone else.
// The signature and display_name columns are no longer read or written.
import { createHash, randomBytes } from "node:crypto"
import {
	entryKey,
	type ListEntry,
	parseTitleKey,
	resolveCardTitles,
} from "~/server/share-lists/titles.server"
import { forgetListTitles, resetTitleIndex } from "~/server/share-lists/title-index.server"
import { isDesignKey } from "~/ui/share-card/designs"
import {
	isPromptId,
	isThemeKey,
	LIST_SIZE,
	type ThemeKey,
	TITLE_MAX_LENGTH,
} from "~/ui/share-card/model"
import { execute, query } from "~/utils/crate"
import { HANDLE_MAX, handleFromText, handleProblem, normalizeHandle } from "~/utils/handles"

import {
	LIST_COLUMNS,
	LIST_BASE_COLUMNS,
	LIST_OVERVIEW_COLUMNS,
	type ListOverview,
	listOverviewFromRow,
	readListRows,
	type ListRow,
	fromRow,
	getList,
	getProfileByUserId,
	resetListView,
	resetProfileViews,
} from "./view.server"

export {
	type ListView,
	getList,
	getListView,
	getProfileByUserId,
	resetListView,
} from "./view.server"
export { HANDLE_MAX, HANDLE_MIN, handleProblem, normalizeHandle } from "~/utils/handles"

export type Visibility = "public" | "unlisted" | "private"
export interface ListCollection {
	entryNotes?: string[]
	importedBy?: { importId: string; item: number }
	description: string
	notes?: Record<string, string>
}

export interface ShareList {
	collection?: ListCollection
	id: string
	userId: string
	title: string
	promptId: string | null
	design: string
	theme: ThemeKey
	items: ListEntry[]
	visibility: Visibility
	remixedFrom: string | null
	contentHash: string
	createdAt: string
	updatedAt: string
}

export interface ShareListInput {
	collection?: ListCollection
	title: string
	promptId: string | null
	design: string
	theme: string
	items: string[] // title keys, like "movie:603", in rank order
	visibility?: Visibility
	remixedFrom?: string | null
}

export interface Profile {
	userId: string
	handle: string
	/** ISO time the handle was claimed; read with the profile by handle, absent elsewhere. */
	claimedAt?: string | null
}

/** A rejected request, with the HTTP status to answer. */
export class ShareListError extends Error {
	constructor(
		readonly status: 400 | 403 | 404 | 409,
		message: string,
		/** A machine-readable reason the client can act on, such as sending the person to the handle step. */
		readonly code?: "handle_required",
	) {
		super(message)
	}
}

/** Lists are published under the owner's handle, so every write that shares one needs a claimed handle first. */
async function requireHandle(userId: string) {
	if (!(await getProfileByUserId(userId)))
		throw new ShareListError(403, "Choose your handle before you share lists.", "handle_required")
}

// Crate's client types its parameters narrowly; list items are objects.
const run = (sql: string, params: unknown[]) => execute(sql, params as (string | number | Date)[])
const select = <T extends {}>(sql: string, params: unknown[]) =>
	query<T>(sql, params as (string | number | Date)[])

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
export function newListId(length = 10) {
	let id = ""
	while (id.length < length) {
		for (const byte of randomBytes(length * 2)) {
			// 248 is the largest multiple of 62 below 256, so every character is equally likely.
			if (byte < 248 && id.length < length) id += BASE62[byte % 62]
		}
	}
	return id
}

/** Identifies what a list's card shows. The card image URL carries it. */
export function contentHash(
	list: Pick<ShareList, "design" | "theme" | "title" | "items" | "collection">,
) {
	const content = JSON.stringify([
		list.design,
		list.theme,
		list.title,
		list.items.map(entryKey),
		...(list.collection ? [list.collection] : []),
	])
	return createHash("sha256").update(content).digest("base64url").slice(0, 12)
}

const clean = (text: unknown) => (typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "")

/** Checks and normalizes a list, including that every title exists in the catalog. */
export async function validateList(input: ShareListInput) {
	const title =
		input.collection && typeof input.title === "string" ? input.title.trim() : clean(input.title)
	if (!title) throw new ShareListError(400, "Give the list a title.")
	if (title.length > (input.collection ? 1000 : TITLE_MAX_LENGTH))
		throw new ShareListError(
			400,
			`Titles can be up to ${input.collection ? 1000 : TITLE_MAX_LENGTH} characters.`,
		)
	if (!isDesignKey(input.design)) throw new ShareListError(400, "Unknown card design.")
	if (!isThemeKey(input.theme)) throw new ShareListError(400, "Unknown color theme.")
	const promptId = input.promptId && isPromptId(input.promptId) ? input.promptId : null
	const visibility = input.visibility ?? "public"
	if (visibility !== "public" && visibility !== "unlisted" && visibility !== "private")
		throw new ShareListError(400, "Unknown visibility.")

	if (
		!Array.isArray(input.items) ||
		(input.collection ? input.items.length > 50_000 : input.items.length !== LIST_SIZE)
	)
		throw new ShareListError(
			400,
			input.collection
				? "A list can contain up to 50,000 titles."
				: `A list has exactly ${LIST_SIZE} titles.`,
		)
	const items = input.items.map((key) => parseTitleKey(String(key)))
	if (items.some((item) => !item)) throw new ShareListError(400, "Unknown title.")
	const entries = items as ListEntry[]
	if (!input.collection && new Set(entries.map(entryKey)).size !== entries.length)
		throw new ShareListError(400, "Each title can appear once.")
	const found = await resolveCardTitles(entries)
	if (found.length !== entries.length)
		throw new ShareListError(400, "Some titles aren't in the catalog.")

	if (
		input.collection?.entryNotes &&
		(!Array.isArray(input.collection.entryNotes) ||
			input.collection.entryNotes.length !== entries.length ||
			input.collection.entryNotes.some((note) => typeof note !== "string"))
	)
		throw new ShareListError(400, "Invalid per-entry list notes.")
	if (
		input.collection &&
		(typeof input.collection.description !== "string" ||
			(input.collection.notes !== undefined &&
				(typeof input.collection.notes !== "object" ||
					input.collection.notes === null ||
					Object.values(input.collection.notes).some((value) => typeof value !== "string"))))
	)
		throw new ShareListError(400, "Invalid list notes.")
	let collection = input.collection
	if (collection?.entryNotes) {
		const { notes: legacyNotes, ...lean } = collection
		collection = lean
	}
	return {
		...(collection ? { collection } : {}),
		title,
		design: input.design,
		theme: input.theme,
		promptId,
		visibility,
		items: entries,
	}
}

const refreshLists = () => run("REFRESH TABLE doc.user_list", [])

/** After a list write: its page and views, and the title pages' "In members' share lists" index. */
async function forgetList(id: string) {
	await forgetListTitles(id)
	await resetListView(id)
}

async function ownedList(userId: string, id: string) {
	const list = await getList(id)
	if (!list) throw new ShareListError(404, "This list doesn't exist.")
	if (list.userId !== userId) throw new ShareListError(403, "Only the list's owner can change it.")
	return list
}

export async function listsByUser(userId: string): Promise<ListOverview[]> {
	const rows = await readListRows<ListRow & { item_count: number; is_collection: boolean }>(
		`SELECT ${LIST_OVERVIEW_COLUMNS} FROM doc.user_list WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 200`,
		[userId],
	)
	return rows.map(listOverviewFromRow)
}

/** How many lists the member has, for the account menu's Lists count. */
export async function countListsByUser(userId: string): Promise<number> {
	const [row] = await readListRows<{ n: number }>(
		"SELECT count(*) AS n FROM doc.user_list WHERE user_id = ? AND deleted_at IS NULL",
		[userId],
	)
	return Number(row?.n ?? 0)
}

export { publicListsByUser, getProfileByHandle } from "./view.server"

export async function createList(
	userId: string,
	input: ShareListInput,
	options: { id?: string } = {},
): Promise<ShareList> {
	if (input.visibility !== "private") await requireHandle(userId)
	const valid = await validateList(input)
	const remixedFrom = input.remixedFrom ? ((await getList(input.remixedFrom))?.id ?? null) : null
	const now = new Date()
	const id = options.id ?? newListId()
	if (!/^[0-9A-Za-z]{10}$/.test(id)) throw new ShareListError(400, "Invalid list ID.")
	const hash = contentHash(valid)
	if (options.id) {
		const existing = await getList(id)
		if (existing) {
			if (existing.userId !== userId || existing.contentHash !== hash)
				throw new ShareListError(409, "That list ID is already used.")
			return existing
		}
	}
	try {
		await run(
			`INSERT INTO doc.user_list (${valid.collection ? LIST_COLUMNS : LIST_BASE_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${valid.collection ? ", ?" : ""})`,
			[
				id,
				userId,
				valid.title,
				valid.promptId,
				valid.design,
				valid.theme,
				valid.items,
				valid.visibility,
				remixedFrom,
				hash,
				now,
				now,
				...(valid.collection ? [JSON.stringify(valid.collection)] : []),
			],
		)
		await refreshLists()
	} finally {
		await forgetList(id)
	}
	const saved = (await getList(id)) as ShareList
	if (saved) schedule(userId)
	// Community activity: a share card created public.
	if (saved && listBecamePublic(null, saved)) recordEvent(userId, listEvent(id, Date.now()))
	if (saved)
		captureProductEvent(userId, "list saved", {
			list_id: id,
			item_count: saved.items.length,
			visibility: saved.visibility,
		})
	return saved
}

export async function updateList(
	userId: string,
	id: string,
	input: ShareListInput,
	options: { expectedContentHash?: string; expectedUpdatedAt?: string } = {},
): Promise<ShareList> {
	const current = await ownedList(userId, id)
	if ((input.visibility ?? current.visibility) !== "private") await requireHandle(userId)
	if (
		options.expectedContentHash !== undefined &&
		current.contentHash !== options.expectedContentHash
	)
		throw new ShareListError(409, "The list changed. Read it again before editing.")
	const valid = await validateList({
		...input,
		...(current.collection ? { collection: input.collection ?? current.collection } : {}),
		visibility: input.visibility ?? current.visibility,
	})
	// MCP edits keep the five-title invariant without overwriting an intervening site or MCP edit.
	// The full primary-key read is real-time; CAS must use only the primary key and version predicates.
	let version: { seq: number; term: number } | undefined
	if (options.expectedContentHash !== undefined) {
		const [row] = await select<{
			user_id: string
			content_hash: string
			updated_at: number
			deleted_at: number | null
			seq: number
			term: number
		}>(
			"SELECT user_id, content_hash, updated_at, deleted_at, _seq_no AS seq, _primary_term AS term FROM doc.user_list WHERE id = ?",
			[id],
		)
		if (
			!row ||
			row.user_id !== userId ||
			row.deleted_at != null ||
			row.content_hash !== options.expectedContentHash ||
			(options.expectedUpdatedAt !== undefined &&
				new Date(row.updated_at).toISOString() !== options.expectedUpdatedAt)
		)
			throw new ShareListError(409, "The list changed. Read it again before editing.")
		version = row
	}
	try {
		const result = await run(
			`UPDATE doc.user_list SET title = ?, prompt_id = ?, design = ?, theme = ?, items = ?, visibility = ?,
			 content_hash = ?, updated_at = ?${valid.collection ? ", collection_metadata = ?" : ""} WHERE id = ? AND ${version ? "_seq_no = ? AND _primary_term = ?" : "user_id = ? AND deleted_at IS NULL"}`,
			[
				valid.title,
				valid.promptId,
				valid.design,
				valid.theme,
				valid.items,
				valid.visibility,
				contentHash(valid),
				new Date(),
				...(valid.collection ? [JSON.stringify(valid.collection)] : []),
				id,
				...(version ? [version.seq, version.term] : [userId]),
			],
		)
		if (result.rowcount !== 1 && options.expectedContentHash !== undefined)
			throw new ShareListError(409, "The list changed. Read it again before editing.")
		await refreshLists()
	} finally {
		await forgetList(id)
	}
	const saved = (await getList(id)) as ShareList
	if (saved) schedule(userId)
	// Community activity: a share card made public by this edit.
	if (saved && listBecamePublic(current, saved)) recordEvent(userId, listEvent(id, Date.now()))
	if (saved)
		captureProductEvent(userId, "list saved", {
			list_id: id,
			item_count: saved.items.length,
			visibility: saved.visibility,
		})
	return saved
}

export async function setListVisibility(
	userId: string,
	id: string,
	visibility: Visibility,
): Promise<ShareList> {
	if (visibility !== "public" && visibility !== "unlisted" && visibility !== "private")
		throw new ShareListError(400, "Unknown visibility.")
	if (visibility !== "private") await requireHandle(userId)
	const current = await ownedList(userId, id)
	try {
		await run(
			"UPDATE doc.user_list SET visibility = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
			[visibility, new Date(), id, userId],
		)
		await refreshLists()
	} finally {
		await forgetList(id)
	}
	const saved = (await getList(id)) as ShareList
	if (saved) schedule(userId)
	if (saved && listBecamePublic(current, saved)) recordEvent(userId, listEvent(id, Date.now()))
	if (saved)
		captureProductEvent(userId, "list saved", {
			list_id: id,
			item_count: saved.items.length,
			visibility: saved.visibility,
		})
	return saved
}

/** Soft-deletes a list: it keeps its row with deleted_at set, and every read treats it as gone. */
export async function deleteList(
	userId: string,
	id: string,
	guard?: { contentHash: string; visibility: "private" },
): Promise<void> {
	await ownedList(userId, id)
	let version: { seq: number; term: number } | undefined
	if (guard) {
		const [row] = await select<{
			user_id: string
			content_hash: string
			visibility: string
			deleted_at: unknown
			seq: number
			term: number
		}>(
			"SELECT user_id, content_hash, visibility, deleted_at, _seq_no AS seq, _primary_term AS term FROM doc.user_list WHERE id = ?",
			[id],
		)
		if (
			!row ||
			row.user_id !== userId ||
			row.deleted_at != null ||
			row.content_hash !== guard.contentHash ||
			row.visibility !== guard.visibility
		)
			throw new ShareListError(409, "This list changed after import. Undo kept it.")
		version = row
	}
	const now = new Date()
	try {
		const deleted = await run(
			`UPDATE doc.user_list SET deleted_at = ?, updated_at = ? WHERE id = ? AND ${version ? "_seq_no = ? AND _primary_term = ?" : "user_id = ? AND deleted_at IS NULL"}`,
			[now, now, id, ...(version ? [version.seq, version.term] : [userId])],
		)
		if (guard && deleted.rowcount !== 1)
			throw new ShareListError(409, "This list changed after import. Undo kept it.")
		if (deleted.rowcount) captureProductEvent(userId, "list deleted", { list_id: id })
		await refreshLists()
	} finally {
		await forgetList(id)
	}
}

/** How long after a delete its owner can still undo it. Older deletes are restored by hand only. */
export const UNDO_DELETE_MS = 10 * 60 * 1000

/** Undoes a recent delete. Only the owner can, and only within UNDO_DELETE_MS. */
export async function restoreList(userId: string, id: string): Promise<ShareList> {
	if (!/^[0-9A-Za-z]{10}$/.test(id)) throw new ShareListError(404, "This list doesn't exist.")
	await requireHandle(userId)
	try {
		await run(
			"UPDATE doc.user_list SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at >= ?",
			[new Date(), id, userId, new Date(Date.now() - UNDO_DELETE_MS)],
		)
		await refreshLists()
	} finally {
		await forgetList(id)
	}
	const list = await getList(id)
	if (!list || list.userId !== userId)
		throw new ShareListError(404, "This list can't be restored anymore.")
	return list
}

// --- Handles and profiles ---

// A handle is claimed once, when someone first needs one, and never changes. Uniqueness comes from doc.user_handle,
// keyed by the handle: an insert with ON CONFLICT DO NOTHING lets exactly one person claim it. A deleted account's
// handle stays claimed for good, so nobody can take over someone else's name and links.

// Reads by primary key are real-time in Crate, so this sees a claim made a moment ago.
async function handleOwner(handle: string): Promise<string | null> {
	const [row] = await select<{ user_id: string }>(
		"SELECT user_id FROM doc.user_handle WHERE handle = ?",
		[handle],
	)
	return row?.user_id ?? null
}

/** Whether someone else has the handle. Deleted accounts keep theirs. */
export async function isHandleTaken(handle: string, userId?: string): Promise<boolean> {
	const owner = await handleOwner(handle)
	return owner !== null && owner !== userId
}

/**
 * The first free handle among the candidates, trying each as is and then with 2 to 9 appended. Candidates are free
 * text (an account name, the name part of an email address); unusable ones are skipped. Null when none is free.
 */
export async function suggestHandle(
	userId: string,
	candidates: (string | null | undefined)[],
): Promise<string | null> {
	const bases = [...new Set(candidates.map(handleFromText).filter((h): h is string => !!h))]
	for (const base of bases) {
		for (const suffix of ["", "2", "3", "4", "5", "6", "7", "8", "9"]) {
			const handle = `${base.slice(0, HANDLE_MAX - suffix.length)}${suffix}`
			if (handleProblem(handle)) continue
			if (!(await isHandleTaken(handle, userId))) return handle
		}
	}
	return null
}

/**
 * Claims the person's handle. It can be claimed once: someone who already has a handle gets 409, unless they claim
 * the same one again. Exactly one of two people claiming the same handle at once succeeds.
 */
export async function claimHandle(userId: string, rawHandle: string): Promise<Profile> {
	const handle = normalizeHandle(rawHandle)
	const problem = handleProblem(handle)
	if (problem) throw new ShareListError(400, problem)

	const current = await getProfileByUserId(userId)
	if (current) {
		if (current.handle === handle) return current
		throw new ShareListError(409, "Your handle is already set and can't be changed.")
	}

	const now = new Date()
	const ids = await select<{ id: string }>(
		"SELECT id FROM doc.user_list WHERE user_id = ? LIMIT 1000",
		[userId],
	)
	try {
		await run(
			"INSERT INTO doc.user_handle (handle, user_id, claimed_at) VALUES (?, ?, ?) ON CONFLICT (handle) DO NOTHING",
			[handle, userId, now],
		)
		await run("REFRESH TABLE doc.user_handle", [])
		if ((await handleOwner(handle)) !== userId)
			throw new ShareListError(409, "That handle is taken.")

		await run(
			"INSERT INTO doc.user_profile (user_id, handle, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT (user_id) DO NOTHING",
			[userId, handle, now, now],
		)
		await run("REFRESH TABLE doc.user_profile", [])
	} finally {
		// A handle makes the member's public lists show on title pages.
		resetTitleIndex({ userId })
		await Promise.all(ids.map(({ id }) => resetListView(id)))
		await resetProfileViews(userId)
	}
	return (await getProfileByUserId(userId)) as Profile
}

/**
 * Soft-deletes everything share lists store for a person: their lists, profile, and handle. The handle stays claimed,
 * so nobody else can take over their name or links. The account-deletion flow calls it through `deleteMemberData`
 * (server/account-deletion.server.ts), which also deletes the member's watch log, watch states and imports.
 */
export async function deleteAccountData(userId: string): Promise<void> {
	const now = new Date()
	const ids = await select<{ id: string }>(
		"SELECT id FROM doc.user_list WHERE user_id = ? LIMIT 1000",
		[userId],
	)
	try {
		await run(
			"UPDATE doc.user_list SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND deleted_at IS NULL",
			[now, now, userId],
		)
		await run(
			"UPDATE doc.user_profile SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND deleted_at IS NULL",
			[now, now, userId],
		)
		await run(
			"UPDATE doc.user_handle SET deleted_at = ? WHERE user_id = ? AND deleted_at IS NULL",
			[now, userId],
		)
		await run("REFRESH TABLE doc.user_list, doc.user_profile, doc.user_handle", [])
	} finally {
		resetTitleIndex({ userId })
		await Promise.all(ids.map(({ id }) => resetListView(id)))
		await resetProfileViews(userId)
	}
}
