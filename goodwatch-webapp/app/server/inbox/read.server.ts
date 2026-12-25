// Reading a member's Inbox: the stored lines, the badge launch line and Recently landed, each line read against the
// live facts (blocks, deleted actors, ended follows, switched-off kinds, seen badge steps, Talk posts the reader may
// still see), newest first. Reading never marks anything.
import { stepLabel, stepWords, badgePath } from "~/domain/badge-moment"
import { badges, ladder } from "~/domain/badges"
import { followStateOf } from "~/domain/community"
import {
	INBOX_KEEP_DAYS,
	type InboxCursor,
	type InboxKind,
	type InboxLineView,
	type InboxPage,
	KIND_GROUPS,
	type KeptLine,
	type KindGroup,
	type ReadContext,
	type StoredLine,
	actorsOf,
	groupOf,
	isAfter,
	keepLine,
	lineOrder,
	parseBadgeObject,
} from "~/domain/inbox"
import { familyOf } from "~/domain/new-on-services"
import { hiddenFrom } from "~/server/community/block.server"
import { followerIds, followingIds } from "~/server/community/follow.server"
import { getRecentlyLanded } from "~/server/newly-available.server"
import { resolveAvatar } from "~/server/profile/avatar-choice.server"
import { getProfileSettings } from "~/server/profile/settings.server"
import { getProfileByUserId } from "~/server/share-lists/view.server"
import { getViewerContext } from "~/server/viewer.server"
import { query } from "~/utils/crate"
import { titleKey } from "~/utils/title-key"
import { titlePath } from "~/utils/helpers"
import { cachedCount, kindsSwitchedOn } from "./count-cache.server"
import { viewObjects } from "./objects.server"

const DAY = 86_400_000
/** Recently landed: the 14 days after a title landed. */
const LANDED_DAYS = 14

type Raw = Omit<StoredLine, "object" | "updated_at" | "read_at"> & {
	subject: string | null
	updated_at: number | string
	read_at: number | string | null
}
const ms = (value: number | string | Date) => +new Date(value)
const asLine = ({ subject, ...row }: Raw): StoredLine => ({
	...row,
	object: subject ?? "",
	actor_ids: row.actor_ids ?? [],
	updated_at: ms(row.updated_at),
	read_at: row.read_at === null || row.read_at === undefined ? null : ms(row.read_at),
})
// The column is subject (object is reserved in CrateDB); lines carry it as `object`.
const COLUMNS = "id, kind, subject, actor_ids, reactions, counts, updated_at, read_at"
const marks = (n: number) => Array.from({ length: n }, () => "?").join(", ")

const settingsOf = kindsSwitchedOn

async function liveHandles(ids: string[]) {
	if (!ids.length) return new Map<string, string>()
	const rows = await query<{ user_id: string; handle: string }>(
		`SELECT user_id, handle FROM doc.user_profile WHERE user_id IN (${marks(ids.length)}) AND deleted_at IS NULL AND handle IS NOT NULL LIMIT 100000`,
		ids,
	)
	return new Map(rows.map((r) => [r.user_id, r.handle]))
}

async function unseenSteps(userId: string) {
	const rows = await query<{ badge: string; step: number }>(
		"SELECT badge, step FROM doc.user_badge_step WHERE user_id = ? AND seen_at IS NULL LIMIT 1000",
		[userId],
	)
	return new Set(rows.map((r) => r.badge + ":" + r.step))
}

const TALK_KINDS = new Set<InboxKind>(KIND_GROUPS.talk)

/** The live facts a set of rows is read against, each read only when a row needs it. */
async function contextFor(
	userId: string,
	rows: StoredLine[],
	on: ReadonlySet<InboxKind>,
	now: number,
): Promise<ReadContext> {
	const shown = rows.filter((r) => on.has(r.kind))
	const talk = [...new Set(shown.filter((r) => TALK_KINDS.has(r.kind)).map((r) => r.object))]
	const [hidden, handles, followers, steps, objects] = await Promise.all([
		shown.some((r) => r.actor_ids.length) ? hiddenFrom(userId) : new Set<string>(),
		liveHandles(actorsOf(shown)),
		shown.some((r) => r.kind === "follow") ? followerIds(userId) : null,
		shown.some((r) => r.kind === "badge") ? unseenSteps(userId) : new Set<string>(),
		talk.length ? viewObjects(userId, talk) : new Map(),
	])
	return { now, on, hidden, handles, followers, unseenSteps: steps, objects }
}

/** The bell's number and the new lines per filter group: counted lines still new, with their kind switched on. */
export async function inboxCount(userId: string, now = Date.now()) {
	const on = await settingsOf(userId)
	const rows = (
		await query<Raw>(
			`SELECT ${COLUMNS} FROM doc.user_inbox WHERE user_id = ? AND counts = true AND read_at IS NULL AND updated_at > ? LIMIT 1000`,
			[userId, new Date(now - INBOX_KEEP_DAYS * DAY)],
		)
	).map(asLine)
	const ctx = await contextFor(userId, rows, on, now)
	const fresh: Partial<Record<KindGroup, number>> = {}
	let count = 0
	for (const row of rows)
		if (keepLine(row, ctx)?.unread) {
			count++
			const group = groupOf(row.kind)
			fresh[group] = (fresh[group] ?? 0) + 1
		}
	return { count, fresh }
}

/** The bell's number for GET /api/inbox/count, which every signed-in page load asks for: cached (count-cache.server). */
export const cachedInboxCount = (userId: string) => cachedCount(userId, (id) => inboxCount(id))

function badgeView(object: string) {
	const step = parseBadgeObject(object)
	const b = step && badges.find((x) => x.id === step.badge)
	if (!step || !b) return null
	const goal = ladder(b, step.step)[step.step - 1]?.goal ?? step.step
	return { id: b.id, index: b.index, label: stepLabel(b.name, stepWords(b, goal)) }
}

async function avatarOf(id: string, handle: string) {
	const settings = await getProfileSettings(id)
	return resolveAvatar(id, handle, settings.avatar, settings.providerPhoto)
}

async function storedView(
	kept: KeptLine,
	ctx: ReadContext,
	me: string | null,
	following: ReadonlySet<string> | null,
): Promise<InboxLineView | null> {
	const { row, actors } = kept
	const base = { id: row.id, kind: row.kind, at: row.updated_at, unread: kept.unread }
	if (row.kind === "badge") {
		const badge = badgeView(row.object)
		if (!badge || !me) return null
		return {
			...base,
			actors: [],
			handles: [],
			total: 0,
			href: badgePath(me, badge.id),
			badge,
		}
	}
	const handles = actors.map((id) => ctx.handles.get(id) as string)
	const drawn = await Promise.all(
		actors
			.slice(0, 2)
			.map(async (id, i) => ({ handle: handles[i], avatar: await avatarOf(id, handles[i]) })),
	)
	const people = { actors: drawn, handles, total: actors.length }
	if (row.kind === "follow") {
		const one = actors.length === 1
		if (!one && !me) return null
		return {
			...base,
			...people,
			href: one ? `/u/${handles[0]}` : `/u/${me}/follows?tab=followers`,
			follow: one ? followStateOf(following?.has(actors[0]) ?? false, true) : undefined,
		}
	}
	const post = ctx.objects.get(row.object)
	if (!post) return null
	return {
		...base,
		...people,
		href: post.href,
		about: post.about,
		title: post.title,
		detail: post.detail,
		quote: post.covered ? undefined : post.quote,
		covered: post.covered,
		reactions: kept.reactions,
	}
}

async function launchLine(userId: string, me: string | null): Promise<InboxLineView | null> {
	if (!me) return null
	const [[row], [launch]] = await Promise.all([
		query<{ inbox_line: string | null; opened_at: number | null }>(
			"SELECT inbox_line, opened_at FROM doc.user_badge_launch WHERE user_id = ?",
			[userId],
		),
		query<{ launched_at: number }>(
			"SELECT launched_at FROM doc.badge_generation WHERE name = 'launch'",
		),
	])
	if (!row?.inbox_line || !launch) return null
	return {
		id: "badge-launch",
		kind: "badge-launch",
		at: ms(launch.launched_at),
		unread: false,
		actors: [],
		handles: [],
		total: 0,
		href: `/u/${me}/badges`,
		badge: { index: 1, label: row.inbox_line },
	}
}

/** Recently landed, read at request time: a title that leaves the member's services drops out by itself. */
/** Recently landed never holds the bell: past this, the list shows without arrivals and the slow read is dropped. */
const LANDED_WAIT_MS = 3000

async function arrivals(request: Request, userId: string, now: number): Promise<InboxLineView[]> {
	let timer: ReturnType<typeof setTimeout> | undefined
	try {
		const landed = (async () => {
			const ctx = await getViewerContext(request, undefined, userId)
			return { ...(await getRecentlyLanded(ctx, now)), wishlist: ctx.wishlist }
		})()
		landed.catch(() => {})
		const late = new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error("took too long")), LANDED_WAIT_MS)
		})
		const { movies, shows, wishlist } = await Promise.race([landed, late])
		return [...movies, ...shows]
			.filter((t) => t.days <= LANDED_DAYS)
			.map((t) => ({
				id: `available:${t.mediaType}:${t.tmdbId}`,
				kind: "available" as const,
				at: t.at,
				unread: false,
				actors: [],
				handles: [],
				total: 0,
				href: titlePath(t.mediaType, t.tmdbId, t.title),
				title: { name: t.title, poster: t.poster_path },
				service: t.service?.name ?? "your services",
				serviceId: t.service ? familyOf(t.service.id) : undefined,
				onWishlist: wishlist.has(titleKey(t.mediaType, t.tmdbId)),
			}))
	} catch (error) {
		console.warn("Inbox: Recently landed unavailable:", (error as Error)?.message)
		return []
	} finally {
		clearTimeout(timer)
	}
}

async function groupsOf(
	userId: string,
	on: ReadonlySet<InboxKind>,
	extra: InboxLineView[],
	now: number,
) {
	const rows = await query<{ kind: InboxKind }>(
		"SELECT DISTINCT kind FROM doc.user_inbox WHERE user_id = ? AND updated_at > ? LIMIT 20",
		[userId, new Date(now - INBOX_KEEP_DAYS * DAY)],
	)
	const kinds = new Set([...rows.map((r) => r.kind), ...extra.map((l) => l.kind)])
	return (Object.keys(KIND_GROUPS) as KindGroup[]).filter((g) =>
		(KIND_GROUPS[g] as readonly InboxKind[]).some((k) => kinds.has(k) && on.has(k)),
	)
}

export interface ReadOptions {
	limit: number
	/** The lines after this one: the next page. */
	before?: InboxCursor
	/** The Inbox page's kind filter. */
	group?: KindGroup
	now?: number
}

export async function readInbox(
	request: Request,
	userId: string,
	{ limit, before, group, now = Date.now() }: ReadOptions,
): Promise<InboxPage> {
	const all = await settingsOf(userId)
	const on = group
		? new Set([...all].filter((k) => (KIND_GROUPS[group] as readonly InboxKind[]).includes(k)))
		: all
	const stored = [...on].filter((k) => k !== "badge-launch" && k !== "available")
	// Some rows drop at read time (blocks, ended follows): read a margin past the page.
	const fetch = limit * 2 + 20
	const since = new Date(now - INBOX_KEEP_DAYS * DAY)
	const first = before === undefined
	const [raw, profile, counted] = await Promise.all([
		stored.length
			? query<Raw>(
					`SELECT ${COLUMNS} FROM doc.user_inbox WHERE user_id = ? AND kind IN (${marks(stored.length)}) AND updated_at > ?${first ? "" : " AND (updated_at < ? OR (updated_at = ? AND id > ?))"} ORDER BY updated_at DESC, id LIMIT ${fetch}`,
					[
						userId,
						...stored,
						since,
						...(first ? [] : [new Date(before.at), new Date(before.at), before.id]),
					],
				)
			: [],
		getProfileByUserId(userId),
		inboxCount(userId, now),
	])
	const me = profile?.handle ?? null
	const rows = raw.map(asLine)
	const ctx = await contextFor(userId, rows, on, now)
	const kept = rows.flatMap((r) => keepLine(r, ctx) ?? [])
	const [following, launch, landed] = await Promise.all([
		kept.some((k) => k.row.kind === "follow" && k.actors.length === 1)
			? followingIds(userId)
			: null,
		on.has("badge-launch") ? launchLine(userId, me) : null,
		on.has("available") ? arrivals(request, userId, now) : [],
	])
	// A full read may have stopped short of older stored lines: nothing past its oldest row is placed on this page, or
	// an older arrival would jump ahead of them and the next page would skip them.
	const last = raw.length === fetch ? rows[rows.length - 1] : undefined
	const floor: InboxCursor | null = last ? { at: last.updated_at, id: last.id } : null
	const extra = [...(launch ? [launch] : []), ...landed].filter(
		(l) => l.at > +since && (first || isAfter(l, before)) && (!floor || !isAfter(l, floor)),
	)
	// Lines are drawn only for the page; the rest only need to sort.
	const candidates = [
		...kept.map((k) => ({
			at: k.row.updated_at,
			id: k.row.id,
			kept: k,
			view: null as InboxLineView | null,
		})),
		...extra.map((view) => ({ at: view.at, id: view.id, kept: null, view })),
	].sort(lineOrder)
	const page = candidates.slice(0, limit)
	const lines = (
		await Promise.all(page.map((c) => c.view ?? storedView(c.kept as KeptLine, ctx, me, following)))
	).filter((l): l is InboxLineView => l !== null)
	const end = candidates.length > limit ? page[page.length - 1] : floor
	const next = end ? { at: end.at, id: end.id } : null
	return {
		lines,
		more: next !== null,
		next,
		count: counted.count,
		fresh: counted.fresh,
		groups: first && !group ? await groupsOf(userId, all, extra, now) : [],
	}
}
