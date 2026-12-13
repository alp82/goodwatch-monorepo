// The leaderboards a viewer sees: the hourly snapshot, filtered at read time by the viewer's blocks and every named
// member's handle, visibility and opt-out (domain/leaderboards.ts).
import {
	type Board,
	type BoardMember,
	CATEGORIES,
	type CategoryKey,
	MIN_BOARD_MEMBERS,
	RANGES,
	type Range,
	type Viewer,
	everyoneBoard,
	followingBoard,
	namedFollows,
	rangeOf,
	shownHandles,
} from "~/domain/leaderboards"
import { parseVisibility } from "~/domain/profile"
import { hiddenFrom } from "~/server/community/block.server"
import { followingIds } from "~/server/community/follow.server"
import { type ResolvedAvatar, resolveAvatar } from "~/server/profile/avatar-choice.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getCachedProfileByUserId } from "~/server/share-lists/view.server"
import { getUserIdFromRequest } from "~/utils/auth"
import { query } from "~/utils/crate"
import { readBoards } from "./snapshot.server"

/** Handles and visibility as they are now, for the members a board could name. */
export async function boardMembers(ids: string[]) {
	const members = new Map<string, BoardMember>()
	for (let i = 0; i < ids.length; i += 500) {
		const batch = ids.slice(i, i + 500)
		const rows = await query<{ user_id: string; handle: string | null; visibility: string | null }>(
			`SELECT p.user_id,p.handle,v.value AS visibility FROM doc.user_profile p LEFT JOIN doc.user_setting v ON v.user_id=p.user_id AND v.key='profile_visibility' WHERE p.deleted_at IS NULL AND p.user_id IN (${batch.map(() => "?")}) LIMIT 500`,
			batch,
		)
		for (const r of rows) {
			let saved: unknown = null
			try {
				saved = JSON.parse(r.visibility ?? "null")
			} catch {
				// An unreadable setting keeps the defaults, as the profile does.
			}
			members.set(r.user_id, {
				id: r.user_id,
				handle: r.handle,
				visibility: parseVisibility(saved),
			})
		}
	}
	return members
}

export type RangeBoards = {
	title: string
	resets: string
	/** Members on any board in the range, shown only from the /stats minimum. */
	active: number | null
	everyone: Record<CategoryKey, Board>
	/** Signed in only: you and the people you follow. */
	following: Record<CategoryKey, ReturnType<typeof followingBoard>> | null
}

/** Each shown member's chosen picture, as their profile draws it; `you` for the viewer's own row ("You"). */
export type BoardFaces = {
	byHandle: Record<string, ResolvedAvatar>
	you: { handle: string | null; avatar: ResolvedAvatar } | null
}

async function avatarOf(userId: string, handle: string | null) {
	const settings = await getProfileSettings(userId)
	return resolveAvatar(userId, handle, settings.avatar, settings.providerPhoto)
}

/** Pictures for the handles the page shows only, not for every member counted. */
async function boardFaces(
	handles: string[],
	members: ReadonlyMap<string, BoardMember>,
	viewerId: string | null,
): Promise<BoardFaces> {
	const idOf = new Map([...members.values()].flatMap((m) => (m.handle ? [[m.handle, m.id]] : [])))
	const [entries, you] = await Promise.all([
		Promise.all(
			handles.flatMap((handle) => {
				const id = idOf.get(handle)
				return id ? [avatarOf(id, handle).then((avatar) => [handle, avatar] as const)] : []
			}),
		),
		viewerId
			? getCachedProfileByUserId(viewerId).then(async (profile) => {
					const handle = profile?.handle ?? null
					return { handle, avatar: await avatarOf(viewerId, handle) }
				})
			: null,
	])
	return { byHandle: Object.fromEntries(entries), you }
}

export async function loadLeaderboards(request: Request) {
	const viewerId = (await getUserIdFromRequest({ request })) ?? null
	const snapshot = await readBoards()
	if (!snapshot) return { ready: false as const, signedIn: !!viewerId }
	const ids = new Set<string>()
	for (const r of RANGES)
		for (const values of Object.values(snapshot.ranges[r].tally))
			for (const id of Object.keys(values)) ids.add(id)
	const [hidden, follows] = await Promise.all([
		viewerId ? hiddenFrom(viewerId) : new Set<string>(),
		viewerId ? followingIds(viewerId) : new Set<string>(),
	])
	// A block ends a follow already; the board rechecks it anyway (#825).
	const following = new Set([...follows].filter((id) => !hidden.has(id)))
	const members = await boardMembers([...new Set([...ids, ...following])])
	const viewer: Viewer = { id: viewerId, kind: viewerId ? "member" : "guest" }
	const now = Date.now()
	const ranges = {} as Record<Range, RangeBoards>
	for (const r of RANGES) {
		const { tally } = snapshot.ranges[r]
		const { title, resets } = rangeOf(r, now)
		const active = new Set(Object.values(tally).flatMap((values) => Object.keys(values))).size
		ranges[r] = {
			title,
			resets,
			active: active >= MIN_BOARD_MEMBERS ? active : null,
			everyone: Object.fromEntries(
				CATEGORIES.map((c) => [
					c.key,
					everyoneBoard({ values: tally[c.key], part: c.part, viewer, hidden, members }),
				]),
			) as Record<CategoryKey, Board>,
			following: viewerId
				? (Object.fromEntries(
						CATEGORIES.map((c) => [
							c.key,
							followingBoard({
								values: tally[c.key],
								part: c.part,
								viewer: { id: viewerId, kind: "member" },
								following,
								hidden,
								members,
							}),
						]),
					) as Record<CategoryKey, ReturnType<typeof followingBoard>>)
				: null,
		}
	}
	// The people you follow who may be named to you on at least one board.
	const people = namedFollows({ following, viewer, hidden, members })
	const faces = await boardFaces(shownHandles(Object.values(ranges), people), members, viewerId)
	return { ready: true as const, signedIn: !!viewerId, ranges, people, faces }
}
